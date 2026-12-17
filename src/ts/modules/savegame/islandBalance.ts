import type { Goods } from "../../types/Goods";
import { nodeProductivity } from "./productivity";
import {
    ISLAND_BALANCE_EPSILON,
    REGION_ORDER,
    SHIP_SLOT_CAPACITY,
    SHIPPING_SURPLUS_MARGIN,
} from "./analysisTypes";
import type {
    IslandBalanceRow,
    IslandGoodRow,
    LogisticsSettings,
    PreparedAnalysis,
    PreparedIsland,
    PreparedSave,
    ProductivitySettings,
    RequiredGood,
} from "./analysisTypes";

export function computeIslandBalances(
    prepared: PreparedSave,
    analysis: PreparedAnalysis,
    productivitySettings: ProductivitySettings,
    itemProductivityMap: Map<string, { productivity: number; targets: Set<string> }>,
    logisticsSettings: LogisticsSettings,
): IslandBalanceRow[] {
    // -----------------------------------------------------------------------
    // Per-island supply & demand
    // -----------------------------------------------------------------------
    const requiredByKey = new Map<string, RequiredGood>();
    for (const entry of analysis.requiredGoods) {
        requiredByKey.set(`${entry.region}:${entry.goodId}`, entry);
    }

    const consumableGoods = new Set<string>();
    for (const island of prepared.islands) {
        for (const demand of island.rootDemands) {
            consumableGoods.add(demand.goodId);
        }
    }

    interface IslandCandidate {
        node: Goods;
        buildingGuids: Set<string>;
        name: string;
        buildingNameEn: string;
        buildingNameZh: string;
        productGuid: string | null;
    }

    const islandRows: IslandBalanceRow[] = prepared.islands.map((island) => {
        const candidates = new Map<string, IslandCandidate>();
        const demandByGood = new Map<string, number>();
        const productGuidByGood = new Map<string, string>();

        const addCandidate = (goodId: string, entry: RequiredGood, guid?: string): void => {
            const existing = candidates.get(goodId);
            if (existing) {
                if (guid) existing.buildingGuids.add(guid);
                return;
            }
            const buildingGuid = guid ?? entry.node.guid ?? "";
            const buildingName = prepared.buildingNames[buildingGuid] ?? prepared.buildingNames[entry.goodId];
            const fallbackName = entry.node.name || entry.goodId;
            candidates.set(goodId, {
                node: entry.node,
                buildingGuids: new Set(buildingGuid ? [buildingGuid] : []),
                name: fallbackName,
                buildingNameEn: buildingName?.en ?? fallbackName,
                buildingNameZh: buildingName?.zh ?? buildingName?.en ?? fallbackName,
                productGuid: productGuidByGood.get(goodId) ?? null,
            });
        };

        for (const demand of island.rootDemands) {
            demandByGood.set(demand.goodId, (demandByGood.get(demand.goodId) ?? 0) + demand.rate);
            if (demand.productGuid) productGuidByGood.set(demand.goodId, demand.productGuid);
            const entry = requiredByKey.get(`${demand.region}:${demand.goodId}`);
            if (entry) addCandidate(demand.goodId, entry);
        }

        for (const entry of analysis.requiredGoods) {
            const guid = entry.node.guid;
            if (!guid) continue;
            const count = (island.actualBuildings[guid] ?? 0) + (island.plannedBuildings[guid] ?? 0);
            if (count > 0) addCandidate(entry.goodId, entry, guid);
        }

        const goods: IslandGoodRow[] = Array.from(candidates.entries()).map(([goodId, candidate]) => {
            const demandPerMinute = demandByGood.get(goodId) ?? 0;
            const time = candidate.node.time || 60;
            const productivity = nodeProductivity(candidate.node, productivitySettings, itemProductivityMap);
            let existingBuildings = 0;
            let plannedBuildings = 0;
            for (const guid of candidate.buildingGuids) {
                existingBuildings += island.actualBuildings[guid] ?? 0;
                plannedBuildings += island.plannedBuildings[guid] ?? 0;
            }
            const capacityPerMinute = (existingBuildings * 60 * productivity) / time;
            const plannedCapacityPerMinute = (plannedBuildings * 60 * productivity) / time;
            const balancePerMinute = capacityPerMinute - demandPerMinute;
            const deficitPerMinute = Math.max(0, -balancePerMinute);
            const localBuildingsToCoverDeficit = deficitPerMinute > ISLAND_BALANCE_EPSILON
                ? Math.ceil((deficitPerMinute * time) / (60 * productivity) - 1e-9)
                : 0;
            return {
                goodId,
                name: candidate.name,
                buildingNameEn: candidate.buildingNameEn,
                buildingNameZh: candidate.buildingNameZh,
                buildingGuid: candidate.node.guid || "",
                productGuid: candidate.productGuid ?? productGuidByGood.get(goodId) ?? null,
                consumable: consumableGoods.has(goodId),
                demandPerMinute,
                capacityPerMinute,
                plannedCapacityPerMinute,
                balancePerMinute,
                balanceWithPlannedPerMinute: balancePerMinute + plannedCapacityPerMinute,
                existingBuildings,
                plannedBuildings,
                deficitPerMinute,
                localBuildingsToCoverDeficit,
                sources: [],
                destinations: [],
                logistics: null,
            };
        });

        goods.sort((a, b) => {
            const rank = (balance: number): number =>
                balance < -ISLAND_BALANCE_EPSILON ? 0 : balance > ISLAND_BALANCE_EPSILON ? 2 : 1;
            return rank(a.balancePerMinute) - rank(b.balancePerMinute)
                || Math.abs(b.balancePerMinute) - Math.abs(a.balancePerMinute)
                || a.name.localeCompare(b.name);
        });

        let shortageCount = 0;
        let surplusCount = 0;
        let balancedCount = 0;
        for (const row of goods) {
            if (row.balancePerMinute < -ISLAND_BALANCE_EPSILON) shortageCount += 1;
            else if (row.balancePerMinute > ISLAND_BALANCE_EPSILON) surplusCount += 1;
            else balancedCount += 1;
        }

        return {
            islandId: island.id,
            region: island.region,
            nameEn: island.nameEn,
            nameZh: island.nameZh,
            population: island.populationCount,
            residences: island.residenceCount,
            goods,
            shortageCount,
            surplusCount,
            balancedCount,
            storageCapacity: island.storageCapacity ?? null,
            ownerChangeTimeMs: island.ownerChangeTimeMs ?? null,
        };
    });

    // Cross-island transfer advice (only for goods residents consume directly).
    const islandById = new Map(prepared.islands.map((island) => [island.id, island]));
    const distanceBetween = (a: PreparedIsland | undefined, b: PreparedIsland | undefined): number | null => {
        if (!a || !b || a.x === null || a.y === null || b.x === null || b.y === null) return null;
        // Coordinates are local to each session (region map); cross-session distances are unknown.
        if (a.id.split(":")[0] !== b.id.split(":")[0]) return null;
        return Math.hypot(a.x - b.x, a.y - b.y);
    };

    const rowsByGood = new Map<string, Array<{ island: IslandBalanceRow; row: IslandGoodRow }>>();
    for (const island of islandRows) {
        for (const row of island.goods) {
            if (!row.consumable) continue;
            const list = rowsByGood.get(row.goodId) ?? [];
            list.push({ island, row });
            rowsByGood.set(row.goodId, list);
        }
    }
    for (const entries of rowsByGood.values()) {
        const surplus = entries.filter((entry) => entry.row.balancePerMinute > ISLAND_BALANCE_EPSILON);
        const shortage = entries.filter((entry) => entry.row.balancePerMinute < -ISLAND_BALANCE_EPSILON);
        for (const target of shortage) {
            target.row.sources = surplus
                .filter((source) => source.island.islandId !== target.island.islandId)
                .sort((a, b) => b.row.balancePerMinute - a.row.balancePerMinute)
                .map((source) => ({
                    islandId: source.island.islandId,
                    region: source.island.region,
                    nameEn: source.island.nameEn,
                    nameZh: source.island.nameZh,
                    amount: source.row.balancePerMinute,
                    distanceTiles: distanceBetween(
                        islandById.get(target.island.islandId),
                        islandById.get(source.island.islandId),
                    ),
                }));
        }
        for (const source of surplus) {
            source.row.destinations = shortage
                .filter((target) => target.island.islandId !== source.island.islandId)
                .sort((a, b) => a.row.balancePerMinute - b.row.balancePerMinute)
                .slice(0, 3)
                .map((target) => ({
                    islandId: target.island.islandId,
                    region: target.island.region,
                    nameEn: target.island.nameEn,
                    nameZh: target.island.nameZh,
                    amount: -target.row.balancePerMinute,
                    distanceTiles: distanceBetween(
                        islandById.get(source.island.islandId),
                        islandById.get(target.island.islandId),
                    ),
                }));
        }
    }

    // Shipping estimate for shortage rows: one slot (50 units) per island, 1.1x margin
    // over one round trip of consumption plus one minute of base safety stock.
    for (const island of islandRows) {
        for (const row of island.goods) {
            if (row.balancePerMinute >= -ISLAND_BALANCE_EPSILON || !row.consumable) continue;
            const candidates = row.sources.filter((source) => source.distanceTiles !== null);
            if (!candidates.length) continue;

            const deficit = row.deficitPerMinute;
            const scored = candidates.map((source) => {
                const distanceTiles = source.distanceTiles!;
                const oneWayMinutes = (distanceTiles * logisticsSettings.detourFactor)
                    / Math.max(logisticsSettings.speedTilesPerMinute, 0.001);
                const roundTripMinutes = 2 * oneWayMinutes + 2 * Math.max(logisticsSettings.portStopMinutes, 0);
                const suggestedBatch = Math.max(1, Math.ceil(
                    (1 + SHIPPING_SURPLUS_MARGIN) * deficit * (roundTripMinutes + 1) - 1e-9,
                ));
                const shipsNeeded = Math.max(1, Math.ceil(suggestedBatch / SHIP_SLOT_CAPACITY));
                return { source, distanceTiles, oneWayMinutes, roundTripMinutes, suggestedBatch, shipsNeeded };
            });

            const sufficient = scored.filter((entry) => entry.source.amount >= deficit);
            const pool = sufficient.length ? sufficient : scored;
            pool.sort((a, b) =>
                a.shipsNeeded - b.shipsNeeded
                || a.roundTripMinutes - b.roundTripMinutes
                || b.source.amount - a.source.amount);

            const best = pool[0]!;
            const perShipBatch = best.suggestedBatch / best.shipsNeeded;
            row.logistics = {
                sourceIslandId: best.source.islandId,
                sourceRegion: best.source.region,
                sourceNameEn: best.source.nameEn,
                sourceNameZh: best.source.nameZh,
                distanceTiles: best.distanceTiles,
                oneWayMinutes: best.oneWayMinutes,
                roundTripMinutes: best.roundTripMinutes,
                suggestedBatch: best.suggestedBatch,
                shipsNeeded: best.shipsNeeded,
                perShipBatch,
                slotUtilization: perShipBatch / SHIP_SLOT_CAPACITY,
                sourceSurplus: best.source.amount,
                surplusSufficient: best.source.amount >= deficit,
            };
        }
    }

    islandRows.sort((a, b) => {
        const regionA = REGION_ORDER[a.region] ?? 99;
        const regionB = REGION_ORDER[b.region] ?? 99;
        return regionA - regionB
            || b.residences - a.residences
            || a.nameEn.localeCompare(b.nameEn);
    });

    return islandRows;
}
