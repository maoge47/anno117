
export const REGION_ORDER: Record<string, number> = { Roman: 0, Celtic: 1, Egyptian: 2 };

export type SortKey = "difference" | "good" | "planned";

export interface SortState {
    key: SortKey;
    direction: "asc" | "desc";
}

export type AnalysisView = "overview" | "buildings" | "islands" | "routes" | "linkage" | "alerts";

export const ANALYSIS_VIEW_STORAGE_KEY = "anno117_analysis_view";

export function isAnalysisView(value: string | null | undefined): value is AnalysisView {
    return value === "overview"
        || value === "buildings"
        || value === "islands"
        || value === "routes"
        || value === "linkage"
        || value === "alerts";
}

export function readStoredAnalysisView(): AnalysisView {
    try {
        const stored = localStorage.getItem(ANALYSIS_VIEW_STORAGE_KEY);
        if (isAnalysisView(stored)) return stored;
    } catch {
        // ignore storage errors
    }
    return "overview";
}

export interface AnalysisViewState {
    region: string | null;
    sort: SortState | null;
    search: string;
    filter: "all" | "shortage" | "surplus" | "balanced";
    islandId: string | null;
    routeId: string | null;
    activeView: AnalysisView;
    logisticsOpen: boolean;
    productivityOpen: boolean;
}
