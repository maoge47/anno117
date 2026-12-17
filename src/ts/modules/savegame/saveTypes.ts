export const PLAYER_PROFILE = 41;

export interface ClassPopulation {
    classGuid: string;
    residences: number;
    population: number;
}

export interface IslandBuildings {
    id: string;
    region: string;
    namePlain: string | null;
    nameGuid: string | null;
    areaIds: number[];
    /** Residences on this island per residence class GUID. */
    residencesByClass: Record<string, number>;
    /** Population on this island per residence class GUID. */
    populationByClass: Record<string, number>;
    residenceCount: number;
    populationCount: number;
    /** Top-left corner of the island square in map tiles (from the session map template). */
    x: number | null;
    y: number | null;
    /** Island rotation in 90-degree steps. */
    rotation: number | null;
    /** Island template file (.a7m) referenced by the map template. */
    mapFile: string | null;
    /** All building objects that exist in the save, including planned ones. */
    buildings: Record<string, number>;
    totalBuildings: number;
    /** Building objects marked as planned/blueprint (Infolayer icon 501194). */
    plannedBuildings: Record<string, number>;
    totalPlannedBuildings: number;
    /** Building objects that are neither planned nor marked with the blueprint icon. */
    actualBuildings: Record<string, number>;
    totalActualBuildings: number;
    /**
     * Sum of StorageCapacityRegistered over the island's built warehouse-type buildings
     * (trading post, warehouse, depot, ...). Null when no positive capacity was found.
     */
    storageCapacity: number | null;
    /** Last owner-change time in game-relative milliseconds (null when the field is missing). */
    ownerChangeTimeMs: number | null;
}

export interface ParsedSave {
    classPopulations: ClassPopulation[];
    totalResidences: number;
    totalPopulation: number;
    islands: IslandBuildings[];
    /** All trade routes stored in the save (player and AI); filter by owner. */
    tradeRoutes: TradeRouteInfo[];
    /** Ships found in the session object managers (player and AI). */
    ships: TradeShipInfo[];
}

export interface TradeRouteGood {
    productGuid: number;
    /** Slot capacity configured for this entry (the game stores 50 per slot). */
    amount: number;
    /** True when the ship loads this good at the station, false when it unloads. */
    loading: boolean;
    /** Zero-based cargo slot index used by this entry. */
    slotIndex: number;
}

export interface TradeRouteStation {
    stationId: number;
    /** AreaID of the station's island; maps to an island via the AreaID → template element formula. */
    areaId: number;
    goods: TradeRouteGood[];
}

export interface TradeRouteInfo {
    id: number;
    /** Route name with zero-width formatting characters removed. */
    name: string;
    /** Participant profile ID; PLAYER_PROFILE is the local player. */
    owner: number;
    /** MetaIDs of the ships assigned to the route. */
    shipMetaIds: number[];
    stations: TradeRouteStation[];
}

export interface ShipCargoSlot {
    /** 1 = goods, 2 = item stack, 3 = empty. */
    kind: number;
    productGuid: number | null;
    count: number;
}

export interface TradeShipInfo {
    metaId: number;
    /** Ship type asset GUID. */
    typeGuid: number;
    region: string;
    /** Ships without an OwnerProfile belong to the local player. */
    isPlayer: boolean;
    ownerProfile: number | null;
    /** World position in tiles (x, y); height is omitted. */
    x: number | null;
    y: number | null;
    /** Raw RouteStatus enum value from PropertyTradeRouteVehicle (0 when absent). */
    routeStatus: number | null;
    /** Building object ID the ship is currently heading to or docked at (0 when none). */
    targetBuildingId: number;
    cargoSlots: ShipCargoSlot[];
    moduleGuids: number[];
}
