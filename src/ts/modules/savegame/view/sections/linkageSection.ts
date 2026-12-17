import { t } from "../../../i18n";
import { countLabel, escapeHtml, formatNumber, legRouteLabel, localizedName, productLabel, regionLabel } from "../format";
import { linkageStatusClass, linkageStatusLabel } from "../status";
import type { IdleShipSuggestion } from "../../linkage";
import type { SaveAnalysisResult } from "../../saveAnalysis";
import type { AnalysisViewState } from "../viewState";

function idleShipList(ships: IdleShipSuggestion[]): string {
    return ships
        .map((ship) => `#${formatNumber(ship.metaId)} (${countLabel(ship.slotCount, "{count} slot", "{count} slots")})`)
        .join(" · ");
}

export function renderLinkageSection(result: SaveAnalysisResult, state: AnalysisViewState): string {
    const linkage = result.supplyRouteLinkage;
    if (!linkage) {
        return `<p class="save-analysis-note">${escapeHtml(t("No supply-route linkage data in this analysis."))}</p>`;
    }
    const rows = linkage.rows ?? [];
    const legs = linkage.legs ?? [];
    const summaryHtml = `
        <div class="save-analysis-summary route-summary linkage-summary">
            <div class="save-analysis-card">
                <span>${escapeHtml(t("Gap entries"))}</span>
                <strong>${formatNumber(linkage.totalGaps ?? rows.length)}</strong>
            </div>
            <div class="save-analysis-card">
                <span>${escapeHtml(t("Covered"))}</span>
                <strong>${formatNumber(linkage.coveredCount ?? 0)}</strong>
            </div>
            <div class="save-analysis-card">
                <span>${escapeHtml(t("Capacity short"))}</span>
                <strong>${formatNumber(linkage.insufficientCount ?? 0)}</strong>
            </div>
            <div class="save-analysis-card">
                <span>${escapeHtml(t("Uncovered"))}</span>
                <strong>${formatNumber(linkage.uncoveredCount ?? 0)}</strong>
            </div>
            <div class="save-analysis-card">
                <span>${escapeHtml(t("Source short"))}</span>
                <strong>${formatNumber(linkage.sourceShortCount ?? 0)}</strong>
            </div>
        </div>`;

    const filtersHtml = ([
        ["all", "All"],
        ["covered", "Covered"],
        ["insufficient", "Capacity short"],
        ["uncovered", "Uncovered"],
        ["sourceShort", "Source short"],
    ] as const).map(([value, label]) => `
        <button type="button" class="requirement-filter-button ${value === "all" ? "active" : ""}"
            data-linkage-filter="${value}" aria-pressed="${value === "all" ? "true" : "false"}">
            ${escapeHtml(t(label))}
        </button>
    `).join("");

    const rowHtml = rows.map((row) => {
        const existingLegs = row.existingLegs ?? [];
        const sourceName = localizedName(row.sourceNameEn, row.sourceNameZh);
        const sourceMeta = [
            regionLabel(row.sourceRegion),
            row.distanceTiles !== null ? t("{distance} tiles", { distance: formatNumber(row.distanceTiles) }) : null,
            t("round trip {minutes} min", { minutes: formatNumber(row.roundTripMinutes, 1) }),
        ].filter(Boolean).join(" · ");

        const legsHtml = existingLegs.length
            ? existingLegs.map((leg) => `
                <span class="linkage-leg-line">${escapeHtml(legRouteLabel(leg))} · ${escapeHtml(countLabel(leg.slots, "{count} slot", "{count} slots"))} · ${escapeHtml(t("{capacity} / trip", { capacity: formatNumber(leg.capacityPerTrip) }))}</span>
                <span class="linkage-leg-meta">${escapeHtml(localizedName(leg.sourceNameEn, leg.sourceNameZh))} → ${escapeHtml(localizedName(leg.destNameEn, leg.destNameZh))}${leg.roundTripMinutes !== null ? ` · ${escapeHtml(t("round trip {minutes} min", { minutes: formatNumber(leg.roundTripMinutes, 1) }))}` : ""}</span>`).join("")
            : `<span class="route-none">${escapeHtml(t("None"))}</span>`;

        const adviceLines: string[] = [];
        const warningLines: string[] = [];
        if (row.status === "uncovered") {
            adviceLines.push(t("Build a new route: {slots} slot(s) needed per trip.", {
                slots: formatNumber(row.requiredSlots),
            }));
        } else if (row.status === "insufficient") {
            const shortAmount = Math.max(0, row.suggestedBatch - row.existingCapacityPerTrip);
            adviceLines.push(t("Short by {slots} slot(s) ({amount} per trip short).", {
                slots: formatNumber(row.shortfallSlots),
                amount: formatNumber(shortAmount),
            }));
        } else if (row.status === "sourceShort") {
            adviceLines.push(t("Existing route loads from an island without surplus; switch to the suggested source ({slots} slot(s) needed).", {
                slots: formatNumber(row.requiredSlots),
            }));
        } else if (row.existingCoveragePerMinute !== null) {
            adviceLines.push(t("Coverage {coverage}/min vs {required}/min required.", {
                coverage: formatNumber(row.existingCoveragePerMinute, 2),
                required: formatNumber(row.deficitPerMinute * 1.1, 2),
            }));
        } else {
            adviceLines.push(t("Capacity {capacity} per trip vs {suggested} suggested.", {
                capacity: formatNumber(row.existingCapacityPerTrip),
                suggested: formatNumber(row.suggestedBatch),
            }));
        }
        if (row.status === "uncovered" || row.status === "insufficient" || row.status === "sourceShort") {
            if (row.idleShips?.length) {
                adviceLines.push(t("Idle ships that fit: {ships}", { ships: idleShipList(row.idleShips) }));
            } else if (row.status !== "sourceShort") {
                adviceLines.push(t("No idle ship with enough slots."));
            }
        }
        if (row.status !== "uncovered" && !row.fromRecommendedSource) {
            adviceLines.push(t("Uses another surplus source than the suggested one."));
        }
        if (!row.surplusSufficient) {
            warningLines.push(t("Source surplus is short (available {amount}/min)", {
                amount: formatNumber(row.sourceSurplus, 2),
            }));
        }

        const searchText = [
            row.islandNameEn,
            row.islandNameZh,
            row.goodName,
            row.sourceNameEn,
            row.sourceNameZh,
            ...existingLegs.map((leg) => `${leg.routeName} ${leg.goodNameEn} ${leg.goodNameZh}`),
        ].join(" ").toLowerCase();

        return `
        <tr data-linkage-status="${row.status}" data-search="${escapeHtml(searchText)}">
            <td>
                <strong>${escapeHtml(localizedName(row.islandNameEn, row.islandNameZh))}</strong>
                <div class="existing-by-island">${escapeHtml(regionLabel(row.region))}</div>
            </td>
            <td>${escapeHtml(productLabel(row.goodName))}</td>
            <td class="num difference-shortage">${formatNumber(row.deficitPerMinute, 2)}</td>
            <td>
                <strong>${escapeHtml(sourceName)}</strong>
                <div class="existing-by-island">${escapeHtml(sourceMeta)}</div>
            </td>
            <td class="num">
                ${formatNumber(row.suggestedBatch)}
                <div class="existing-by-island">${escapeHtml(countLabel(row.requiredSlots, "{count} slot", "{count} slots"))}</div>
            </td>
            <td class="linkage-route-cell">${legsHtml}</td>
            <td class="island-status-cell"><span class="island-status-badge ${linkageStatusClass(row.status)}">${escapeHtml(linkageStatusLabel(row.status))}</span></td>
            <td class="linkage-advice">
                ${adviceLines.map((line) => `<div>${escapeHtml(line)}</div>`).join("")}
                ${warningLines.map((line) => `<div class="logistics-warning">${escapeHtml(line)}</div>`).join("")}
            </td>
        </tr>`;
    }).join("");

    const mismatchLegs = legs.filter((leg) => (leg.issues ?? []).length > 0);
    const mismatchHtml = mismatchLegs.length
        ? `<details class="collapsible-panel linkage-mismatch-details">
            <summary>${escapeHtml(t("Route vs supply mismatches ({count})", { count: formatNumber(mismatchLegs.length) }))}</summary>
            <ul class="route-issues">${mismatchLegs.map((leg) => {
                const reasons: string[] = [];
                if (leg.issues.includes("sourceNoSurplus")) {
                    reasons.push(t("Source island has no surplus ({balance}/min).", {
                        balance: formatNumber(leg.sourceBalancePerMinute ?? 0, 2),
                    }));
                }
                if (leg.issues.includes("destNoDeficit")) {
                    reasons.push(t("Destination island has no shortage ({balance}/min).", {
                        balance: formatNumber(leg.destBalancePerMinute ?? 0, 2),
                    }));
                }
                return `<li class="route-issue warning"><strong>${escapeHtml(legRouteLabel(leg))}</strong> · ${escapeHtml(localizedName(leg.goodNameEn, leg.goodNameZh))} · ${escapeHtml(localizedName(leg.sourceNameEn, leg.sourceNameZh))} → ${escapeHtml(localizedName(leg.destNameEn, leg.destNameZh))} (${escapeHtml(countLabel(leg.slots, "{count} slot", "{count} slots"))}) — ${escapeHtml(reasons.join(" "))}</li>`;
            }).join("")}</ul>
        </details>`
        : "";

    if (!rows.length) {
        return `${summaryHtml}
            <p class="save-analysis-note">${escapeHtml(t("No consumable shortages with a shipping suggestion."))}</p>
            ${mismatchHtml}`;
    }

    return `
        ${summaryHtml}
        <div class="linkage-panel">
            <div class="requirement-tools linkage-tools">
                <input type="search" class="requirement-search linkage-search"
                    placeholder="${escapeHtml(t("Search islands, goods or routes..."))}"
                    aria-label="${escapeHtml(t("Search islands, goods or routes"))}" />
                <div class="requirement-filters" role="group" aria-label="${escapeHtml(t("Filter linkage"))}">
                    ${filtersHtml}
                </div>
            </div>
            <div class="island-table-scroll">
                <table class="save-analysis-table linkage-table">
                    <thead>
                        <tr>
                            <th>${escapeHtml(t("Island"))}</th>
                            <th>${escapeHtml(t("Good"))}</th>
                            <th class="num">${escapeHtml(t("Deficit / min"))}</th>
                            <th>${escapeHtml(t("Suggested source"))}</th>
                            <th class="num">${escapeHtml(t("Suggested per trip"))}</th>
                            <th>${escapeHtml(t("Existing route"))}</th>
                            <th>${escapeHtml(t("Status"))}</th>
                            <th>${escapeHtml(t("Advice"))}</th>
                        </tr>
                    </thead>
                    <tbody>${rowHtml}</tbody>
                </table>
                <p class="save-analysis-empty linkage-empty hidden">${escapeHtml(t("No matching entries."))}</p>
            </div>
        </div>
        ${mismatchHtml}`;
}
