import type { TradeRouteInfo, TradeShipInfo } from "./saveParser";
import { PLAYER_PROFILE } from "./saveParser";

export interface LocalizedName {
    en: string;
    zh: string;
}

export interface RouteAuditIsland {
    id: string;
    region: string;
    nameEn: string;
    nameZh: string;
    areaIds: number[];
}

export interface RouteAuditGoodRef extends LocalizedName {
    guid: number;
    count?: number;
}

export type RouteAuditIssueCode =
    | "noShip"
    | "missingShip"
    | "cargoMismatch"
    | "unusedSlots"
    | "slotOverflow"
    | "unloadMismatch"
    | "noGoods";

export interface RouteAuditIssue {
    code: RouteAuditIssueCode;
    severity: "warning" | "info";
    shipMetaId?: number;
    shipSlots?: number;
    routeSlots?: number;
    loadSlots?: number;
    unloadSlots?: number;
    goods?: RouteAuditGoodRef[];
}

export interface RouteAuditStationGood {
    productGuid: number;
    nameEn: string;
    nameZh: string;
    amount: number;
    loading: boolean;
    slotIndex: number;
}

export interface RouteAuditStation {
    stationId: number;
    areaId: number;
    islandId: string | null;
    nameEn: string;
    nameZh: string;
    region: string | null;
    goods: RouteAuditStationGood[];
}

export interface RouteAuditGoodSummary {
    productGuid: number;
    nameEn: string;
    nameZh: string;
    loadSlots: number;
    unloadSlots: number;
}

export interface RouteAuditShipCargo {
    productGuid: number;
    nameEn: string;
    nameZh: string;
    count: number;
    slotIndex: number;
}

export interface RouteAuditShip {
    metaId: number;
    typeGuid: number;
    typeNameEn: string;
    typeNameZh: string;
    region: string;
    slotCount: number;
    capacity: number;
    usedUnits: number;
    cargo: RouteAuditShipCargo[];
    routeStatus: number | null;
    targetBuildingId: number;
    idle: boolean;
}

export interface RouteAuditRow {
    id: number;
    name: string;
    /** Region of the first station island, used for grouping and labels. */
    region: string | null;
    stations: RouteAuditStation[];
    goods: RouteAuditGoodSummary[];
    /** Number of distinct cargo slots the route configuration uses. */
    routeSlots: number;
    ships: RouteAuditShip[];
    missingShipIds: number[];
    issues: RouteAuditIssue[];
    warningCount: number;
    infoCount: number;
}

export interface RouteAuditResult {
    routes: RouteAuditRow[];
    idleShips: RouteAuditShip[];
    totalRoutes: number;
    totalShips: number;
    assignedShipCount: number;
    warningCount: number;
    infoCount: number;
}

export interface RouteAuditInput {
    islands: RouteAuditIsland[];
    routes: TradeRouteInfo[];
    ships: TradeShipInfo[];
    /** GUID → localized name table (buildingNames.json). */
    names: Record<string, LocalizedName>;
    playerProfile?: number;
}

/** Fixed cargo units per hold slot (also stored as Amount on each route good entry). */
export const SHIP_SLOT_UNITS = 50;

function nameForGuid(guid: number, names: Record<string, LocalizedName>, fallbackPrefix: string): LocalizedName {
    const entry = names[String(guid)];
    if (entry) return entry;
    return { en: `${fallbackPrefix} ${guid}`, zh: `${fallbackPrefix} ${guid}` };
}

function auditShip(ship: TradeShipInfo, names: Record<string, LocalizedName>, idle: boolean): RouteAuditShip {
    const typeName = nameForGuid(ship.typeGuid, names, "Ship");
    const cargo: RouteAuditShipCargo[] = [];
    let usedUnits = 0;
    ship.cargoSlots.forEach((slot, slotIndex) => {
        if (slot.kind !== 1 || slot.productGuid === null || slot.count <= 0) return;
        const goodName = nameForGuid(slot.productGuid, names, "Good");
        cargo.push({
            productGuid: slot.productGuid,
            nameEn: goodName.en,
            nameZh: goodName.zh,
            count: slot.count,
            slotIndex,
        });
        usedUnits += slot.count;
    });
    return {
        metaId: ship.metaId,
        typeGuid: ship.typeGuid,
        typeNameEn: typeName.en,
        typeNameZh: typeName.zh,
        region: ship.region,
        slotCount: ship.cargoSlots.length,
        capacity: ship.cargoSlots.length * SHIP_SLOT_UNITS,
        usedUnits,
        cargo,
        routeStatus: ship.routeStatus,
        targetBuildingId: ship.targetBuildingId,
        idle,
    };
}

export function computeRouteAudit(input: RouteAuditInput): RouteAuditResult {
    const playerProfile = input.playerProfile ?? PLAYER_PROFILE;
    const islandByArea = new Map<number, RouteAuditIsland>();
    for (const island of input.islands) {
        for (const areaId of island.areaIds) islandByArea.set(areaId, island);
    }

    const playerRoutes = input.routes.filter((route) => route.owner === playerProfile);
    const playerShips = input.ships.filter((ship) => ship.isPlayer);
    const shipByMetaId = new Map(input.ships.map((ship) => [ship.metaId, ship]));

    const assignedMetaIds = new Set<number>();
    const rows: RouteAuditRow[] = [];

    for (const route of playerRoutes) {
        const issues: RouteAuditIssue[] = [];
        const stations: RouteAuditStation[] = route.stations.map((station) => {
            const island = islandByArea.get(station.areaId);
            return {
                stationId: station.stationId,
                areaId: station.areaId,
                islandId: island?.id ?? null,
                nameEn: island?.nameEn ?? `Area ${station.areaId}`,
                nameZh: island?.nameZh ?? `区域 ${station.areaId}`,
                region: island?.region ?? null,
                goods: station.goods.map((good) => {
                    const goodName = nameForGuid(good.productGuid, input.names, "Good");
                    return {
                        productGuid: good.productGuid,
                        nameEn: goodName.en,
                        nameZh: goodName.zh,
                        amount: good.amount,
                        loading: good.loading,
                        slotIndex: good.slotIndex,
                    };
                }),
            };
        });

        // Per-good load/unload slot totals and configured slot count.
        const goodsByGuid = new Map<number, RouteAuditGoodSummary>();
        const slotIndexes = new Set<number>();
        for (const station of route.stations) {
            for (const good of station.goods) {
                slotIndexes.add(good.slotIndex);
                const goodName = nameForGuid(good.productGuid, input.names, "Good");
                const summary = goodsByGuid.get(good.productGuid) ?? {
                    productGuid: good.productGuid,
                    nameEn: goodName.en,
                    nameZh: goodName.zh,
                    loadSlots: 0,
                    unloadSlots: 0,
                };
                if (good.loading) summary.loadSlots += 1;
                else summary.unloadSlots += 1;
                goodsByGuid.set(good.productGuid, summary);
            }
        }
        const routeSlots = slotIndexes.size;
        const configuredGoods = new Set(goodsByGuid.keys());

        if (!route.shipMetaIds.length) {
            issues.push({ code: "noShip", severity: "warning" });
        }
        if (routeSlots === 0) {
            issues.push({ code: "noGoods", severity: "warning" });
        }

        for (const summary of goodsByGuid.values()) {
            if (summary.loadSlots === summary.unloadSlots) continue;
            issues.push({
                code: "unloadMismatch",
                severity: "warning",
                loadSlots: summary.loadSlots,
                unloadSlots: summary.unloadSlots,
                goods: [{ guid: summary.productGuid, en: summary.nameEn, zh: summary.nameZh }],
            });
        }

        const ships: RouteAuditShip[] = [];
        const missingShipIds: number[] = [];
        for (const metaId of route.shipMetaIds) {
            assignedMetaIds.add(metaId);
            const ship = shipByMetaId.get(metaId);
            if (!ship) {
                missingShipIds.push(metaId);
                issues.push({ code: "missingShip", severity: "warning", shipMetaId: metaId });
                continue;
            }
            const audited = auditShip(ship, input.names, false);
            ships.push(audited);

            const unexpectedCargo = audited.cargo.filter((entry) => !configuredGoods.has(entry.productGuid));
            if (unexpectedCargo.length) {
                issues.push({
                    code: "cargoMismatch",
                    severity: "warning",
                    shipMetaId: metaId,
                    goods: unexpectedCargo.map((entry) => ({
                        guid: entry.productGuid,
                        en: entry.nameEn,
                        zh: entry.nameZh,
                        count: entry.count,
                    })),
                });
            }
            if (routeSlots > 0 && audited.slotCount > routeSlots) {
                issues.push({
                    code: "unusedSlots",
                    severity: "info",
                    shipMetaId: metaId,
                    shipSlots: audited.slotCount,
                    routeSlots,
                });
            } else if (routeSlots > audited.slotCount) {
                issues.push({
                    code: "slotOverflow",
                    severity: "warning",
                    shipMetaId: metaId,
                    shipSlots: audited.slotCount,
                    routeSlots,
                });
            }
        }

        const goods = Array.from(goodsByGuid.values()).sort((a, b) =>
            a.nameEn.localeCompare(b.nameEn));
        const warningCount = issues.filter((issue) => issue.severity === "warning").length;
        const infoCount = issues.length - warningCount;

        rows.push({
            id: route.id,
            name: route.name,
            region: stations.find((station) => station.region)?.region ?? null,
            stations,
            goods,
            routeSlots,
            ships,
            missingShipIds,
            issues,
            warningCount,
            infoCount,
        });
    }

    rows.sort((a, b) =>
        b.warningCount - a.warningCount
        || a.id - b.id);

    const idleShips = playerShips
        .filter((ship) => !assignedMetaIds.has(ship.metaId))
        .map((ship) => auditShip(ship, input.names, true))
        .sort((a, b) => a.region.localeCompare(b.region) || a.metaId - b.metaId);

    const assignedShipCount = rows.reduce((sum, row) => sum + row.ships.length, 0);

    return {
        routes: rows,
        idleShips,
        totalRoutes: rows.length,
        totalShips: playerShips.length,
        assignedShipCount,
        warningCount: rows.reduce((sum, row) => sum + row.warningCount, 0),
        infoCount: rows.reduce((sum, row) => sum + row.infoCount, 0),
    };
}
