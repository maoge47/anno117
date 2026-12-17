import { t } from "../../../i18n";
import { countLabel, escapeHtml, formatNumber, localizedName, productLabel, regionLabel } from "../format";
import { alertStatusClass, alertStatusLabel } from "../status";
import type { SaveAnalysisResult } from "../../saveAnalysis";
import type { AnalysisViewState } from "../viewState";

export function renderAlertsSection(result: SaveAnalysisResult, state: AnalysisViewState): string {
    const linkage = result.supplyRouteLinkage;
    if (!linkage) {
        return `<p class="save-analysis-note">${escapeHtml(t("No arrival alert data in this analysis."))}</p>`;
    }
    const alerts = linkage.alerts ?? [];
    const summaryHtml = `
        <div class="save-analysis-summary route-summary alerts-summary">
            <div class="save-analysis-card">
                <span>${escapeHtml(t("Alert entries"))}</span>
                <strong>${formatNumber(alerts.length)}</strong>
            </div>
            <div class="save-analysis-card">
                <span>${escapeHtml(t("Shortage risk"))}</span>
                <strong>${formatNumber(linkage.shortageAlertCount ?? 0)}</strong>
            </div>
            <div class="save-analysis-card">
                <span>${escapeHtml(t("Overflow risk"))}</span>
                <strong>${formatNumber(linkage.overflowAlertCount ?? 0)}</strong>
            </div>
            <div class="save-analysis-card">
                <span>${escapeHtml(t("Normal"))}</span>
                <strong>${formatNumber(linkage.normalAlertCount ?? 0)}</strong>
            </div>
        </div>`;

    const stockNote = linkage.inventoryParsed
        ? ""
        : `<p class="alerts-stock-note">${escapeHtml(t("Current stock per good is not read from the save yet: alerts compare the arrival per trip with one cycle of consumption (round trip + 1 min), not a stock countdown."))}</p>`;

    if (!alerts.length) {
        return `${summaryHtml}${stockNote}<p class="save-analysis-note">${escapeHtml(t("No routed goods with a known consumption rate."))}</p>`;
    }

    const filtersHtml = ([
        ["all", "All"],
        ["shortage", "Shortage risk"],
        ["overflow", "Overflow risk"],
        ["normal", "Normal"],
    ] as const).map(([value, label]) => `
        <button type="button" class="requirement-filter-button ${value === "all" ? "active" : ""}"
            data-alert-filter="${value}" aria-pressed="${value === "all" ? "true" : "false"}">
            ${escapeHtml(t(label))}
        </button>
    `).join("");

    const rowHtml = alerts.map((alert) => {
        const routeNames = alert.routeNames ?? [];
        const routeIds = alert.routeIds ?? [];
        const capacityHtml = alert.warehouseCapacity !== null
            ? `${formatNumber(alert.warehouseCapacity)}${alert.capacityRatio !== null ? `<div class="existing-by-island">${escapeHtml(t("Arrival {percent}% of storage", { percent: formatNumber(alert.capacityRatio * 100, 0) }))}</div>` : ""}`
            : escapeHtml(t("Unknown"));
        const adviceLines: string[] = [];
        if (alert.status === "shortage") {
            adviceLines.push(t("Short {amount}/trip vs cycle use: add {slots} slot(s).", {
                amount: formatNumber(alert.shortagePerTrip, 2),
                slots: formatNumber(Math.max(1, alert.slotDelta)),
            }));
        } else if (alert.status === "overflow") {
            adviceLines.push(t("Excess {amount}/trip over cycle use.", {
                amount: formatNumber(alert.excessPerTrip, 2),
            }));
            if (alert.slotDelta < 0) {
                adviceLines.push(t("Reduce {slots} slot(s) or extend the interval.", {
                    slots: formatNumber(-alert.slotDelta),
                }));
            } else {
                adviceLines.push(t("Extend the interval or raise storage capacity."));
            }
        } else {
            adviceLines.push(t("Arrival matches cycle consumption."));
        }
        const searchText = [
            alert.islandNameEn,
            alert.islandNameZh,
            alert.goodName,
            alert.goodNameEn,
            alert.goodNameZh,
            ...routeNames,
        ].join(" ").toLowerCase();
        return `
        <tr data-alert-status="${alert.status}" data-search="${escapeHtml(searchText)}">
            <td>
                <strong>${escapeHtml(localizedName(alert.islandNameEn, alert.islandNameZh))}</strong>
                <div class="existing-by-island">${escapeHtml(regionLabel(alert.region))}</div>
            </td>
            <td>${escapeHtml(productLabel(alert.goodName))}</td>
            <td class="linkage-route-cell">${routeNames.map((name, index) => `<span class="linkage-leg-line">${escapeHtml(name || t("Route {id}", { id: formatNumber(routeIds[index] ?? 0) }))}</span>`).join("")}</td>
            <td class="num">
                ${formatNumber(alert.batchPerTrip)}
                <div class="existing-by-island">${escapeHtml(countLabel(alert.slots, "{count} slot", "{count} slots"))}</div>
            </td>
            <td class="num">
                ${formatNumber(alert.cycleMinutes, 1)}
                <div class="existing-by-island">${escapeHtml(t("round trip {minutes} min", { minutes: formatNumber(alert.roundTripMinutes, 1) }))}</div>
            </td>
            <td class="num">
                ${formatNumber(alert.cycleConsumption, 2)}
                <div class="existing-by-island">${escapeHtml(t("{rate}/min × cycle", { rate: formatNumber(alert.demandPerMinute, 2) }))}</div>
            </td>
            <td class="num">${capacityHtml}</td>
            <td class="island-status-cell"><span class="island-status-badge ${alertStatusClass(alert.status)}">${escapeHtml(alertStatusLabel(alert.status))}</span></td>
            <td class="linkage-advice">${adviceLines.map((line) => `<div>${escapeHtml(line)}</div>`).join("")}</td>
        </tr>`;
    }).join("");

    return `
        ${summaryHtml}
        ${stockNote}
        <div class="alerts-panel">
            <div class="requirement-tools alerts-tools">
                <input type="search" class="requirement-search alerts-search"
                    placeholder="${escapeHtml(t("Search islands, goods or routes..."))}"
                    aria-label="${escapeHtml(t("Search islands, goods or routes"))}" />
                <div class="requirement-filters" role="group" aria-label="${escapeHtml(t("Filter alerts"))}">
                    ${filtersHtml}
                </div>
            </div>
            <div class="island-table-scroll">
                <table class="save-analysis-table alerts-table">
                    <thead>
                        <tr>
                            <th>${escapeHtml(t("Island"))}</th>
                            <th>${escapeHtml(t("Good"))}</th>
                            <th>${escapeHtml(t("Routes"))}</th>
                            <th class="num">${escapeHtml(t("Arrival / trip"))}</th>
                            <th class="num">${escapeHtml(t("Cycle (min)"))}</th>
                            <th class="num">${escapeHtml(t("Cycle use"))}</th>
                            <th class="num">${escapeHtml(t("Warehouse capacity"))}</th>
                            <th>${escapeHtml(t("Status"))}</th>
                            <th>${escapeHtml(t("Advice"))}</th>
                        </tr>
                    </thead>
                    <tbody>${rowHtml}</tbody>
                </table>
                <p class="save-analysis-empty alerts-empty hidden">${escapeHtml(t("No matching entries."))}</p>
            </div>
        </div>`;
}
