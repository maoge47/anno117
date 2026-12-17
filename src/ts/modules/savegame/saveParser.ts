import { inflate } from "pako";

const utf8 = new TextDecoder("utf-8");
const utf16 = new TextDecoder("utf-16le");
const MAGIC = new Uint8Array([8, 0, 0, 0, 253, 255, 255, 255]);
export const PLAYER_PROFILE = 41;
const BLUEPRINT_ICON_GUID = 501194;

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

interface DbNode {
    id: number;
    /** present on tags */
    children?: DbNode[];
    /** present on attributes */
    value?: Uint8Array;
}

function readU16(data: Uint8Array, offset = 0): number {
    return data[offset]! | (data[offset + 1]! << 8);
}

function readU32(data: Uint8Array, offset = 0): number {
    return (
        data[offset]! |
        (data[offset + 1]! << 8) |
        (data[offset + 2]! << 16) |
        (data[offset + 3]! << 24)
    ) >>> 0;
}

function readI32(data: Uint8Array, offset = 0): number {
    return (
        data[offset]! |
        (data[offset + 1]! << 8) |
        (data[offset + 2]! << 16) |
        (data[offset + 3]! << 24)
    );
}

function readF32(data: Uint8Array, offset = 0): number {
    return new DataView(data.buffer, data.byteOffset, data.byteLength).getFloat32(offset, true);
}

function readU64(data: Uint8Array, offset: number): number {
    return Number(new DataView(data.buffer, data.byteOffset, data.byteLength).getBigUint64(offset, true));
}

function readI64(data: Uint8Array, offset = 0): number {
    return Number(new DataView(data.buffer, data.byteOffset, data.byteLength).getBigInt64(offset, true));
}

function readI64String(data: Uint8Array, offset = 0): string {
    return new DataView(data.buffer, data.byteOffset, data.byteLength).getBigInt64(offset, true).toString();
}

const SESSION_REGIONS: Record<number, string> = {
    3245: "Roman",
    6627: "Celtic",
    149679: "Egyptian",
};

function isZlib(data: Uint8Array): boolean {
    return data.length >= 2 && data[0] === 0x78 && data[1] === 0xda;
}

class FileDB {
    private readonly names = new Map<number, string>();
    readonly root: DbNode;

    constructor(raw: Uint8Array) {
        const data = isZlib(raw) ? inflate(raw) : raw;
        if (data.length < 20) {
            throw new Error("Unknown FileDB format");
        }
        const magicStart = data.length - 8;
        for (let i = 0; i < MAGIC.length; i++) {
            if (data[magicStart + i] !== MAGIC[i]) {
                throw new Error("Unknown FileDB format");
            }
        }

        const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
        const toff = view.getUint32(data.length - 16, true);
        const aoff = view.getUint32(data.length - 12, true);

        this.names.set(1, "None");
        this.names.set(0x8000, "None");

        for (const off of [toff, aoff]) {
            const n = view.getUint32(off, true);
            let p = off + 4 + 2 * n;
            for (let i = 0; i < n; i++) {
                const id = view.getUint16(off + 4 + 2 * i, true);
                let end = p;
                while (end < data.length && data[end] !== 0) end++;
                this.names.set(id, utf8.decode(data.subarray(p, end)));
                p = end + 1;
            }
        }

        const root: DbNode = { id: 0, children: [] };
        const stack: DbNode[] = [root];
        let p = 0;
        while (p < toff) {
            const size = view.getUint32(p, true);
            const nodeId = view.getUint32(p + 4, true);
            p += 8;

            if (nodeId === 0) {
                stack.pop();
                if (!stack.length) break;
            } else if (nodeId < 0x8000) {
                const node: DbNode = { id: nodeId, children: [] };
                stack[stack.length - 1]!.children!.push(node);
                stack.push(node);
            } else {
                stack[stack.length - 1]!.children!.push({
                    id: nodeId,
                    value: data.subarray(p, p + size),
                });
                p += (size + 7) & ~7;
            }
        }
        this.root = root;
    }

    name(node: DbNode): string {
        return this.names.get(node.id) ?? "None";
    }

    /** Whether an object has the in-game "planned building ready for construction" infolayer icon. */
    hasBlueprintIcon(node: DbNode): boolean {
        for (const infolayer of this.tags(node, "Infolayer")) {
            for (const icons of this.tags(infolayer, "Icons")) {
                for (const entry of icons.children ?? []) {
                    if (!entry.children) continue;
                    for (const attribute of entry.children) {
                        if (!attribute.value || this.name(attribute) !== "GUID" || attribute.value.length < 4) continue;
                        if (readI32(attribute.value, 0) === BLUEPRINT_ICON_GUID) return true;
                    }
                }
            }
        }
        return false;
    }

    tags(node: DbNode, name: string): DbNode[] {
        return (node.children ?? []).filter((child) => child.children && this.name(child) === name);
    }

    attr(node: DbNode, name: string): Uint8Array | undefined {
        return (node.children ?? []).find((child) => child.value && this.name(child) === name)?.value;
    }

    path(...names: string[]): DbNode[] {
        let nodes: DbNode[] = [this.root];
        for (const name of names) {
            nodes = nodes.flatMap((node) => this.tags(node, name));
        }
        return nodes;
    }
}

function readRda(data: Uint8Array): Map<string, Uint8Array> {
    if (utf8.decode(data.subarray(0, 18)) !== "Resource File V2.2") {
        throw new Error("Not an Anno 117 save game");
    }
    const files = new Map<string, Uint8Array>();
    let off = readU64(data, 784);

    while (off < data.length) {
        const flags = readU32(data, off);
        const n = readU32(data, off + 4);
        const dsize = readU64(data, off + 8);
        const next = readU64(data, off + 24);
        if (flags) {
            throw new Error(`Unexpected save game format (block flags ${flags})`);
        }

        for (let i = 0; i < n; i++) {
            const entry = off - dsize + i * 560;
            const name = utf16.decode(data.subarray(entry, entry + 520)).split("\0")[0] ?? "";
            const fileOffset = readU64(data, entry + 520);
            const size = readU64(data, entry + 528);
            files.set(name, data.subarray(fileOffset, fileOffset + size));
        }

        if (next <= off || next >= data.length) break;
        off = next;
    }

    return files;
}

function decodeCleanText(data: Uint8Array): string {
    return utf16.decode(data).split("\0")[0]?.replace(/\u200b/g, "").trim() ?? "";
}

function parseTradeRoutes(db: FileDB): TradeRouteInfo[] {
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

function parseShips(db: FileDB, region: string): TradeShipInfo[] {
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

export function parseSaveGame(bytes: Uint8Array): ParsedSave {
    const files = readRda(bytes);
    const rawData = files.get("data.a7s");
    if (!rawData) {
        throw new Error("Save game has no data.a7s");
    }
    const dataDb = new FileDB(rawData);

    const sessions: Array<{ guid: number; db: FileDB }> = [];
    const gameSessions = dataDb.path("MetaGameManager", "GameSessions")[0];
    if (gameSessions?.children) {
        let guid = 0;
        for (const child of gameSessions.children) {
            if (child.value) {
                guid = readU32(child.value, 0);
                continue;
            }
            for (const sessionData of dataDb.tags(child, "SessionData")) {
                const blob = dataDb.attr(sessionData, "BinaryData");
                if (blob) sessions.push({ guid, db: new FileDB(blob) });
            }
        }
    }

    interface AreaGroup {
        element: number;
        areaIds: Set<number>;
        player: boolean;
        namePlain: string | null;
        nameGuid: string | null;
        ownerChangeTimeMs: number | null;
    }

    const populationByClass = new Map<string, { residences: number; population: number }>();
    const islands: IslandBuildings[] = [];
    const tradeRoutes = parseTradeRoutes(dataDb);
    const ships: TradeShipInfo[] = [];

    for (let sessionIndex = 0; sessionIndex < sessions.length; sessionIndex++) {
        const session = sessions[sessionIndex]!;
        const db = session.db;
        const region = SESSION_REGIONS[session.guid] ?? "Unknown";
        ships.push(...parseShips(db, region));

        // Map template elements carry each island's tile position and rotation.
        // TemplateElement index matches the AreaID-derived element used below.
        const templatePositions = new Map<number, { x: number; y: number; rotation: number; mapFile: string }>();
        const templateElements = db.path("GameSessionManager", "MapTemplate", "TemplateElement");
        templateElements.forEach((node, index) => {
            const element = db.tags(node, "Element")[0] ?? node;
            const position = db.attr(element, "Position");
            if (!position || position.length < 8) return;
            const rotationAttr = db.attr(element, "Rotation90");
            const mapPathAttr = db.attr(element, "MapFilePath");
            templatePositions.set(index, {
                x: readI32(position, 0),
                y: readI32(position, 4),
                rotation: rotationAttr && rotationAttr.length ? rotationAttr[0]! : 0,
                mapFile: mapPathAttr ? utf16.decode(mapPathAttr).split("\0")[0] ?? "" : "",
            });
        });

        const managers = new Map<string, DbNode>();
        for (const areaManagers of db.path("GameSessionManager", "AreaManagers")) {
            for (const child of areaManagers.children ?? []) {
                if (child.children) managers.set(db.name(child), child);
            }
        }

        const groups = new Map<number, AreaGroup>();
        for (const areaInfo of db.path("GameSessionManager", "AreaInfo")) {
            const entries = areaInfo.children ?? [];
            for (let i = 0; i + 1 < entries.length; i += 2) {
                const key = entries[i]!;
                const value = entries[i + 1]!;
                if (!key.value) continue;

                const areaId = readU16(key.value, 0);
                const element = ((((areaId >> 6) - 129) % 128) + 128) % 128;
                let group = groups.get(element);
                if (!group) {
                    group = { element, areaIds: new Set(), player: false, namePlain: null, nameGuid: null, ownerChangeTimeMs: null };
                    groups.set(element, group);
                }
                group.areaIds.add(areaId);

                const owner = db.attr(value, "OwnerProfile");
                if (owner && readI32(owner, 0) === PLAYER_PROFILE) {
                    group.player = true;
                }

                const cityNameAttr = db.attr(value, "CityName");
                if (cityNameAttr && !group.namePlain) {
                    const name = utf16.decode(cityNameAttr).split("\0")[0]?.trim();
                    if (name) group.namePlain = name;
                }
                const cityNameGuidAttr = db.attr(value, "CityNameGuid");
                if (cityNameGuidAttr && !group.nameGuid) {
                    group.nameGuid = readI64String(cityNameGuidAttr);
                }
                const ownerChangeAttr = db.attr(value, "LastOwnerChangeTime");
                if (ownerChangeAttr && ownerChangeAttr.length >= 8 && group.ownerChangeTimeMs === null) {
                    group.ownerChangeTimeMs = readU64(ownerChangeAttr, 0);
                }
            }
        }

        for (const group of groups.values()) {
            if (!group.player) continue;

            const buildingCounts = new Map<string, number>();
            const plannedCounts = new Map<string, number>();
            const actualCounts = new Map<string, number>();
            const islandResidences = new Map<string, number>();
            const islandPopulation = new Map<string, number>();
            let storageCapacity = 0;
            for (const areaId of group.areaIds) {
                const manager = managers.get(`AreaManager_${areaId}`);
                if (!manager) continue;

                for (const areaObjectManager of db.tags(manager, "AreaObjectManager")) {
                    for (const gameObject of db.tags(areaObjectManager, "GameObject")) {
                        for (const objects of db.tags(gameObject, "objects")) {
                            for (const object of objects.children ?? []) {
                                if (!object.children) continue;
                                const guidAttr = db.attr(object, "guid");
                                if (!guidAttr) continue;
                                const objectGuid = String(readI32(guidAttr, 0));

                                if (db.tags(object, "Building").length) {
                                    buildingCounts.set(objectGuid, (buildingCounts.get(objectGuid) ?? 0) + 1);
                                    const countered = db.hasBlueprintIcon(object) ? plannedCounts : actualCounts;
                                    countered.set(objectGuid, (countered.get(objectGuid) ?? 0) + 1);
                                }

                                const warehouse = db.tags(object, "Warehouse")[0];
                                if (warehouse && !db.hasBlueprintIcon(object)) {
                                    const capAttr = db.attr(warehouse, "StorageCapacityRegistered");
                                    if (capAttr && capAttr.length >= 4) {
                                        const capacity = readU32(capAttr, 0);
                                        if (capacity > 0) storageCapacity += capacity;
                                    }
                                }

                                const residence = db.tags(object, "Residence7")[0];
                                if (!residence) continue;
                                const countAttr = db.attr(residence, "ResidentCount");
                                if (!countAttr) continue;

                                const populationValue = readF32(countAttr, 0);
                                const entry = populationByClass.get(objectGuid) ?? { residences: 0, population: 0 };
                                entry.residences += 1;
                                entry.population += populationValue;
                                populationByClass.set(objectGuid, entry);
                                islandResidences.set(objectGuid, (islandResidences.get(objectGuid) ?? 0) + 1);
                                islandPopulation.set(objectGuid, (islandPopulation.get(objectGuid) ?? 0) + populationValue);
                            }
                        }
                    }
                }
            }

            const buildings: Record<string, number> = {};
            let totalBuildings = 0;
            for (const [guid, count] of buildingCounts.entries()) {
                buildings[guid] = count;
                totalBuildings += count;
            }

            const plannedBuildings: Record<string, number> = {};
            let totalPlannedBuildings = 0;
            for (const [guid, count] of plannedCounts.entries()) {
                plannedBuildings[guid] = count;
                totalPlannedBuildings += count;
            }

            const actualBuildings: Record<string, number> = {};
            let totalActualBuildings = 0;
            for (const [guid, count] of actualCounts.entries()) {
                actualBuildings[guid] = count;
                totalActualBuildings += count;
            }

            const residencesByClass: Record<string, number> = {};
            let residenceCount = 0;
            for (const [guid, count] of islandResidences.entries()) {
                residencesByClass[guid] = count;
                residenceCount += count;
            }

            const islandPopulationByClass: Record<string, number> = {};
            let populationCount = 0;
            for (const [guid, value] of islandPopulation.entries()) {
                islandPopulationByClass[guid] = value;
                populationCount += value;
            }

            islands.push({
                id: `${sessionIndex}:${group.element}`,
                region,
                namePlain: group.namePlain,
                nameGuid: group.nameGuid,
                areaIds: Array.from(group.areaIds),
                residencesByClass,
                populationByClass: islandPopulationByClass,
                residenceCount,
                populationCount,
                x: templatePositions.get(group.element)?.x ?? null,
                y: templatePositions.get(group.element)?.y ?? null,
                rotation: templatePositions.get(group.element)?.rotation ?? null,
                mapFile: templatePositions.get(group.element)?.mapFile ?? null,
                buildings,
                totalBuildings,
                plannedBuildings,
                totalPlannedBuildings,
                actualBuildings,
                totalActualBuildings,
                storageCapacity: storageCapacity > 0 ? storageCapacity : null,
                ownerChangeTimeMs: group.ownerChangeTimeMs,
            });
        }
    }

    const classPopulations: ClassPopulation[] = Array.from(populationByClass.entries()).map(
        ([classGuid, entry]) => ({ classGuid, ...entry }),
    );

    return {
        classPopulations,
        totalResidences: classPopulations.reduce((sum, entry) => sum + entry.residences, 0),
        totalPopulation: classPopulations.reduce((sum, entry) => sum + entry.population, 0),
        islands,
        tradeRoutes,
        ships,
    };
}
