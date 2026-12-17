import { GoodsRepository } from "../GoodRepository";
import type { Goods } from "../../types/Goods";
import { parseSaveGame } from "./saveParser";
import { chooseProductionRegion, loadBuildingNames, loadClasses, loadIslandNames } from "./saveDataSource";
import { REGION_ORDER } from "./analysisTypes";
import type {
    IslandRootDemand,
    PopulationRow,
    PreparedAnalysis,
    PreparedIsland,
    PreparedSave,
    RequiredGood,
    RootDemand,
    UnsupportedNeedRow,
} from "./analysisTypes";

/** Chinese numeral used by the island ordinal suffix (岛一, 岛二, ...). */
function chineseOrdinal(value: number): string {
    if (value < 1) return "一";
    if (value < 10) return ["零", "一", "二", "三", "四", "五", "六", "七", "八", "九"][value]!;
    if (value < 20) return `十${value === 10 ? "" : chineseOrdinal(value % 10)}`;
    if (value < 100) return `${chineseOrdinal(Math.floor(value / 10))}十${value % 10 === 0 ? "" : chineseOrdinal(value % 10)}`;
    return String(value);
}

export async function prepareSaveAnalysis(bytes: Uint8Array): Promise<PreparedSave> {
    const parsed = parseSaveGame(bytes);
    const classesData = await loadClasses();
    const buildingNames = await loadBuildingNames();
    const islandNames = await loadIslandNames();
    const repository = GoodsRepository.getInstance();
    const goodsList = await repository.loadGoodsList();
    const goodsById = new Map(goodsList.map((good) => [good.id, good]));

    const charcoalGuids = Object.entries(buildingNames)
        .filter(([guid, names]) => guid !== "charcoal" && (names.en === "Charcoal Burner" || names.zh === "炭窑"))
        .map(([guid]) => guid);

    // Number islands within each region by their last owner-change time, so a
    // region switch restarts at 岛一 / Island 1.
    const islandOrdinals = new Map<string, number>();
    const islandsByRegion = new Map<string, typeof parsed.islands>();
    for (const island of parsed.islands) {
        const group = islandsByRegion.get(island.region) ?? [];
        group.push(island);
        islandsByRegion.set(island.region, group);
    }
    for (const group of islandsByRegion.values()) {
        group
            .slice()
            .sort((a, b) =>
                (a.ownerChangeTimeMs ?? Number.POSITIVE_INFINITY) - (b.ownerChangeTimeMs ?? Number.POSITIVE_INFINITY)
                || (a.areaIds[0] ?? 0) - (b.areaIds[0] ?? 0))
            .forEach((island, index) => islandOrdinals.set(island.id, index + 1));
    }

    const islands: PreparedIsland[] = parsed.islands.map((island) => {
        const nameEntry = island.nameGuid ? islandNames[island.nameGuid] : undefined;
        const fallbackName = `Island ${island.areaIds[0] ?? island.id}`;
        const ordinal = islandOrdinals.get(island.id) ?? 1;
        const nameSuffixZh = ordinal === 1 ? "主岛" : `岛${chineseOrdinal(ordinal)}`;
        const nameSuffixEn = ordinal === 1 ? "Main Island" : `Island ${ordinal}`;

        // Final goods consumed by the residents of this island, using the same
        // production-region mapping as the regional demand calculation.
        const demands = new Map<string, IslandRootDemand>();
        for (const [classGuid, residences] of Object.entries(island.residencesByClass)) {
            if (residences <= 0) continue;
            const info = classesData.residences[classGuid];
            if (!info) continue;
            for (const need of info.needs) {
                const productionRegion = need.goodId
                    ? chooseProductionRegion(need.goodId, info.region, goodsById)
                    : null;
                if (!need.goodId || !productionRegion) continue;
                const key = `${productionRegion}:${need.goodId}`;
                const existing = demands.get(key);
                if (existing) {
                    existing.rate += need.rate * residences;
                    if (!existing.productGuid && need.productGuid) existing.productGuid = need.productGuid;
                } else {
                    demands.set(key, {
                        region: productionRegion,
                        goodId: need.goodId,
                        rate: need.rate * residences,
                        productGuid: need.productGuid ?? null,
                    });
                }
            }
        }

        return {
            ...island,
            nameEn: `${island.namePlain || nameEntry?.en || fallbackName} (${nameSuffixEn})`,
            nameZh: `${island.namePlain || nameEntry?.zh || `岛屿 ${island.areaIds[0] ?? island.id}`}（${nameSuffixZh}）`,
            rootDemands: Array.from(demands.values()),
        };
    });

    const populations: PopulationRow[] = [];
    const rootDemands = new Map<string, RootDemand>();
    const unsupportedNeeds: UnsupportedNeedRow[] = [];

    for (const population of parsed.classPopulations) {
        const info = classesData.residences[population.classGuid];
        const region = info?.region ?? "Unknown";
        populations.push({
            classGuid: population.classGuid,
            region,
            nameEn: info?.nameEn ?? `Residence ${population.classGuid}`,
            nameZh: info?.nameZh ?? `住宅 ${population.classGuid}`,
            residences: population.residences,
            population: population.population,
        });

        if (!info) continue;

        for (const need of info.needs) {
            const productionRegion = need.goodId
                ? chooseProductionRegion(need.goodId, info.region, goodsById)
                : null;
            if (!need.goodId || !productionRegion) {
                unsupportedNeeds.push({
                    classGuid: population.classGuid,
                    nameEn: need.nameEn ?? need.needGuid,
                    nameZh: need.nameZh ?? need.nameEn ?? need.needGuid,
                    rate: need.rate,
                    residences: population.residences,
                });
                continue;
            }

            const key = `${productionRegion}:${need.goodId}`;
            const demand = rootDemands.get(key) ?? {
                region: productionRegion,
                goodId: need.goodId,
                rate: 0,
                nameEn: need.nameEn ?? need.goodId,
                nameZh: need.nameZh ?? need.nameEn ?? need.goodId,
            };
            demand.rate += need.rate * population.residences;
            rootDemands.set(key, demand);
        }
    }

    populations.sort((a, b) => {
        const regionA = REGION_ORDER[a.region] ?? 99;
        const regionB = REGION_ORDER[b.region] ?? 99;
        return regionA - regionB || b.residences - a.residences || a.nameEn.localeCompare(b.nameEn);
    });

    return {
        populations,
        totalPopulation: parsed.totalPopulation,
        totalResidences: parsed.totalResidences,
        islands,
        charcoalGuids,
        rootDemands: Array.from(rootDemands.values()),
        unsupportedNeeds,
        buildingNames,
        goodsById,
        tradeRoutes: parsed.tradeRoutes,
        ships: parsed.ships,
    };
}

export async function prepareAnalysis(prepared: PreparedSave): Promise<PreparedAnalysis> {
    const repository = GoodsRepository.getInstance();
    const requiredGoods = new Map<string, RequiredGood>();
    const unsupportedNeeds = prepared.unsupportedNeeds.slice();

    const addChain = (node: Goods, region: string, rate: number): void => {
        if (!node?.id) return;
        const key = `${region}:${node.id}`;
        const existing = requiredGoods.get(key);
        if (existing) {
            existing.rate += rate;
        } else {
            requiredGoods.set(key, { region, goodId: node.id, node, rate });
        }
        for (const input of node.input ?? []) {
            addChain(input, region, rate);
        }
    };

    for (const demand of prepared.rootDemands) {
        const chain = await repository.loadProductionChain(demand.goodId, demand.region);
        if (!chain) {
            unsupportedNeeds.push({
                classGuid: "",
                nameEn: demand.nameEn,
                nameZh: demand.nameZh,
                rate: demand.rate,
                residences: 0,
            });
            continue;
        }
        addChain(chain, demand.region, demand.rate);
    }

    return {
        populations: prepared.populations,
        totalPopulation: prepared.totalPopulation,
        totalResidences: prepared.totalResidences,
        unsupportedNeeds,
        requiredGoods: Array.from(requiredGoods.values()),
    };
}
