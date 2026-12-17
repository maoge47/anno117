import { FileDB } from "./fileDb";
import type { DbNode } from "./fileDb";
import { readF32, readI32, readI64String, readU16, readU32, readU64, utf16 } from "./binaryReader";
import { readRda } from "./rdaReader";
import { parseShips } from "./shipParser";
import { parseTradeRoutes } from "./tradeRouteParser";
import { PLAYER_PROFILE } from "./saveTypes";
import type { ClassPopulation, IslandBuildings, ParsedSave, TradeShipInfo } from "./saveTypes";

export { PLAYER_PROFILE };
export type {
    ClassPopulation,
    IslandBuildings,
    ParsedSave,
    ShipCargoSlot,
    TradeRouteGood,
    TradeRouteInfo,
    TradeRouteStation,
    TradeShipInfo,
} from "./saveTypes";

const SESSION_REGIONS: Record<number, string> = {
    3245: "Roman",
    6627: "Celtic",
    149679: "Egyptian",
};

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
