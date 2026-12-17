import { t } from "../../../i18n";
import { buildingLabel, escapeHtml, formatDifference, formatNumber, localizedName, productLabel, regionLabel } from "../format";
import { REGION_ORDER } from "../viewState";
import type { SaveAnalysisResult } from "../../saveAnalysis";
import type { AnalysisViewState } from "../viewState";

export function renderBuildingsSection(result: SaveAnalysisResult, state: AnalysisViewState): string {
    const regions = Array.from(new Set(result.requirements.map((row) => row.region))).sort(
        (a, b) => (REGION_ORDER[a] ?? 99) - (REGION_ORDER[b] ?? 99),
    );

    const populationByRegion = new Map<string, number>();
    for (const row of result.populations) {
        populationByRegion.set(row.region, (populationByRegion.get(row.region) ?? 0) + row.population);
    }

    let defaultRegion = regions[0] ?? "";
    let bestPopulation = -1;
    for (const region of regions) {
        const population = populationByRegion.get(region) ?? 0;
        if (population > bestPopulation) {
            bestPopulation = population;
            defaultRegion = region;
        }
    }
    if (state.region && regions.includes(state.region)) {
        defaultRegion = state.region;
    }

    const regionTabs = regions.length > 1
        ? `<div class="region-filter" role="tablist">
            ${regions.map((region) => `
                <button type="button" class="region-filter-button ${region === defaultRegion ? "active" : ""}"
                    role="tab" aria-selected="${region === defaultRegion ? "true" : "false"}"
                    data-region-filter="${escapeHtml(region)}">${escapeHtml(regionLabel(region))}</button>
            `).join("")}
        </div>`
        : "";

    const requirementTools = `<div class="requirement-tools">
        <input id="requirement-search" type="search" class="requirement-search"
            placeholder="${escapeHtml(t("Search buildings or goods..."))}" aria-label="${escapeHtml(t("Search buildings or goods"))}"
            value="${escapeHtml(state.search)}" />
        <div class="requirement-filters" role="group" aria-label="${escapeHtml(t("Filter buildings"))}">
            ${([
                ["all", "All"],
                ["shortage", "Shortage"],
                ["surplus", "Surplus"],
                ["balanced", "Balanced"],
            ] as const).map(([value, label]) => `
                <button type="button" class="requirement-filter-button ${state.filter === value ? "active" : ""}"
                    data-requirement-filter="${value}" aria-pressed="${state.filter === value ? "true" : "false"}">
                    ${escapeHtml(t(label))}
                </button>
            `).join("")}
        </div>
    </div>`;

    const regionSummary = (region: string): string => {
        const rows = result.requirements.filter((row) => row.region === region);
        const total = rows.reduce((sum, row) => sum + row.buildings, 0);
        const actual = rows.reduce((sum, row) => sum + row.existing, 0);
        const planned = rows.reduce((sum, row) => sum + row.existingPlanned, 0);
        return t("Region total: {buildings} buildings across {types} types", {
            buildings: formatNumber(total),
            types: formatNumber(rows.length),
        }) + " · " + t("Actual: {actual}, planned: {planned}", {
            actual: formatNumber(actual),
            planned: formatNumber(planned),
        });
    };

    const requirementBlocks = regions.map((region) => {
        const rows = result.requirements.filter((row) => row.region === region);
        const rowHtml = rows.map((row) => {
            const difference = row.buildings - row.existing;
            const differenceClass = difference > 0
                ? "difference-shortage"
                : difference < 0 ? "difference-surplus" : "";
            return `
            <tr data-difference="${difference}" data-good="${escapeHtml(productLabel(row.name))}" data-planned="${row.existingPlanned}"
                data-search="${escapeHtml([buildingLabel(row), row.buildingNameEn, productLabel(row.name), row.name, row.buildingNameZh, row.buildingNameEn].join(" ").toLowerCase())}">
                <td>${escapeHtml(buildingLabel(row))}</td>
                <td>${escapeHtml(productLabel(row.name))}</td>
                <td class="num">${formatNumber(row.demandPerMinute, 2)}</td>
                <td class="num">${formatNumber(row.buildingsExact, 2)}</td>
                <td class="num"><strong>${formatNumber(row.buildings)}</strong></td>
                <td class="num existing-cell">
                    <strong>${formatNumber(row.existing)}</strong>
                    ${row.existingByIsland.length
                        ? `<div class="existing-by-island">${escapeHtml(row.existingByIsland
                            .map((entry) => `${localizedName(entry.nameEn, entry.nameZh)} ${formatNumber(entry.count)}`)
                            .join(" · "))}</div>`
                        : ""}
                </td>
                <td class="num planned-cell">
                    <strong>${formatNumber(row.existingPlanned)}</strong>
                    ${row.existingPlannedByIsland.length
                        ? `<div class="existing-by-island">${escapeHtml(row.existingPlannedByIsland
                            .map((entry) => `${localizedName(entry.nameEn, entry.nameZh)} ${formatNumber(entry.count)}`)
                            .join(" · "))}</div>`
                        : ""}
                </td>
                <td class="num ${differenceClass}">${formatDifference(difference)}</td>
            </tr>
        `;
        }).join("");
        return `
            <div class="save-analysis-region-block ${region === defaultRegion ? "" : "hidden"}" data-region="${escapeHtml(region)}">
                <p class="save-analysis-region-summary">
                    <strong>${escapeHtml(regionLabel(region))}</strong> ·
                    ${escapeHtml(regionSummary(region))}
                </p>
                <div class="save-analysis-table-wrap">
                    <table class="save-analysis-table">
                        <thead>
                            <tr>
                                <th>${escapeHtml(t("Building"))}</th>
                                <th class="sortable" data-sort="good" aria-sort="none" tabindex="0">
                                    ${escapeHtml(t("Good"))}
                                    <span class="sort-indicator">↕</span>
                                </th>
                                <th class="num">${escapeHtml(t("Demand / min"))}</th>
                                <th class="num">${escapeHtml(t("Exact"))}</th>
                                <th class="num">${escapeHtml(t("To build"))}</th>
                                <th class="num">${escapeHtml(t("Existing buildings"))}</th>
                                <th class="num sortable" data-sort="planned" aria-sort="none" tabindex="0">
                                    ${escapeHtml(t("Existing blueprints"))}
                                    <span class="sort-indicator">↕</span>
                                </th>
                                <th class="num sortable" data-sort="difference" aria-sort="none" tabindex="0">
                                    ${escapeHtml(t("Building difference"))}
                                    <span class="sort-indicator">↕</span>
                                </th>
                            </tr>
                        </thead>
                        <tbody>${rowHtml}</tbody>
                    </table>
                </div>
                <p class="save-analysis-empty requirement-empty hidden">${escapeHtml(t("No matching buildings."))}</p>
            </div>
        `;
    }).join("");

    const requirementContent = regions.length
        ? requirementBlocks
        : `<p class="save-analysis-note">${escapeHtml(t("No production buildings found."))}</p>`;
    return `
            ${regionTabs}
            ${regions.length ? requirementTools : ""}
            <div class="requirement-scroll">
                ${requirementContent}
            </div>
    `;
}
