import { readI32, readI64, readU16, utf16 } from "./binaryReader";
import type { FileDB } from "./fileDb";
import type { TradeRouteGood, TradeRouteInfo, TradeRouteStation } from "./saveTypes";

function decodeCleanText(data: Uint8Array): string {
    return utf16.decode(data).split("\0")[0]?.replace(/\u200b/g, "").trim() ?? "";
}

export function parseTradeRoutes(db: FileDB): TradeRouteInfo[] {
    const routes: TradeRouteInfo[] = [];
    for (const manager of db.path("MetaGameManager", "SessionTradeRouteManager")) {
        for (const routeMap of db.tags(manager, "RouteMap")) {
            for (const entry of routeMap.children ?? []) {
                if (!entry.children) continue;
                const idAttr = db.attr(entry, "ID");
                if (!idAttr || idAttr.length < 4) continue;
                const ownerAttr = db.attr(entry, "Owner");
                const shipsAttr = db.attr(entry, "Ships");
                const shipMetaIds: number[] = [];
                if (shipsAttr) {
                    for (let offset = 0; offset + 8 <= shipsAttr.length; offset += 8) {
                        shipMetaIds.push(readI64(shipsAttr, offset));
                    }
                }
                const stations: TradeRouteStation[] = [];
                for (const stationsTag of db.tags(entry, "Stations")) {
                    for (const station of stationsTag.children ?? []) {
                        if (!station.children) continue;
                        const areaAttr = db.attr(station, "AreaID");
                        if (!areaAttr || areaAttr.length < 2) continue;
                        const goods: TradeRouteGood[] = [];
                        for (const goodInfos of db.tags(station, "GoodInfos")) {
                            for (const good of goodInfos.children ?? []) {
                                if (!good.children) continue;
                                const productAttr = db.attr(good, "ProductGUID");
                                if (!productAttr || productAttr.length < 4) continue;
                                const amountAttr = db.attr(good, "Amount");
                                const loadingAttr = db.attr(good, "IsLoading");
                                const indexAttr = db.attr(good, "Index");
                                goods.push({
                                    productGuid: readI32(productAttr, 0),
                                    amount: amountAttr && amountAttr.length >= 4 ? readI32(amountAttr, 0) : 0,
                                    // The game omits IsLoading for loading entries and stores 0 for unloading.
                                    loading: !loadingAttr || loadingAttr.length === 0 || loadingAttr[0] !== 0,
                                    slotIndex: indexAttr && indexAttr.length >= 4 ? readI32(indexAttr, 0) : 0,
                                });
                            }
                        }
                        const stationIdAttr = db.attr(station, "StationID");
                        stations.push({
                            stationId: stationIdAttr && stationIdAttr.length >= 4 ? readI32(stationIdAttr, 0) : 0,
                            areaId: readU16(areaAttr, 0),
                            goods,
                        });
                    }
                }
                routes.push({
                    id: readI32(idAttr, 0),
                    name: decodeCleanText(db.attr(entry, "Name") ?? new Uint8Array()),
                    owner: ownerAttr && ownerAttr.length >= 4 ? readI32(ownerAttr, 0) : 0,
                    shipMetaIds,
                    stations,
                });
            }
        }
    }
    return routes;
}
