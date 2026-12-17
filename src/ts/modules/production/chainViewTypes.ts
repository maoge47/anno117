import type { RecipeListItem } from "../../types/RecipeList";
import type { Goods } from "../../types/Goods";

export interface GoodsListViewConfig {
    container: HTMLElement;
    onSelect?: (good: RecipeListItem) => void;
}

export interface ProductionChainViewConfig {
    container: HTMLElement;
    calculator: {
        cloneRecipe(recipe: Goods): Goods;
        collectBaseInputs(recipe: Goods): Map<string, Goods>;
        findRecommendedRate(recipe: Goods): number;
        getAdjustedTime(node: Goods): number;
        collectAllBuildings(recipe: Goods, rate: number, accum: Record<string, number>): Record<string, number>;
        calculateFuelBuildings(recipe: Goods, allBuildings: Record<string, number>): Array<{ id: string; count: number }>;
        calculateTotals(allBuildings: Record<string, number>): { buildingCost: Record<string, number>; maintenance: Record<string, number> };
    };
    graphRenderer: {
        attach(container: HTMLElement, selectedGoodId?: string): Promise<void>;
        render(productionData: Goods, allBuildings: Record<string, number>): void;
    };
}

export interface FuelInfo {
    id: string;
    burning_time?: number;
}

export interface BaseBuildingInfo {
    id: string;
}
