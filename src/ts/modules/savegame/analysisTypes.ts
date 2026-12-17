import type { Goods } from "../../types/Goods";
import type { RecipeListItem } from "../../types/RecipeList";
import type { RouteAuditResult } from "./routeAudit";
import type { SupplyRouteLinkageResult } from "./linkageTypes";
import type { IslandBuildings, TradeRouteInfo, TradeShipInfo } from "./saveTypes";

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

export const DEFAULT_PRODUCTIVITY_SETTINGS: ProductivitySettings = {
    aqueductEnabled: false,
    fieldIrrigation: false,
    aquaArborica: false,
    hushing: false,
    activeItemGuids: [],
};

export interface IslandRootDemand {
    region: string;
    goodId: string;
    rate: number;
    /** Product asset GUID from saveClasses.json; used for GUID-based route matching. */
    productGuid: string | null;
}

export interface PreparedIsland extends IslandBuildings {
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

export interface RootDemand {
    region: string;
    goodId: string;
    rate: number;
    nameEn: string;
    nameZh: string;
}

export interface RequiredGood {
    region: string;
    goodId: string;
    node: Goods;
    rate: number;
}

export interface BuildingRow {
    region: string;
    goodId: string;
    name: string;
    buildingNameEn: string;
    buildingNameZh: string;
    buildingGuid: string;
    time: number;
    exact: number;
}

export interface BuildingNameEntry {
    en: string;
    zh: string;
}

export const REGION_ORDER: Record<string, number> = { Roman: 0, Celtic: 1, Egyptian: 2 };

/** Balance values smaller than this are treated as balanced (display rounds to 2 decimals). */
export const ISLAND_BALANCE_EPSILON = 0.005;
