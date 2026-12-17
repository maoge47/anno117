import type { TradeRouteInfo } from "./saveParser";
import { PLAYER_PROFILE } from "./saveParser";
import type { LocalizedName, RouteAuditShip } from "./routeAudit";
import { SHIP_SLOT_UNITS } from "./routeAudit";
import type { IslandBalanceRow, IslandGoodRow, LogisticsSettings } from "./saveAnalysis";

/** Arrival cadence tolerance: arrivals within ±10% of one cycle of consumption are normal. */
export const ARRIVAL_TOLERANCE = 0.1;
/** Same 10% safety margin used by the shipping estimate (suggestedBatch). */
const SHIPPING_MARGIN = 0.1;
/** Arrival is considered high relative to storage when it reaches half the warehouse capacity. */
export const OVERFLOW_CAPACITY_RATIO = 0.5;
const EPS = 0.005;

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

function normalizeGoodName(name: string): string {
    return name.trim().toLowerCase();
}

function sessionOf(islandId: string): string {
    return islandId.split(":")[0] ?? "";
}

function routeDisplayName(route: { id: number; name: string }): string {
    return route.name || `Route ${route.id}`;
}

function roundTripFor(
    distanceTiles: number | null,
    settings: LogisticsSettings,
): { oneWayMinutes: number | null; roundTripMinutes: number | null } {
    if (distanceTiles === null) return { oneWayMinutes: null, roundTripMinutes: null };
    const oneWayMinutes = (distanceTiles * settings.detourFactor)
        / Math.max(settings.speedTilesPerMinute, 0.001);
    const roundTripMinutes = 2 * oneWayMinutes + 2 * Math.max(settings.portStopMinutes, 0);
    return { oneWayMinutes, roundTripMinutes };
}

function suggestIdleShips(
    idleShips: RouteAuditShip[],
    neededSlots: number,
    region: string,
): IdleShipSuggestion[] {
    if (neededSlots <= 0) return [];
    return idleShips
        .filter((ship) => ship.slotCount >= neededSlots)
        .sort((a, b) =>
            (a.region === region ? 0 : 1) - (b.region === region ? 0 : 1)
            || b.slotCount - a.slotCount
            || a.metaId - b.metaId)
        .slice(0, 3)
        .map((ship) => ({
            metaId: ship.metaId,
            slotCount: ship.slotCount,
            region: ship.region,
            typeNameEn: ship.typeNameEn,
            typeNameZh: ship.typeNameZh,
        }));
}

export function computeSupplyRouteLinkage(input: SupplyRouteLinkageInput): SupplyRouteLinkageResult {
    const playerProfile = input.playerProfile ?? PLAYER_PROFILE;
    const settings = input.logisticsSettings;
    const islandByArea = new Map<number, LinkageIslandInput>();
    const islandById = new Map<string, LinkageIslandInput>();
    for (const island of input.routeIslands) {
        islandById.set(island.id, island);
        for (const areaId of island.areaIds) islandByArea.set(areaId, island);
    }

    const distanceBetween = (a: LinkageIslandInput | undefined, b: LinkageIslandInput | undefined): number | null => {
        if (!a || !b || a.x === null || a.y === null || b.x === null || b.y === null) return null;
        if (sessionOf(a.id) !== sessionOf(b.id)) return null;
        return Math.hypot(a.x - b.x, a.y - b.y);
    };

    // -----------------------------------------------------------------------
    // Build route legs: one loading slot (product + slotIndex) paired with the
    // matching unloading entry (same product + same slotIndex) at a later stop.
    // -----------------------------------------------------------------------
    const legMap = new Map<string, LinkageLeg>();
    for (const route of input.routes) {
        if (route.owner !== playerProfile) continue;
        const stationCount = route.stations.length;
        if (stationCount < 2) continue;
        for (let i = 0; i < stationCount; i++) {
            const station = route.stations[i]!;
            const source = islandByArea.get(station.areaId);
            if (!source) continue;
            for (const good of station.goods) {
                if (!good.loading) continue;
                for (let step = 1; step < stationCount; step++) {
                    const j = (i + step) % stationCount;
                    const nextStation = route.stations[j]!;
                    for (const unload of nextStation.goods) {
                        if (unload.loading) continue;
                        if (unload.productGuid !== good.productGuid || unload.slotIndex !== good.slotIndex) continue;
                        const dest = islandByArea.get(nextStation.areaId);
                        if (!dest || dest.id === source.id) continue;
                        const key = `${route.id}|${good.productGuid}|${source.id}|${dest.id}`;
                        const existing = legMap.get(key);
                        if (existing) {
                            existing.slots += 1;
                            existing.capacityPerTrip = existing.slots * SHIP_SLOT_UNITS;
                            existing.coveragePerMinute = existing.roundTripMinutes !== null
                                ? existing.capacityPerTrip / (existing.roundTripMinutes + 1)
                                : null;
                            continue;
                        }
                        const goodName = input.names[String(good.productGuid)] ?? {
                            en: `Good ${good.productGuid}`,
                            zh: `商品 ${good.productGuid}`,
                        };
                        const distanceTiles = distanceBetween(source, dest);
                        const { oneWayMinutes, roundTripMinutes } = roundTripFor(distanceTiles, settings);
                        legMap.set(key, {
                            routeId: route.id,
                            routeName: routeDisplayName(route),
                            productGuid: good.productGuid,
                            goodNameEn: goodName.en,
                            goodNameZh: goodName.zh,
                            sourceIslandId: source.id,
                            sourceNameEn: source.nameEn,
                            sourceNameZh: source.nameZh,
                            sourceRegion: source.region,
                            destIslandId: dest.id,
                            destNameEn: dest.nameEn,
                            destNameZh: dest.nameZh,
                            destRegion: dest.region,
                            slots: 1,
                            capacityPerTrip: SHIP_SLOT_UNITS,
                            distanceTiles,
                            oneWayMinutes,
                            roundTripMinutes,
                            coveragePerMinute: roundTripMinutes !== null
                                ? SHIP_SLOT_UNITS / (roundTripMinutes + 1)
                                : null,
                            sourceBalancePerMinute: null,
                            destBalancePerMinute: null,
                            sourceHasSurplus: null,
                            destHasDeficit: null,
                            issues: [],
                        });
                    }
                }
            }
        }
    }

    const legs = Array.from(legMap.values()).sort((a, b) =>
        a.routeId - b.routeId
        || a.productGuid - b.productGuid
        || a.sourceIslandId.localeCompare(b.sourceIslandId)
        || a.destIslandId.localeCompare(b.destIslandId));

    // -----------------------------------------------------------------------
    // Index island good rows by product GUID (robust) with an English-name
    // fallback for rows whose demand data carries no product GUID.
    // -----------------------------------------------------------------------
    const goodRowByIslandGuid = new Map<string, { island: IslandBalanceRow; row: IslandGoodRow }>();
    const goodRowByIslandGood = new Map<string, { island: IslandBalanceRow; row: IslandGoodRow }>();
    for (const island of input.islands) {
        for (const row of island.goods) {
            if (row.productGuid) {
                const guidKey = `${island.islandId}|${row.productGuid}`;
                if (!goodRowByIslandGuid.has(guidKey)) goodRowByIslandGuid.set(guidKey, { island, row });
            }
            const nameKey = `${island.islandId}|${normalizeGoodName(row.name)}`;
            if (!goodRowByIslandGood.has(nameKey)) goodRowByIslandGood.set(nameKey, { island, row });
        }
    }
    const lookupGoodRow = (islandId: string, goodName: string, productGuid?: number) => {
        if (productGuid !== undefined) {
            const byGuid = goodRowByIslandGuid.get(`${islandId}|${productGuid}`);
            if (byGuid) return byGuid;
        }
        return goodRowByIslandGood.get(`${islandId}|${normalizeGoodName(goodName)}`);
    };

    // Reverse check on every leg: does the source really have a surplus and
    // does the destination really have a shortage?
    for (const leg of legs) {
        const sourceEntry = lookupGoodRow(leg.sourceIslandId, leg.goodNameEn, leg.productGuid);
        if (sourceEntry) {
            leg.sourceBalancePerMinute = sourceEntry.row.balancePerMinute;
            leg.sourceHasSurplus = sourceEntry.row.balancePerMinute > EPS;
            if (!leg.sourceHasSurplus) leg.issues.push("sourceNoSurplus");
        }
        const destEntry = lookupGoodRow(leg.destIslandId, leg.goodNameEn, leg.productGuid);
        if (destEntry) {
            leg.destBalancePerMinute = destEntry.row.balancePerMinute;
            leg.destHasDeficit = destEntry.row.balancePerMinute < -EPS;
            if (!leg.destHasDeficit) leg.issues.push("destNoDeficit");
        }
    }

    // -----------------------------------------------------------------------
    // A. Linkage rows for every consumable shortage with a shipping estimate.
    // -----------------------------------------------------------------------
    const rows: SupplyRouteLinkageRow[] = [];
    for (const island of input.islands) {
        for (const row of island.goods) {
            if (!row.consumable) continue;
            if (row.balancePerMinute >= -EPS || row.deficitPerMinute <= EPS) continue;
            if (!row.logistics) continue;
            const logistics = row.logistics;
            const goodKey = normalizeGoodName(row.name);
            // Match route legs by product GUID when known; fall back to the
            // normalized English name for rows without a product GUID.
            const legMatchesRow = (leg: LinkageLeg): boolean =>
                row.productGuid
                    ? String(leg.productGuid) === row.productGuid
                    : normalizeGoodName(leg.goodNameEn) === goodKey;
            const candidates = legs.filter((leg) =>
                leg.destIslandId === island.islandId && legMatchesRow(leg));
            const surplusSources = new Set(row.sources.map((source) => source.islandId));
            const surplusLegs = candidates.filter((leg) => surplusSources.has(leg.sourceIslandId));
            const recommendedLegs = surplusLegs.filter((leg) => leg.sourceIslandId === logistics.sourceIslandId);
            const fromRecommendedSource = recommendedLegs.length > 0;
            const matchedLegs = fromRecommendedSource ? recommendedLegs : surplusLegs;

            const requiredSlots = Math.max(1, Math.ceil(logistics.suggestedBatch / SHIP_SLOT_UNITS - 1e-9));
            const requiredRate = (1 + SHIPPING_MARGIN) * row.deficitPerMinute;

            let status: LinkageStatus;
            if (!candidates.length) {
                status = "uncovered";
            } else if (!surplusLegs.length) {
                status = "sourceShort";
            } else {
                const coverageValues = matchedLegs
                    .map((leg) => leg.coveragePerMinute)
                    .filter((value): value is number => value !== null);
                const existingCoverage = coverageValues.length
                    ? coverageValues.reduce((sum, value) => sum + value, 0)
                    : null;
                const existingCapacity = matchedLegs.reduce((sum, leg) => sum + leg.capacityPerTrip, 0);
                const sufficient = existingCoverage !== null
                    ? existingCoverage >= requiredRate - 1e-9
                    : existingCapacity >= logistics.suggestedBatch - 1e-9;
                status = sufficient ? "covered" : "insufficient";
            }

            const existingLegs = status === "uncovered" ? [] : (matchedLegs.length ? matchedLegs : candidates);
            const existingSlots = existingLegs.reduce((sum, leg) => sum + leg.slots, 0);
            const existingCapacityPerTrip = existingLegs.reduce((sum, leg) => sum + leg.capacityPerTrip, 0);
            const existingCoverageValues = existingLegs
                .map((leg) => leg.coveragePerMinute)
                .filter((value): value is number => value !== null);
            const existingCoveragePerMinute = existingCoverageValues.length
                ? existingCoverageValues.reduce((sum, value) => sum + value, 0)
                : null;

            let shortfallSlots = 0;
            if (status === "uncovered" || status === "insufficient") {
                shortfallSlots = Math.max(0, requiredSlots - existingSlots);
                if (status === "insufficient" && shortfallSlots === 0) shortfallSlots = 1;
            }

            const idleShips = suggestIdleShips(
                input.idleShips,
                status === "uncovered" ? requiredSlots : status === "insufficient" ? shortfallSlots : 0,
                island.region,
            );

            rows.push({
                islandId: island.islandId,
                islandNameEn: island.nameEn,
                islandNameZh: island.nameZh,
                region: island.region,
                goodId: row.goodId,
                goodGuid: row.productGuid ?? "",
                goodName: row.name,
                deficitPerMinute: row.deficitPerMinute,
                demandPerMinute: row.demandPerMinute,
                sourceIslandId: logistics.sourceIslandId,
                sourceNameEn: logistics.sourceNameEn,
                sourceNameZh: logistics.sourceNameZh,
                sourceRegion: logistics.sourceRegion,
                distanceTiles: logistics.distanceTiles,
                roundTripMinutes: logistics.roundTripMinutes,
                suggestedBatch: logistics.suggestedBatch,
                requiredSlots,
                sourceSurplus: logistics.sourceSurplus,
                surplusSufficient: logistics.surplusSufficient,
                existingLegs,
                existingSlots,
                existingCapacityPerTrip,
                existingCoveragePerMinute,
                status,
                shortfallSlots,
                fromRecommendedSource,
                idleShips,
            });
        }
    }

    const statusOrder: Record<LinkageStatus, number> = {
        uncovered: 0,
        insufficient: 1,
        sourceShort: 2,
        covered: 3,
    };
    rows.sort((a, b) =>
        statusOrder[a.status] - statusOrder[b.status]
        || b.deficitPerMinute - a.deficitPerMinute
        || a.islandNameEn.localeCompare(b.islandNameEn));

    // -----------------------------------------------------------------------
    // B. Arrival cadence alerts (no current stock required).
    // -----------------------------------------------------------------------
    interface AlertGroup {
        destIslandId: string;
        productGuid: number;
        legs: LinkageLeg[];
    }
    const alertGroups = new Map<string, AlertGroup>();
    for (const leg of legs) {
        if (leg.roundTripMinutes === null) continue;
        const key = `${leg.destIslandId}|${leg.productGuid}`;
        const group = alertGroups.get(key) ?? { destIslandId: leg.destIslandId, productGuid: leg.productGuid, legs: [] };
        group.legs.push(leg);
        alertGroups.set(key, group);
    }

    const alerts: ArrivalAlert[] = [];
    for (const group of alertGroups.values()) {
        const destEntry = lookupGoodRow(group.destIslandId, group.legs[0]!.goodNameEn, group.productGuid);
        if (!destEntry) continue;
        const { island, row } = destEntry;
        const demand = row.demandPerMinute;
        // Only resident-consumption rows have a known consumption rate.
        if (demand <= EPS) continue;

        const slots = group.legs.reduce((sum, leg) => sum + leg.slots, 0);
        const roundTripMinutes = group.legs.reduce(
            (sum, leg) => sum + (leg.roundTripMinutes ?? 0) * leg.slots,
            0,
        ) / Math.max(slots, 1);
        const cycleMinutes = roundTripMinutes + 1;
        const batchPerTrip = slots * SHIP_SLOT_UNITS;
        const cycleConsumption = demand * cycleMinutes;
        const suggestedBatch = Math.max(1, Math.ceil((1 + SHIPPING_MARGIN) * cycleConsumption - 1e-9));
        const suggestedSlots = Math.max(1, Math.ceil(suggestedBatch / SHIP_SLOT_UNITS - 1e-9));
        const warehouseCapacity = island.storageCapacity ?? null;
        const capacityRatio = warehouseCapacity !== null && warehouseCapacity > 0
            ? batchPerTrip / warehouseCapacity
            : null;
        const pureConsumer = row.capacityPerMinute <= EPS;
        const capacityHigh = warehouseCapacity !== null
            && warehouseCapacity > 0
            && batchPerTrip >= OVERFLOW_CAPACITY_RATIO * warehouseCapacity;

        let status: ArrivalAlertStatus = "normal";
        if (batchPerTrip < cycleConsumption * (1 - ARRIVAL_TOLERANCE) - 1e-9) {
            status = "shortage";
        } else if (batchPerTrip > suggestedBatch + 1e-9 && (capacityHigh || pureConsumer)) {
            status = "overflow";
        }

        let slotDelta = 0;
        if (status === "shortage") slotDelta = Math.max(1, suggestedSlots - slots);
        else if (status === "overflow") slotDelta = Math.min(0, suggestedSlots - slots);

        const routeIds: number[] = [];
        const routeNames: string[] = [];
        for (const leg of group.legs) {
            if (routeIds.includes(leg.routeId)) continue;
            routeIds.push(leg.routeId);
            routeNames.push(leg.routeName);
        }

        alerts.push({
            islandId: island.islandId,
            islandNameEn: island.nameEn,
            islandNameZh: island.nameZh,
            region: island.region,
            goodId: row.goodId,
            goodGuid: row.productGuid ?? "",
            goodName: row.name,
            goodNameEn: group.legs[0]!.goodNameEn,
            goodNameZh: group.legs[0]!.goodNameZh,
            routeIds,
            routeNames,
            slots,
            batchPerTrip,
            roundTripMinutes,
            cycleMinutes,
            demandPerMinute: demand,
            cycleConsumption,
            warehouseCapacity,
            capacityRatio,
            pureConsumer,
            suggestedBatch,
            status,
            shortagePerTrip: Math.max(0, cycleConsumption - batchPerTrip),
            excessPerTrip: Math.max(0, batchPerTrip - cycleConsumption),
            suggestedSlots,
            slotDelta,
        });
    }

    const alertOrder: Record<ArrivalAlertStatus, number> = { shortage: 0, overflow: 1, normal: 2 };
    alerts.sort((a, b) =>
        alertOrder[a.status] - alertOrder[b.status]
        || (b.status === "shortage" ? b.shortagePerTrip - a.shortagePerTrip : b.excessPerTrip - a.excessPerTrip)
        || a.islandNameEn.localeCompare(b.islandNameEn));

    const coveredCount = rows.filter((row) => row.status === "covered").length;
    const insufficientCount = rows.filter((row) => row.status === "insufficient").length;
    const uncoveredCount = rows.filter((row) => row.status === "uncovered").length;
    const sourceShortCount = rows.filter((row) => row.status === "sourceShort").length;
    const shortageAlertCount = alerts.filter((alert) => alert.status === "shortage").length;
    const overflowAlertCount = alerts.filter((alert) => alert.status === "overflow").length;

    return {
        rows,
        legs,
        alerts,
        totalGaps: rows.length,
        coveredCount,
        insufficientCount,
        uncoveredCount,
        sourceShortCount,
        mismatchedLegCount: legs.filter((leg) => leg.issues.length > 0).length,
        shortageAlertCount,
        overflowAlertCount,
        normalAlertCount: alerts.length - shortageAlertCount - overflowAlertCount,
        inventoryParsed: false,
    };
}
