import { computeAnalysis, prepareAnalysis, prepareSaveAnalysis } from "./saveAnalysis";
import type { SaveAnalysisResult, ProductivitySettings, PreparedSave, PreparedAnalysis } from "./saveAnalysis";
import { t } from "../i18n";
import { SettingsManager } from "../SettingsManager";
import { readLogisticsSettings } from "./view/settings";
import { bindProductivityPanel, loadItemProductivityMap } from "./view/productivityPanel";
import type { ProductivityPanelBinding } from "./view/productivityPanel";
import { renderResults } from "./view/renderResults";
import { ANALYSIS_VIEW_STORAGE_KEY, isAnalysisView, readStoredAnalysisView } from "./view/viewState";
import type { AnalysisView, AnalysisViewState } from "./view/viewState";

export function initSaveAnalysis(): void {
    const analysisTab = document.getElementById("tab-save-analysis");
    const calculatorTab = document.getElementById("tab-calculator");
    const analysisPage = document.getElementById("save-analysis-page");
    const calculatorPage = document.getElementById("calculator-page");
    const fileInputElement = document.getElementById("save-analysis-file") as HTMLInputElement | null;
    const statusElement = document.getElementById("save-analysis-status");
    const resultsElement = document.getElementById("save-analysis-results");
    if (!analysisTab || !calculatorTab || !analysisPage || !calculatorPage || !fileInputElement || !statusElement || !resultsElement) return;
    const fileInput = fileInputElement;
    const status = statusElement;
    const results = resultsElement;
    const publishButton = document.getElementById("save-analysis-publish") as HTMLButtonElement | null;
    const publishStatus = document.getElementById("save-analysis-publish-status");
    let lastResult: SaveAnalysisResult | null = null;
    let productivityBinding: ProductivityPanelBinding | null = null;
    const currentFile = { value: null as Uint8Array | null };
    let preparedSave: PreparedSave | null = null;
    let preparedAnalysis: PreparedAnalysis | null = null;
    let itemProductivityMap = new Map<string, { productivity: number; targets: Set<string> }>();
    let analysisRunId = 0;
    const viewState: AnalysisViewState = {
        region: null,
        sort: null,
        search: "",
        filter: "all",
        islandId: null,
        routeId: null,
        activeView: readStoredAnalysisView(),
        logisticsOpen: false,
        productivityOpen: false,
    };

    const applyActiveView = (view: AnalysisView): void => {
        viewState.activeView = view;
        try {
            localStorage.setItem(ANALYSIS_VIEW_STORAGE_KEY, view);
        } catch {
            // ignore storage errors
        }
        document.querySelectorAll<HTMLElement>("[data-analysis-view]").forEach((button) => {
            const active = button.dataset.analysisView === view;
            button.classList.toggle("active", active);
            button.setAttribute("aria-selected", String(active));
        });
        results.querySelectorAll<HTMLElement>("[data-analysis-view-panel]").forEach((panel) => {
            panel.classList.toggle("hidden", panel.dataset.analysisViewPanel !== view);
        });
    };

    document.querySelectorAll<HTMLElement>("[data-analysis-view]").forEach((button) => {
        button.addEventListener("click", () => {
            const view = button.dataset.analysisView;
            if (isAnalysisView(view)) {
                applyActiveView(view);
            }
        });
    });
    applyActiveView(viewState.activeView);

    let recalcTimer: ReturnType<typeof setTimeout> | null = null;
    const scheduleRecalc = () => {
        if (recalcTimer !== null) clearTimeout(recalcTimer);
        recalcTimer = setTimeout(() => {
            recalcTimer = null;
            void runAnalysis();
        }, 120);
    };

    const updateView = (result: SaveAnalysisResult) => {
        lastResult = result;
        renderResults(result, results, bindProductivity, viewState);
    };

    const runAnalysis = async () => {
        const runId = ++analysisRunId;
        if (!currentFile.value) return;
        status.classList.remove("error");
        const firstLoad = !preparedSave || !preparedAnalysis;
        if (firstLoad) {
            viewState.region = null;
            viewState.sort = null;
            viewState.search = "";
            viewState.filter = "all";
            viewState.islandId = null;
            viewState.routeId = null;
            status.textContent = t("Analyzing save game...");
            results.innerHTML = "";
            fileInput.disabled = true;
        }
        try {
            if (firstLoad) {
                preparedSave = await prepareSaveAnalysis(currentFile.value);
                if (runId !== analysisRunId) return;
                preparedAnalysis = await prepareAnalysis(preparedSave);
                if (runId !== analysisRunId) return;
                itemProductivityMap = await loadItemProductivityMap();
                if (runId !== analysisRunId) return;
            }
            const settings: ProductivitySettings = productivityBinding
                ? productivityBinding.read()
                : {
                    aqueductEnabled: false,
                    fieldIrrigation: false,
                    aquaArborica: false,
                    hushing: false,
                    activeItemGuids: [],
                };
            const result = preparedSave && preparedAnalysis
                ? computeAnalysis(preparedSave, preparedAnalysis, settings, itemProductivityMap, readLogisticsSettings())
                : null;
            if (!result || runId !== analysisRunId) return;
            status.textContent = t("Save game analyzed.");
            updateView(result);
        } catch (error) {
            console.error("[SaveAnalysis] Failed to read save game", error);
            const message = error instanceof Error ? error.message : String(error);
            status.classList.add("error");
            status.textContent = t("Could not read save game: {error}", { error: message });
        } finally {
            if (runId === analysisRunId) {
                fileInput.disabled = false;
            }
        }
    };

    SettingsManager.getInstance().onChange(() => {
        scheduleRecalc();
    });

    function bindProductivity(): void {
        const panel = results.querySelector<HTMLElement>(".productivity-panel");
        if (!panel) return;
        productivityBinding = bindProductivityPanel(panel, scheduleRecalc);
    }

    publishButton?.addEventListener("click", async () => {
        if (!lastResult) return;
        if (publishStatus) publishStatus.textContent = t("Publishing...");
        try {
            const response = await fetch("/api/analysis", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ ...lastResult, sharedAt: Date.now() }),
            });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            if (publishStatus) publishStatus.textContent = t("Published. Open this page on your phone.");
        } catch (error) {
            console.error("[SaveAnalysis] Failed to publish analysis", error);
            if (publishStatus) publishStatus.textContent = t("Publish failed.");
        }
    });

    const showPage = (page: "analysis" | "calculator") => {
        const analysis = page === "analysis";
        analysisPage.classList.toggle("hidden", !analysis);
        calculatorPage.classList.toggle("hidden", analysis);
        analysisTab.classList.toggle("active", analysis);
        calculatorTab.classList.toggle("active", !analysis);
        analysisTab.setAttribute("aria-selected", String(analysis));
        calculatorTab.setAttribute("aria-selected", String(!analysis));
    };

    analysisTab.addEventListener("click", () => showPage("analysis"));
    calculatorTab.addEventListener("click", () => showPage("calculator"));

    // A shared URL that points at a good opens the calculator directly.
    if (new URLSearchParams(window.location.search).has("good")) {
        showPage("calculator");
    }

    fileInput.addEventListener("change", async () => {
        const file = fileInput.files?.[0];
        if (!file) return;

        currentFile.value = new Uint8Array(await file.arrayBuffer());
        preparedSave = null;
        preparedAnalysis = null;
        itemProductivityMap = new Map();
        await runAnalysis();
    });

    // On a phone (or another LAN device) no save file is available; show the
    // result published from the computer, if one exists.
    void (async () => {
        if (currentFile.value) return;
        try {
            const response = await fetch("/api/analysis");
            if (!response.ok) return;
            const shared = await response.json() as Partial<SaveAnalysisResult>;
            if (!Array.isArray(shared.requirements) || !Array.isArray(shared.populations)) return;
            if (status) status.textContent = t("Showing the shared analysis.");
            updateView(shared as SaveAnalysisResult);
        } catch {
            // No shared result yet; keep the page in its empty state.
        }
    })();
}
