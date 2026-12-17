import { readF32, readI32, readI64 } from "./binaryReader";
import type { FileDB } from "./fileDb";
import type { ShipCargoSlot, TradeShipInfo } from "./saveTypes";

export function parseShips(db: FileDB, region: string): TradeShipInfo[] {
    const ships: TradeShipInfo[] = [];
    for (const managers of db.path("GameSessionManager", "AreaManagers")) {
        for (const areaManager of managers.children ?? []) {
            if (!areaManager.children) continue;
            for (const areaObjectManager of db.tags(areaManager, "AreaObjectManager")) {
                for (const gameObject of db.tags(areaObjectManager, "GameObject")) {
                    for (const objects of db.tags(gameObject, "objects")) {
                        for (const object of objects.children ?? []) {
                            if (!object.children) continue;
                            const moduleOwners = db.tags(object, "ShipModuleOwner");
                            if (!moduleOwners.length) continue;
                            const metaPersistent = db.tags(object, "MetaPersistent")[0];
                            const metaAttr = metaPersistent ? db.attr(metaPersistent, "MetaID") : undefined;
                            if (!metaAttr || metaAttr.length < 8) continue;

                            const typeAttr = db.attr(object, "guid");
                            const ownerAttr = db.attr(object, "OwnerProfile");
                            const positionAttr = db.attr(object, "Position");
                            let routeStatus: number | null = null;
                            let targetBuildingId = 0;
                            for (const ptrv of db.tags(object, "PropertyTradeRouteVehicle")) {
                                const statusTag = db.tags(ptrv, "RouteStatus")[0];
                                const statusAttr = statusTag ? db.attr(statusTag, "RouteStatus") : undefined;
                                if (statusAttr && statusAttr.length >= 4) routeStatus = readI32(statusAttr, 0);
                                const targetAttr = db.attr(ptrv, "TargetBuildingID");
                                if (targetAttr && targetAttr.length >= 8) targetBuildingId = readI64(targetAttr, 0);
                            }

                            const cargoSlots: ShipCargoSlot[] = [];
                            for (const itemContainer of db.tags(object, "ItemContainer")) {
                                for (const slotContainer of db.tags(itemContainer, "SlotContainer")) {
                                    for (const slotList of db.tags(slotContainer, "SlotList")) {
                                        for (const entry of slotList.children ?? []) {
                                            if (!entry.children) continue;
                                            const stack = db.tags(entry, "Stack")[0];
                                            if (!stack) {
                                                cargoSlots.push({ kind: 3, productGuid: null, count: 0 });
                                                continue;
                                            }
                                            const indexAttr = db.attr(stack, "index");
                                            const kind = indexAttr && indexAttr.length >= 8 ? readI64(indexAttr, 0) : 3;
                                            let productGuid: number | null = null;
                                            let count = 0;
                                            if (kind === 1) {
                                                const value = db.tags(stack, "value")[0];
                                                const productAttr = value ? db.attr(value, "ProductGUID") : undefined;
                                                const countAttr = value ? db.attr(value, "ProductCount") : undefined;
                                                if (productAttr && productAttr.length >= 4) productGuid = readI32(productAttr, 0);
                                                if (countAttr && countAttr.length >= 4) count = readI32(countAttr, 0);
                                            }
                                            cargoSlots.push({ kind, productGuid, count });
                                        }
                                    }
                                }
                            }

                            const moduleGuids: number[] = [];
                            for (const moduleOwner of moduleOwners) {
                                for (const installed of db.tags(moduleOwner, "InstalledShipModules")) {
                                    for (const module of installed.children ?? []) {
                                        if (!module.children) continue;
                                        const guidAttr = db.attr(module, "ShipModuleGuid");
                                        if (guidAttr && guidAttr.length >= 4) moduleGuids.push(readI32(guidAttr, 0));
                                    }
                                }
                            }

                            ships.push({
                                metaId: readI64(metaAttr, 0),
                                typeGuid: typeAttr && typeAttr.length >= 4 ? readI32(typeAttr, 0) : 0,
                                region,
                                isPlayer: !ownerAttr || ownerAttr.length < 4,
                                ownerProfile: ownerAttr && ownerAttr.length >= 4 ? readI32(ownerAttr, 0) : null,
                                x: positionAttr && positionAttr.length >= 12 ? readF32(positionAttr, 0) : null,
                                y: positionAttr && positionAttr.length >= 12 ? readF32(positionAttr, 8) : null,
                                routeStatus,
                                targetBuildingId,
                                cargoSlots,
                                moduleGuids,
                            });
                        }
                    }
                }
            }
        }
    }
    return ships;
}
