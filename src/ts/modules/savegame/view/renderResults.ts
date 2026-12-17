import { bindResults } from "./bindResults";
import { renderAlertsSection } from "./sections/alertsSection";
import { renderBuildingsSection } from "./sections/buildingsSection";
import { renderIslandSection } from "./sections/islandsSection";
import { renderLinkageSection } from "./sections/linkageSection";
import { renderOverviewSection } from "./sections/overviewSection";
import { renderRoutesSection } from "./sections/routesSection";
import type { SaveAnalysisResult } from "../saveAnalysis";
import type { AnalysisView, AnalysisViewState } from "./viewState";

export function renderResults(
    result: SaveAnalysisResult,
    container: HTMLElement,
    bindProductivity: () => void,
    state: AnalysisViewState,
): void {
    // Render DOM first, then bind handlers so controls refer to the new panel.
    const hiddenClass = (view: AnalysisView): string => state.activeView === view ? "" : "hidden";

    container.innerHTML = `
        <div class="analysis-view ${hiddenClass("overview")}" data-analysis-view-panel="overview">
            ${renderOverviewSection(result, state)}
        </div>

        <div class="analysis-view ${hiddenClass("buildings")}" data-analysis-view-panel="buildings">
            ${renderBuildingsSection(result, state)}
        </div>

        <div class="analysis-view ${hiddenClass("islands")}" data-analysis-view-panel="islands">
            ${renderIslandSection(result, state)}
        </div>

        <div class="analysis-view ${hiddenClass("routes")}" data-analysis-view-panel="routes">
            ${renderRoutesSection(result, state)}
        </div>

        <div class="analysis-view ${hiddenClass("linkage")}" data-analysis-view-panel="linkage">
            ${renderLinkageSection(result, state)}
        </div>

        <div class="analysis-view ${hiddenClass("alerts")}" data-analysis-view-panel="alerts">
            ${renderAlertsSection(result, state)}
        </div>
    `;
    bindProductivity();
    bindResults(container, state);
}
