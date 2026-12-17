import { t } from "../../../i18n";
import { buildingLabel, escapeHtml, formatDifference, formatNumber, localizedName, productLabel, regionLabel } from "../format";
import { readLogisticsSettings } from "../settings";
import { islandStatus, linkageStatusClass, linkageStatusLabel } from "../status";
import type { SupplyRouteLinkageRow } from "../../linkage";
import type { SaveAnalysisResult } from "../../saveAnalysis";
import type { AnalysisViewState } from "../viewState";

export function renderIslandSection(result: SaveAnalysisResult, state: AnalysisViewState): string {
    const islands = result.islands ?? [];
    if (!islands.length) {
        return `<p class="save-analysis-note">${escapeHtml(t("No islands found."))}</p>`;
    }
    const linkageByIslandGood = new Map<string, SupplyRouteLinkageRow>();
    for (const linkageRow of result.supplyRouteLinkage?.rows ?? []) {
        linkageByIslandGood.set(`${linkageRow.islandId}|${linkageRow.goodName.trim().toLowerCase()}`, linkageRow);
    }

    const selectedIslandId = state.islandId && islands.some((island) => island.islandId === state.islandId)
        ? state.islandId
        : islands[0]!.islandId;

    const sidebarItems = islands.map((island) => {
        const badges: string[] = [];
        if (island.shortageCount > 0) {
            badges.push(`<span class="island-badge shortage">${escapeHtml(t("Shortage"))} ${formatNumber(island.shortageCount)}</span>`);
        }
        if (island.surplusCount > 0) {
            badges.push(`<span class="island-badge surplus">${escapeHtml(t("Surplus"))} ${formatNumber(island.surplusCount)}</span>`);
        }
        return `
        <button type="button" class="island-list-item ${island.islandId === selectedIslandId ? "active" : ""}"
            role="tab" aria-selected="${island.islandId === selectedIslandId ? "true" : "false"}"
            data-island-select="${escapeHtml(island.islandId)}" data-island-region="${escapeHtml(island.region)}">
            <span class="island-list-name">${escapeHtml(localizedName(island.nameEn, island.nameZh))}</span>
            <span class="island-list-meta">${escapeHtml(regionLabel(island.region))} · ${escapeHtml(t("{population} pop. · {residences} residences", {
                population: formatNumber(Math.round(island.population)),
                residences: formatNumber(island.residences),
            }))}</span>
            ${badges.length ? `<span class="island-list-badges">${badges.join("")}</span>` : ""}
        </button>
    `;
    }).join("");

    const panels = islands.map((island) => {
        const rowsHtml = island.goods.map((row) => {
            const balance = row.balancePerMinute;
            const status = islandStatus(balance);
            const differenceClass = status === "shortage" ? "difference-shortage" : status === "surplus" ? "difference-surplus" : "";
            const statusLabel = status === "shortage" ? t("Shortage") : status === "surplus" ? t("Surplus") : t("Balanced");

            let adviceHtml = "—";
            if (status === "shortage") {
                if (row.logistics) {
                    const info = row.logistics;
                    const plainLines = [
                        t("{island} ({region} · {distance} tiles · round trip {minutes} min)", {
                            island: localizedName(info.sourceNameEn, info.sourceNameZh),
                            region: regionLabel(info.sourceRegion),
                            distance: formatNumber(info.distanceTiles, 0),
                            minutes: formatNumber(info.roundTripMinutes, 1),
                        }),
                        t("Per trip {batch} (per ship {perShip}) · {ships} ships · slot use {utilization}%", {
                            batch: formatNumber(info.suggestedBatch),
                            perShip: formatNumber(info.perShipBatch, 1),
                            ships: formatNumber(info.shipsNeeded),
                            utilization: formatNumber(info.slotUtilization * 100, 0),
                        }),
                    ];
                    const warningLines: string[] = [];
                    if (!info.surplusSufficient) {
                        warningLines.push(t("Source surplus is short (available {amount}/min)", {
                            amount: formatNumber(info.sourceSurplus, 2),
                        }));
                    }
                    if (info.slotUtilization > 0.85) {
                        warningLines.push(t("Tight capacity (over 85% slot use)"));
                    }
                    adviceHtml = [
                        ...plainLines.map((line) => `<div>${escapeHtml(line)}</div>`),
                        ...warningLines.map((line) => `<div class="logistics-warning">${escapeHtml(line)}</div>`),
                    ].join("");
                } else if (row.sources.length) {
                    const names = row.sources.slice(0, 3)
                        .map((source) => localizedName(source.nameEn, source.nameZh))
                        .join(" · ");
                    adviceHtml = `<div>${escapeHtml(t("Cross-region or missing coordinates — cannot estimate shipping."))}</div>`
                        + `<div class="existing-by-island">${escapeHtml(names)}</div>`;
                } else {
                    adviceHtml = escapeHtml(t("No surplus island — build new capacity."));
                }
            } else if (status === "surplus" && row.consumable) {
                adviceHtml = row.destinations.length
                    ? escapeHtml(t("Export to {islands}", {
                        islands: row.destinations.map((destination) =>
                            `${localizedName(destination.nameEn, destination.nameZh)} (${formatNumber(destination.amount, 2)}/min)`).join(" · "),
                    }))
                    : escapeHtml(t("Available for export"));
            }

            const localBuildHtml = status === "shortage"
                ? escapeHtml(t("{count} buildings", { count: formatNumber(row.localBuildingsToCoverDeficit) }))
                : "—";
            const linkageRow = linkageByIslandGood.get(`${island.islandId}|${row.name.trim().toLowerCase()}`);
            const routeCellHtml = linkageRow
                ? `<span class="island-status-badge ${linkageStatusClass(linkageRow.status)}">${escapeHtml(linkageStatusLabel(linkageRow.status))}</span>`
                : "—";

            const plannedNote = row.plannedBuildings > 0
                ? `<div class="existing-by-island">${escapeHtml(t("With blueprints: {balance}", {
                    balance: formatDifference(row.balanceWithPlannedPerMinute, 2),
                }))}</div>`
                : "";
            const searchText = [
                buildingLabel(row),
                row.buildingNameEn,
                productLabel(row.name),
                row.name,
                row.buildingNameZh,
                row.buildingNameEn,
            ].join(" ").toLowerCase();

            return `
            <tr data-island-difference="${balance}" data-island-search="${escapeHtml(searchText)}">
                <td>${escapeHtml(productLabel(row.name))}</td>
                <td>${escapeHtml(buildingLabel(row))}</td>
                <td class="num">${formatNumber(row.demandPerMinute, 2)}</td>
                <td class="num">${formatNumber(row.capacityPerMinute, 2)}</td>
                <td class="num">${formatNumber(row.plannedCapacityPerMinute, 2)}</td>
                <td class="num ${differenceClass}">${formatDifference(balance, 2)}${plannedNote}</td>
                <td class="island-status-cell"><span class="island-status-badge ${status}">${escapeHtml(statusLabel)}</span></td>
                <td class="island-status-cell">${routeCellHtml}</td>
                <td class="island-advice">${adviceHtml}</td>
                <td class="num island-local-build">${localBuildHtml}</td>
            </tr>`;
        }).join("");

        const filterButtons = ([
            ["all", "All"],
            ["shortage", "Shortage"],
            ["surplus", "Surplus"],
            ["balanced", "Balanced"],
        ] as const).map(([value, label]) => `
            <button type="button" class="requirement-filter-button ${value === "all" ? "active" : ""}"
                data-island-filter="${value}" aria-pressed="${value === "all" ? "true" : "false"}">
                ${escapeHtml(t(label))}
            </button>
        `).join("");

        const detailBadges: string[] = [];
        if (island.shortageCount > 0) {
            detailBadges.push(`<span class="island-badge shortage">${escapeHtml(t("Shortage"))} ${formatNumber(island.shortageCount)}</span>`);
        }
        if (island.surplusCount > 0) {
            detailBadges.push(`<span class="island-badge surplus">${escapeHtml(t("Surplus"))} ${formatNumber(island.surplusCount)}</span>`);
        }

        return `
        <div class="island-panel ${island.islandId === selectedIslandId ? "" : "hidden"}" data-island-panel="${escapeHtml(island.islandId)}">
            <div class="island-detail-header">
                <div class="island-detail-title">
                    <strong>${escapeHtml(localizedName(island.nameEn, island.nameZh))}</strong>
                    <span class="island-detail-meta">${escapeHtml(regionLabel(island.region))} · ${escapeHtml(t("{population} pop. · {residences} residences", {
                        population: formatNumber(Math.round(island.population)),
                        residences: formatNumber(island.residences),
                    }))}</span>
                    ${detailBadges.length ? `<span class="island-detail-badges">${detailBadges.join("")}</span>` : ""}
                </div>
                <div class="requirement-tools island-tools">
                    <input type="search" class="requirement-search island-search"
                        placeholder="${escapeHtml(t("Search buildings or goods..."))}" aria-label="${escapeHtml(t("Search buildings or goods"))}" />
                    <div class="requirement-filters" role="group" aria-label="${escapeHtml(t("Filter buildings"))}">
                        ${filterButtons}
                    </div>
                </div>
            </div>
            <div class="island-table-scroll">
                <table class="save-analysis-table island-balance-table">
                    <thead>
                        <tr>
                            <th>${escapeHtml(t("Good"))}</th>
                            <th>${escapeHtml(t("Building"))}</th>
                            <th class="num">${escapeHtml(t("Resident demand / min"))}</th>
                            <th class="num">${escapeHtml(t("Local capacity / min"))}</th>
                            <th class="num">${escapeHtml(t("Blueprint capacity / min"))}</th>
                            <th class="num">${escapeHtml(t("Balance / min"))}</th>
                            <th>${escapeHtml(t("Status"))}</th>
                            <th>${escapeHtml(t("Existing route"))}</th>
                            <th>${escapeHtml(t("Shipping advice"))}</th>
                            <th class="num">${escapeHtml(t("Local build"))}</th>
                        </tr>
                    </thead>
                    <tbody>${rowsHtml}</tbody>
                </table>
                <p class="save-analysis-empty island-empty hidden">${escapeHtml(t("No matching goods."))}</p>
            </div>
        </div>`;
    }).join("");

    const logistics = readLogisticsSettings();
    const logisticsSummary = t("Shipping parameters: detour {detour} · speed {speed} tiles/min · port {port} min/stop", {
        detour: formatNumber(logistics.detourFactor, 1),
        speed: formatNumber(logistics.speedTilesPerMinute, 0),
        port: formatNumber(logistics.portStopMinutes, 1),
    });
    const paramsHtml = `
        <details class="collapsible-panel logistics-details" ${state.logisticsOpen ? "open" : ""}>
            <summary>${escapeHtml(logisticsSummary)}</summary>
            <div class="logistics-params">
                <label>${escapeHtml(t("Detour factor"))}
                    <input type="number" min="1" step="0.1" value="${logistics.detourFactor}" data-logistics-param="detourFactor" />
                </label>
                <label>${escapeHtml(t("Ship speed (tiles/min)"))}
                    <input type="number" min="1" step="10" value="${logistics.speedTilesPerMinute}" data-logistics-param="speedTilesPerMinute" />
                </label>
                <label>${escapeHtml(t("Port stop time (min/stop)"))}
                    <input type="number" min="0" step="0.1" value="${logistics.portStopMinutes}" data-logistics-param="portStopMinutes" />
                </label>
            </div>
        </details>
    `;

    return `
        ${paramsHtml}
        <div class="island-layout">
            <aside class="island-sidebar" role="tablist" aria-label="${escapeHtml(t("Islands"))}">${sidebarItems}</aside>
            <div class="island-detail">${panels}</div>
        </div>
    `;
}
