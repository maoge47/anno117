import type { TradeRouteInfo } from "./saveTypes";
import type { LocalizedName, RouteAuditShip } from "./routeAudit";
import type { IslandBalanceRow, IslandGoodRow, LogisticsSettings } from "./analysisTypes";

/** Arrival cadence tolerance: arrivals within ±10% of one cycle of consumption are normal. */
export const ARRIVAL_TOLERANCE = 0.1;
/** Same 10% safety margin used by the shipping estimate (suggestedBatch). */
export const SHIPPING_MARGIN = 0.1;
/** Arrival is considered high relative to storage when it reaches half the warehouse capacity. */
export const OVERFLOW_CAPACITY_RATIO = 0.5;
export const EPS = 0.005;

export type LinkageLegIssueCode = "sourceNoSurplus" | "destNoDeficit";

export interface LinkageLeg {
    routeId: number;
    routeName: string;
    productGuid: number;
    goodNameEn: string;
    goodNameZh: string;
    sourceIslandId: string;
    sourceNameEn: string;
    sourceNameZh: string;
    sourceRegion: string;
    destIslandId: string;
    destNameEn: string;
    destNameZh: string;
    destRegion: string;
    slots: number;
    /** slots × 50 units per trip. */
    capacityPerTrip: number;
    distanceTiles: number | null;
    oneWayMinutes: number | null;
    roundTripMinutes: number | null;
    /** slots×50 / (roundTrip + 1); same basis as suggestedBatch. Null when distance is unknown. */
    coveragePerMinute: number | null;
    sourceBalancePerMinute: number | null;
    destBalancePerMinute: number | null;
    sourceHasSurplus: boolean | null;
    destHasDeficit: boolean | null;
    issues: LinkageLegIssueCode[];
}

export type LinkageStatus = "covered" | "insufficient" | "uncovered" | "sourceShort";

export interface IdleShipSuggestion {
    metaId: number;
    slotCount: number;
    region: string;
    typeNameEn: string;
    typeNameZh: string;
}

export interface SupplyRouteLinkageRow {
    islandId: string;
    islandNameEn: string;
    islandNameZh: string;
    region: string;
    goodId: string;
    goodGuid: string;
    goodName: string;
    deficitPerMinute: number;
    demandPerMinute: number;
    sourceIslandId: string;
    sourceNameEn: string;
    sourceNameZh: string;
    sourceRegion: string;
    distanceTiles: number | null;
    roundTripMinutes: number;
    suggestedBatch: number;
    requiredSlots: number;
    sourceSurplus: number;
    surplusSufficient: boolean;
    existingLegs: LinkageLeg[];
    existingSlots: number;
    existingCapacityPerTrip: number;
    existingCoveragePerMinute: number | null;
    status: LinkageStatus;
    shortfallSlots: number;
    fromRecommendedSource: boolean;
    idleShips: IdleShipSuggestion[];
}

export type ArrivalAlertStatus = "shortage" | "overflow" | "normal";

export interface ArrivalAlert {
    islandId: string;
    islandNameEn: string;
    islandNameZh: string;
    region: string;
    goodId: string;
    goodGuid: string;
    goodName: string;
    goodNameEn: string;
    goodNameZh: string;
    routeIds: number[];
    routeNames: string[];
    slots: number;
    batchPerTrip: number;
    roundTripMinutes: number;
    cycleMinutes: number;
    demandPerMinute: number;
    cycleConsumption: number;
    warehouseCapacity: number | null;
    capacityRatio: number | null;
    pureConsumer: boolean;
    suggestedBatch: number;
    status: ArrivalAlertStatus;
    shortagePerTrip: number;
    excessPerTrip: number;
    suggestedSlots: number;
    /** > 0: add this many slots; < 0: remove this many slots; 0: no slot change. */
    slotDelta: number;
}

export interface SupplyRouteLinkageResult {
    rows: SupplyRouteLinkageRow[];
    legs: LinkageLeg[];
    alerts: ArrivalAlert[];
    totalGaps: number;
    coveredCount: number;
    insufficientCount: number;
    uncoveredCount: number;
    sourceShortCount: number;
    mismatchedLegCount: number;
    shortageAlertCount: number;
    overflowAlertCount: number;
    normalAlertCount: number;
    /** False: per-good current stock is not decoded from the save; alerts are cadence-only. */
    inventoryParsed: boolean;
}

export interface LinkageIslandInput {
    id: string;
    region: string;
    nameEn: string;
    nameZh: string;
    areaIds: number[];
    x: number | null;
    y: number | null;
}

export interface SupplyRouteLinkageInput {
    islands: IslandBalanceRow[];
    routeIslands: LinkageIslandInput[];
    routes: TradeRouteInfo[];
    idleShips: RouteAuditShip[];
    names: Record<string, LocalizedName>;
    logisticsSettings: LogisticsSettings;
    playerProfile?: number;
}

export type GoodRowLookup = (
    islandId: string,
    goodName: string,
    productGuid?: number,
) => { island: IslandBalanceRow; row: IslandGoodRow } | undefined;
