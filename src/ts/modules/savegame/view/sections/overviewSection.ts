import { getLanguage, t } from "../../../i18n";
import { classLabel, escapeHtml, formatNumber, regionLabel } from "../format";
import { productivityPanelMarkup } from "../productivityPanel";
import { readProductivitySettings } from "../settings";
import type { SaveAnalysisResult } from "../../saveAnalysis";
import type { AnalysisViewState } from "../viewState";

export function renderOverviewSection(result: SaveAnalysisResult, state: AnalysisViewState): string {
    const populationRows = result.populations.map((row) => `
        <tr>
            <td>${escapeHtml(regionLabel(row.region))}</td>
            <td>${escapeHtml(classLabel(row))}</td>
            <td class="num">${formatNumber(row.residences)}</td>
            <td class="num">${formatNumber(Math.round(row.population))}</td>
        </tr>
    `).join("");

    const totalRequiredBuildings = result.requirements.reduce((sum, row) => sum + row.buildings, 0);

    const unsupportedNames = Array.from(new Set(
        result.unsupportedNeeds.map((row) => (getLanguage() === "zh" ? row.nameZh : row.nameEn)),
    ));
    const unsupportedHtml = unsupportedNames.length
        ? `<p class="save-analysis-note">${escapeHtml(t("Not counted (no production data): {list}", { list: unsupportedNames.join(", ") }))}</p>`
        : "";
    const productivitySettings = readProductivitySettings();
    const aqueductSubBoosts = [
        productivitySettings.fieldIrrigation,
        productivitySettings.aquaArborica,
        productivitySettings.hushing,
    ].filter(Boolean).length;
    const aqueductSummary = productivitySettings.aqueductEnabled
        ? t("Aqueduct on ({count})", { count: aqueductSubBoosts })
        : t("Aqueduct off");
    const productivityDetailsHtml = `
        <details class="collapsible-panel productivity-details" ${state.productivityOpen ? "open" : ""}>
            <summary>${escapeHtml(t("Productivity boosts — {aqueduct}, {items} items", {
                aqueduct: aqueductSummary,
                items: productivitySettings.activeItemGuids.length,
            }))}</summary>
            ${productivityPanelMarkup()}
        </details>
    `;

    return `
            <div class="save-analysis-summary">
                <div class="save-analysis-card">
                    <span>${escapeHtml(t("Total population"))}</span>
                    <strong>${formatNumber(Math.round(result.totalPopulation))}</strong>
                </div>
                <div class="save-analysis-card">
                    <span>${escapeHtml(t("Residences"))}</span>
                    <strong>${formatNumber(result.totalResidences)}</strong>
                </div>
                <div class="save-analysis-card">
                    <span>${escapeHtml(t("Classes"))}</span>
                    <strong>${formatNumber(result.populations.length)}</strong>
                </div>
                <div class="save-analysis-card">
                    <span>${escapeHtml(t("Buildings to build"))}</span>
                    <strong>${formatNumber(totalRequiredBuildings)}</strong>
                </div>
            </div>

            <h3>${escapeHtml(t("Population by class"))}</h3>
            <div class="save-analysis-table-wrap">
                <table class="save-analysis-table">
                    <thead>
                        <tr>
                            <th>${escapeHtml(t("Region"))}</th>
                            <th>${escapeHtml(t("Class"))}</th>
                            <th class="num">${escapeHtml(t("Residences"))}</th>
                            <th class="num">${escapeHtml(t("Population"))}</th>
                        </tr>
                    </thead>
                    <tbody>${populationRows}</tbody>
                </table>
            </div>

            ${productivityDetailsHtml}
            ${unsupportedHtml}
    `;
}
