import { SHIP_SLOT_UNITS } from "./routeAudit";
import { EPS } from "./linkageTypes";
import type {
    GoodRowLookup,
    IdleShipSuggestion,
    LinkageIslandInput,
    LinkageLeg,
    SupplyRouteLinkageInput,
} from "./linkageTypes";
import type { RouteAuditShip } from "./routeAudit";
import type { IslandBalanceRow, IslandGoodRow, LogisticsSettings } from "./analysisTypes";

export function normalizeGoodName(name: string): string {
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

export function suggestIdleShips(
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

export function buildRouteLegs(input: SupplyRouteLinkageInput, playerProfile: number): LinkageLeg[] {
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

    return legs;
}

export function createGoodRowLookup(islands: IslandBalanceRow[]): GoodRowLookup {
    const goodRowByIslandGuid = new Map<string, { island: IslandBalanceRow; row: IslandGoodRow }>();
    const goodRowByIslandGood = new Map<string, { island: IslandBalanceRow; row: IslandGoodRow }>();
    for (const island of islands) {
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

    return lookupGoodRow;
}

export function annotateLegSurpluses(legs: LinkageLeg[], lookupGoodRow: GoodRowLookup): void {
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
}
