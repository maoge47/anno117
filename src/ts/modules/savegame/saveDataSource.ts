import type { RecipeListItem } from "../../types/RecipeList";
import type { BuildingNameEntry, SaveClassNeed } from "./analysisTypes";

export interface SaveClassInfo {
    region: string;
    nameEn: string;
    nameZh: string;
    residenceNameEn: string;
    residenceNameZh: string;
    needs: SaveClassNeed[];
}

export interface SaveClassesData {
    residences: Record<string, SaveClassInfo>;
}

let classesPromise: Promise<SaveClassesData> | null = null;
let buildingNamesPromise: Promise<Record<string, BuildingNameEntry>> | null = null;
let islandNamesPromise: Promise<Record<string, BuildingNameEntry>> | null = null;

export async function loadClasses(): Promise<SaveClassesData> {
    if (!classesPromise) {
        classesPromise = fetch("./assets/data/saveClasses.json")
            .then((response) => {
                if (!response.ok) throw new Error(`Failed to load save class data (${response.status})`);
                return response.json() as Promise<SaveClassesData>;
            })
            .catch((error) => {
                classesPromise = null;
                throw error;
            });
    }
    return classesPromise;
}

export async function loadBuildingNames(): Promise<Record<string, BuildingNameEntry>> {
    if (!buildingNamesPromise) {
        buildingNamesPromise = fetch("./assets/data/buildingNames.json")
            .then((response) => {
                if (!response.ok) throw new Error(`Failed to load building names (${response.status})`);
                return response.json() as Promise<Record<string, BuildingNameEntry>>;
            })
            .catch((error) => {
                buildingNamesPromise = null;
                throw error;
            });
    }
    return buildingNamesPromise;
}

export async function loadIslandNames(): Promise<Record<string, BuildingNameEntry>> {
    if (!islandNamesPromise) {
        islandNamesPromise = fetch("./assets/data/islandNames.json")
            .then((response) => {
                if (!response.ok) throw new Error(`Failed to load island names (${response.status})`);
                return response.json() as Promise<Record<string, BuildingNameEntry>>;
            })
            .catch((error) => {
                islandNamesPromise = null;
                throw error;
            });
    }
    return islandNamesPromise;
}

function capitalizeRegion(region: string): string {
    if (!region) return region;
    return region.charAt(0).toUpperCase() + region.slice(1).toLowerCase();
}

function availableRegions(goodId: string, goodsById: Map<string, RecipeListItem>): string[] {
    const good = goodsById.get(goodId);
    if (!good?.files) return [];
    return Object.keys(good.files).map(capitalizeRegion);
}

export function chooseProductionRegion(
    goodId: string,
    homeRegion: string,
    goodsById: Map<string, RecipeListItem>,
): string | null {
    const regions = availableRegions(goodId, goodsById);
    if (!regions.length) return null;
    const home = regions.find((region) => region.toLowerCase() === homeRegion.toLowerCase());
    return home ?? regions[0]!;
}
