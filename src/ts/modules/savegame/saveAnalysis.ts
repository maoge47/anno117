import { computeIslandBalances } from "./islandBalance";
import { computeRequirements } from "./requirements";
import { computeRouteAudit } from "./routeAudit";
import { computeSupplyRouteLinkage } from "./linkage";
import { loadItemProductivity } from "./productivity";
import { prepareAnalysis, prepareSaveAnalysis } from "./prepareSave";
import { DEFAULT_LOGISTICS_SETTINGS, DEFAULT_PRODUCTIVITY_SETTINGS } from "./analysisTypes";
import type {
    LogisticsSettings,
    PreparedAnalysis,
    PreparedSave,
    ProductivitySettings,
    SaveAnalysisResult,
} from "./analysisTypes";

export { prepareAnalysis, prepareSaveAnalysis } from "./prepareSave";
export {
    DEFAULT_LOGISTICS_SETTINGS,
    DEFAULT_PRODUCTIVITY_SETTINGS,
    SHIP_SLOT_CAPACITY,
    SHIPPING_SURPLUS_MARGIN,
} from "./analysisTypes";
export type {
    IslandBalanceRow,
    IslandCount,
    IslandGoodRow,
    IslandLogisticsAdvice,
    IslandTransferSuggestion,
    LogisticsSettings,
    PopulationRow,
    PreparedAnalysis,
    PreparedRequirement,
    PreparedSave,
    ProductivitySettings,
    RequirementRow,
    SaveAnalysisResult,
    SaveClassNeed,
    UnsupportedNeedRow,
} from "./analysisTypes";

export function computeAnalysis(
    prepared: PreparedSave,
    analysis: PreparedAnalysis,
    productivitySettings: ProductivitySettings = DEFAULT_PRODUCTIVITY_SETTINGS,
    itemProductivityMap: Map<string, { productivity: number; targets: Set<string> }> = new Map(),
    logisticsSettings: LogisticsSettings = DEFAULT_LOGISTICS_SETTINGS,
): SaveAnalysisResult {
    const requirements = computeRequirements(prepared, analysis, productivitySettings, itemProductivityMap);
    const islandRows = computeIslandBalances(prepared, analysis, productivitySettings, itemProductivityMap, logisticsSettings);

    const routeAudit = computeRouteAudit({
        islands: prepared.islands,
        routes: prepared.tradeRoutes,
        ships: prepared.ships,
        names: prepared.buildingNames,
    });

    const supplyRouteLinkage = computeSupplyRouteLinkage({
        islands: islandRows,
        routeIslands: prepared.islands,
        routes: prepared.tradeRoutes,
        idleShips: routeAudit.idleShips,
        names: prepared.buildingNames,
        logisticsSettings,
    });

    return {
        populations: analysis.populations,
        totalPopulation: analysis.totalPopulation,
        totalResidences: analysis.totalResidences,
        requirements,
        islands: islandRows,
        routeAudit,
        supplyRouteLinkage,
        unsupportedNeeds: analysis.unsupportedNeeds,
    };
}

export async function analyzeSaveGame(bytes: Uint8Array, productivitySettings: ProductivitySettings = DEFAULT_PRODUCTIVITY_SETTINGS): Promise<SaveAnalysisResult> {
    const prepared = await prepareSaveAnalysis(bytes);
    const analysis = await prepareAnalysis(prepared);
    const itemProductivityMap = productivitySettings.activeItemGuids.length
        ? await loadItemProductivity()
        : new Map<string, { productivity: number; targets: Set<string> }>();
    return computeAnalysis(prepared, analysis, productivitySettings, itemProductivityMap);
}
