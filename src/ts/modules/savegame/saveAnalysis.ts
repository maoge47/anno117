import { GoodsRepository } from "../GoodRepository";
import type { Goods } from "../../types/Goods";
import type { RecipeListItem } from "../../types/RecipeList";
import { parseSaveGame } from "./saveParser";
import type { ParsedSave, IslandBuildings, TradeRouteInfo, TradeShipInfo } from "./saveParser";
import { computeRouteAudit } from "./routeAudit";
import type { RouteAuditResult } from "./routeAudit";
import { computeSupplyRouteLinkage } from "./linkage";
import type { SupplyRouteLinkageResult } from "./linkage";

export interface SaveClassNeed {
    needGuid: string;
    productGuid: string | null;
    nameEn: string | null;
    nameZh: string | null;
    rate: number;
    goodId: string | null;
}

interface SaveClassInfo {
    region: string;
    nameEn: string;
    nameZh: string;
    residenceNameEn: string;
    residenceNameZh: string;
    needs: SaveClassNeed[];
}

interface SaveClassesData {
    residences: Record<string, SaveClassInfo>;
}

export interface PopulationRow {
    classGuid: string;
    region: string;
    nameEn: string;
    nameZh: string;
    residences: number;
    population: number;
}

export interface IslandCount {
    islandId: string;
    nameEn: string;
    nameZh: string;
    count: number;
}

export interface RequirementRow {
    region: string;
    goodId: string;
    name: string;
    buildingNameEn: string;
    buildingNameZh: string;
    buildingGuid: string;
    existing: number;
    existingByIsland: IslandCount[];
    existingPlanned: number;
    existingPlannedByIsland: IslandCount[];
    demandPerMinute: number;
    buildingsExact: number;
    buildings: number;
}

export interface UnsupportedNeedRow {
    classGuid: string;
    nameEn: string;
    nameZh: string;
    rate: number;
    residences: number;
}

export interface ProductivitySettings {
    aqueductEnabled: boolean;
    fieldIrrigation: boolean;
    aquaArborica: boolean;
    hushing: boolean;
    activeItemGuids: string[];
}

export interface IslandTransferSuggestion {
    islandId: string;
    region: string;
    nameEn: string;
    nameZh: string;
    /** Transferable amount per minute. */
    amount: number;
    /** Straight-line tile distance between the two islands; null for other sessions or missing coordinates. */
    distanceTiles: number | null;
}

export interface LogisticsSettings {
    /** Multiplier applied to straight-line tile distance to approximate the sailing path. */
    detourFactor: number;
    /** Ship speed in map tiles per minute. */
    speedTilesPerMinute: number;
    /** Docking + loading/unloading time per stop, in minutes. */
    portStopMinutes: number;
}

export const DEFAULT_LOGISTICS_SETTINGS: LogisticsSettings = {
    detourFactor: 1.3,
    speedTilesPerMinute: 240,
    portStopMinutes: 0.5,
};

/** Fixed cargo slot capacity (units) for the simplified shipping model: one slot serves one island. */
export const SHIP_SLOT_CAPACITY = 50;

/** Margin applied to the per-cycle demand when sizing the suggested shipment. */
export const SHIPPING_SURPLUS_MARGIN = 0.1;

/** Chinese numeral used by the island ordinal suffix (岛一, 岛二, ...). */
function chineseOrdinal(value: number): string {
    if (value < 1) return "一";
    if (value < 10) return ["零", "一", "二", "三", "四", "五", "六", "七", "八", "九"][value]!;
    if (value < 20) return `十${value === 10 ? "" : chineseOrdinal(value % 10)}`;
    if (value < 100) return `${chineseOrdinal(Math.floor(value / 10))}十${value % 10 === 0 ? "" : chineseOrdinal(value % 10)}`;
    return String(value);
}

export interface IslandLogisticsAdvice {
    sourceIslandId: string;
    sourceRegion: string;
    sourceNameEn: string;
    sourceNameZh: string;
    distanceTiles: number;
    oneWayMinutes: number;
    roundTripMinutes: number;
    /** Suggested total shipment per round trip (with margin), spread across ships. */
    suggestedBatch: number;
    shipsNeeded: number;
    perShipBatch: number;
    /** Average slot utilization per ship (0..1). */
    slotUtilization: number;
    sourceSurplus: number;
    surplusSufficient: boolean;
}

export interface IslandGoodRow {
    goodId: string;
    name: string;
    buildingNameEn: string;
    buildingNameZh: string;
    buildingGuid: string;
    /** Product asset GUID (from resident demand data); null when the island only produces the good. */
    productGuid: string | null;
    /** Whether residents consume this good directly (final consumer good). */
    consumable: boolean;
    demandPerMinute: number;
    capacityPerMinute: number;
    plannedCapacityPerMinute: number;
    balancePerMinute: number;
    balanceWithPlannedPerMinute: number;
    existingBuildings: number;
    plannedBuildings: number;
    /** Positive shortage (units/min) when local capacity cannot cover demand. */
    deficitPerMinute: number;
    /** Buildings needed on this island to cover the whole shortage locally. */
    localBuildingsToCoverDeficit: number;
    /** Other islands in the empire with a surplus that can cover this shortage. */
    sources: IslandTransferSuggestion[];
    /** Other islands in the empire that need this surplus. */
    destinations: IslandTransferSuggestion[];
    /** Shipping estimate from the best source island (shortage rows only). */
    logistics: IslandLogisticsAdvice | null;
}

export interface IslandBalanceRow {
    islandId: string;
    region: string;
    nameEn: string;
    nameZh: string;
    population: number;
    residences: number;
    goods: IslandGoodRow[];
    shortageCount: number;
    surplusCount: number;
    balancedCount: number;
    /** Sum of StorageCapacityRegistered on built warehouses of the island (null when unknown). */
    storageCapacity: number | null;
    /** Last owner-change time in game-relative milliseconds (null when unknown). */
    ownerChangeTimeMs: number | null;
}

export interface SaveAnalysisResult {
    populations: PopulationRow[];
    totalPopulation: number;
    totalResidences: number;
    requirements: RequirementRow[];
    islands: IslandBalanceRow[];
    /** Audit of the player's trade routes and ships read from the save. */
    routeAudit?: RouteAuditResult;
    /** Supply ↔ route linkage and arrival cadence alerts. */
    supplyRouteLinkage?: SupplyRouteLinkageResult;
    unsupportedNeeds: UnsupportedNeedRow[];
}

const DEFAULT_PRODUCTIVITY_SETTINGS: ProductivitySettings = {
    aqueductEnabled: false,
    fieldIrrigation: false,
    aquaArborica: false,
    hushing: false,
    activeItemGuids: [],
};

interface IslandRootDemand {
    region: string;
    goodId: string;
    rate: number;
    /** Product asset GUID from saveClasses.json; used for GUID-based route matching. */
    productGuid: string | null;
}

interface PreparedIsland extends IslandBuildings {
    nameEn: string;
    nameZh: string;
    /** Final consumer goods demanded by the residents living on this island. */
    rootDemands: IslandRootDemand[];
}

export interface PreparedSave {
    populations: PopulationRow[];
    totalPopulation: number;
    totalResidences: number;
    islands: PreparedIsland[];
    charcoalGuids: string[];
    rootDemands: RootDemand[];
    unsupportedNeeds: UnsupportedNeedRow[];
    buildingNames: Record<string, BuildingNameEntry>;
    goodsById: Map<string, RecipeListItem>;
    tradeRoutes: TradeRouteInfo[];
    ships: TradeShipInfo[];
}

export interface PreparedRequirement {
    region: string;
    goodId: string;
    name: string;
    buildingNameEn: string;
    buildingNameZh: string;
    buildingGuid: string;
    time: number;
    demandRate: number;
    needsFuel: boolean;
    existing: number;
    existingByIsland: IslandCount[];
}

export interface PreparedAnalysis {
    populations: PopulationRow[];
    totalPopulation: number;
    totalResidences: number;
    unsupportedNeeds: UnsupportedNeedRow[];
    requiredGoods: Array<{ region: string; goodId: string; node: Goods; rate: number }>;
}

interface RootDemand {
    region: string;
    goodId: string;
    rate: number;
    nameEn: string;
    nameZh: string;
}

interface RequiredGood {
    region: string;
    goodId: string;
    node: Goods;
    rate: number;
}

interface BuildingRow {
    region: string;
    goodId: string;
    name: string;
    buildingNameEn: string;
    buildingNameZh: string;
    buildingGuid: string;
    time: number;
    exact: number;
}

interface BuildingNameEntry {
    en: string;
    zh: string;
}

let classesPromise: Promise<SaveClassesData> | null = null;
let buildingNamesPromise: Promise<Record<string, BuildingNameEntry>> | null = null;
let islandNamesPromise: Promise<Record<string, BuildingNameEntry>> | null = null;

async function loadClasses(): Promise<SaveClassesData> {
    if (!classesPromise) {
        classesPromise = fetch("./assets/data/saveClasses.json")
            .then((response) => {
                if (!response.ok) throw new Error(`Failed to load save class data (${response.status})`);
                return response.json() as Promise<SaveClassesData>;
            })
            .catch((error) => {
                classesPromise = null;
                throw error;
            });
    }
    return classesPromise;
}

async function loadBuildingNames(): Promise<Record<string, BuildingNameEntry>> {
    if (!buildingNamesPromise) {
        buildingNamesPromise = fetch("./assets/data/buildingNames.json")
            .then((response) => {
                if (!response.ok) throw new Error(`Failed to load building names (${response.status})`);
                return response.json() as Promise<Record<string, BuildingNameEntry>>;
            })
            .catch((error) => {
                buildingNamesPromise = null;
                throw error;
            });
    }
    return buildingNamesPromise;
}

async function loadIslandNames(): Promise<Record<string, BuildingNameEntry>> {
    if (!islandNamesPromise) {
        islandNamesPromise = fetch("./assets/data/islandNames.json")
            .then((response) => {
                if (!response.ok) throw new Error(`Failed to load island names (${response.status})`);
                return response.json() as Promise<Record<string, BuildingNameEntry>>;
            })
            .catch((error) => {
                islandNamesPromise = null;
                throw error;
            });
    }
    return islandNamesPromise;
}

function capitalizeRegion(region: string): string {
    if (!region) return region;
    return region.charAt(0).toUpperCase() + region.slice(1).toLowerCase();
}

function availableRegions(goodId: string, goodsById: Map<string, RecipeListItem>): string[] {
    const good = goodsById.get(goodId);
    if (!good?.files) return [];
    return Object.keys(good.files).map(capitalizeRegion);
}

function chooseProductionRegion(
    goodId: string,
    homeRegion: string,
    goodsById: Map<string, RecipeListItem>,
): string | null {
    const regions = availableRegions(goodId, goodsById);
    if (!regions.length) return null;
    const home = regions.find((region) => region.toLowerCase() === homeRegion.toLowerCase());
    return home ?? regions[0]!;
}

const REGION_ORDER: Record<string, number> = { Roman: 0, Celtic: 1, Egyptian: 2 };

function aqueductProductivity(node: Goods, settings: ProductivitySettings): number {
    if (!settings.aqueductEnabled) return 0;
    if (node.type === "arable_farm" && settings.fieldIrrigation) return 0.5;
    if (node.type === "plantation" && settings.aquaArborica) return 0.5;
    if (node.type === "mine" && settings.hushing) return 0.5;
    return 0;
}

function normalizeItemTargetName(name: string): string {
    return name.trim().toLowerCase().replace(/[_-]/g, " ");
}

function itemProductivity(node: Goods, itemTargets: Map<string, { productivity: number; targets: Set<string> }>, activeItemGuids: string[]): number {
    const goodName = normalizeItemTargetName(node.name ?? "");
    if (!goodName) return 0;
    let productivity = 0;
    for (const guid of activeItemGuids) {
        const item = itemTargets.get(guid);
        if (!item) continue;
        if (item.targets.has(goodName)) productivity += item.productivity;
    }
    return productivity;
}

function nodeProductivity(
    node: Goods,
    settings: ProductivitySettings,
    itemProductivityMap: Map<string, { productivity: number; targets: Set<string> }>,
): number {
    return 1
        + aqueductProductivity(node, settings)
        + itemProductivity(node, itemProductivityMap, settings.activeItemGuids);
}

/** Balance values smaller than this are treated as balanced (display rounds to 2 decimals). */
const ISLAND_BALANCE_EPSILON = 0.005;

async function loadItemProductivity(): Promise<Map<string, { productivity: number; targets: Set<string> }>> {
    const result = new Map<string, { productivity: number; targets: Set<string> }>();
    const repository = GoodsRepository.getInstance();
    await repository.loadItemCompatibility();
    const guids = new Set<string>();
    for (const chain of repository.getCompatibleItemChains()) {
        for (const item of chain.items) guids.add(item.guid);
    }
    await Promise.all(Array.from(guids).map(async (guid) => {
        const item = await repository.loadItemDetails(guid);
        result.set(guid, item);
    }));
    return result;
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

export function computeAnalysis(
    prepared: PreparedSave,
    analysis: PreparedAnalysis,
    productivitySettings: ProductivitySettings = DEFAULT_PRODUCTIVITY_SETTINGS,
    itemProductivityMap: Map<string, { productivity: number; targets: Set<string> }> = new Map(),
    logisticsSettings: LogisticsSettings = DEFAULT_LOGISTICS_SETTINGS,
): SaveAnalysisResult {
    // Heated buildings burn charcoal (120 s per unit); charcoal works produce one unit per 30 s.
    const buildings = new Map<string, BuildingRow>();
    const fuelByRegion = new Map<string, number>();

    for (const entry of analysis.requiredGoods) {
        const time = entry.node.time || 60;
        const buildingName = prepared.buildingNames[entry.node.guid] ?? prepared.buildingNames[entry.goodId];
        const fallbackName = entry.node.name || entry.goodId;
        const productivity = nodeProductivity(entry.node, productivitySettings, itemProductivityMap);
        const adjustedTime = productivity > 0 ? time / productivity : time;
        const exact = (entry.rate * adjustedTime) / 60;
        buildings.set(`${entry.region}:${entry.goodId}`, {
            region: entry.region,
            goodId: entry.goodId,
            name: fallbackName,
            buildingNameEn: buildingName?.en ?? fallbackName,
            buildingNameZh: buildingName?.zh ?? buildingName?.en ?? fallbackName,
            buildingGuid: entry.node.guid || "",
            time,
            exact,
        });
        if (entry.node.needs_fuel) {
            const charcoalPerMinute = exact * (60 / 120);
            const charcoalBuildings = charcoalPerMinute / (60 / 30);
            fuelByRegion.set(entry.region, (fuelByRegion.get(entry.region) ?? 0) + charcoalBuildings);
        }
    }

    for (const [region, count] of fuelByRegion.entries()) {
        const key = `${region}:charcoal`;
        const existing = buildings.get(key);
        if (existing) {
            existing.exact += count;
        } else {
            const charcoalName = prepared.buildingNames["charcoal"] ?? { en: "Charcoal Burner", zh: "炭窑" };
            buildings.set(key, {
                region,
                goodId: "charcoal",
                name: "Charcoal",
                buildingNameEn: charcoalName.en,
                buildingNameZh: charcoalName.zh,
                buildingGuid: "",
                time: 30,
                exact: count,
            });
        }
    }

    const islandsByRegion = new Map<string, PreparedIsland[]>();
    for (const island of prepared.islands) {
        const list = islandsByRegion.get(island.region) ?? [];
        list.push(island);
        islandsByRegion.set(island.region, list);
    }

    const requirements: RequirementRow[] = Array.from(buildings.values())
        .map((row) => {
            const matchingGuids = row.goodId === "charcoal"
                ? prepared.charcoalGuids
                : row.buildingGuid ? [row.buildingGuid] : [];
            const buildCounts = (property: "actualBuildings" | "plannedBuildings"): IslandCount[] =>
                (islandsByRegion.get(row.region) ?? [])
                    .map((island) => ({
                        islandId: island.id,
                        nameEn: island.nameEn,
                        nameZh: island.nameZh,
                        count: matchingGuids.reduce(
                            (sum, guid) => sum + (island[property][guid] ?? 0),
                            0,
                        ),
                    }))
                    .filter((entry) => entry.count > 0)
                    .sort((a, b) => b.count - a.count || a.nameEn.localeCompare(b.nameEn));
            const existingByIsland = buildCounts("actualBuildings");
            const existingPlannedByIsland = buildCounts("plannedBuildings");
            const existing = existingByIsland.reduce((sum, entry) => sum + entry.count, 0);
            const existingPlanned = existingPlannedByIsland.reduce((sum, entry) => sum + entry.count, 0);
            return {
                region: row.region,
                goodId: row.goodId,
                name: row.name,
                buildingNameEn: row.buildingNameEn,
                buildingNameZh: row.buildingNameZh,
                buildingGuid: row.buildingGuid,
                existing,
                existingByIsland,
                existingPlanned,
                existingPlannedByIsland,
                demandPerMinute: (row.exact * 60) / row.time,
                buildingsExact: row.exact,
                buildings: Math.ceil(row.exact - 1e-9),
            };
        })
        .sort((a, b) => {
            const regionA = REGION_ORDER[a.region] ?? 99;
            const regionB = REGION_ORDER[b.region] ?? 99;
            return regionA - regionB || b.buildings - a.buildings || a.name.localeCompare(b.name);
        });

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

    const routeAudit = computeRouteAudit({
        islands: prepared.islands,
        routes: prepared.tradeRoutes,
        ships: prepared.ships,
        names: prepared.buildingNames,
    });

    const supplyRouteLinkage = computeSupplyRouteLinkage({
        islands: islandRows,
        routeIslands: prepared.islands,
        routes: prepared.tradeRoutes,
        idleShips: routeAudit.idleShips,
        names: prepared.buildingNames,
        logisticsSettings,
    });

    return {
        populations: analysis.populations,
        totalPopulation: analysis.totalPopulation,
        totalResidences: analysis.totalResidences,
        requirements,
        islands: islandRows,
        routeAudit,
        supplyRouteLinkage,
        unsupportedNeeds: analysis.unsupportedNeeds,
    };
}

export async function analyzeSaveGame(bytes: Uint8Array, productivitySettings: ProductivitySettings = DEFAULT_PRODUCTIVITY_SETTINGS): Promise<SaveAnalysisResult> {
    const prepared = await prepareSaveAnalysis(bytes);
    const analysis = await prepareAnalysis(prepared);
    const itemProductivityMap = productivitySettings.activeItemGuids.length
        ? await loadItemProductivity()
        : new Map<string, { productivity: number; targets: Set<string> }>();
    return computeAnalysis(prepared, analysis, productivitySettings, itemProductivityMap);
}
