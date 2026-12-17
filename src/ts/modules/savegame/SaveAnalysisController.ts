import { computeAnalysis, prepareAnalysis, prepareSaveAnalysis, DEFAULT_LOGISTICS_SETTINGS } from "./saveAnalysis";
import type { PopulationRow, RequirementRow, SaveAnalysisResult, ProductivitySettings, PreparedSave, PreparedAnalysis, IslandGoodRow, LogisticsSettings } from "./saveAnalysis";
import type { RouteAuditIssue, RouteAuditRow, RouteAuditShip } from "./routeAudit";
import type { ArrivalAlert, IdleShipSuggestion, LinkageStatus, SupplyRouteLinkageRow } from "./linkage";
import { getLanguage, t, tName } from "../i18n";
import { GoodsRepository } from "../GoodRepository";
import { SettingsManager } from "../SettingsManager";

const REGION_DISPLAY: Record<string, string> = {
    Roman: "Latium",
    Celtic: "Albion",
    Egyptian: "Aegyptus",
    Unknown: "Unknown",
};

function escapeHtml(value: unknown): string {
    return String(value).replace(/[&<>"']/g, (ch) => {
        switch (ch) {
            case "&": return "&amp;";
            case "<": return "&lt;";
            case ">": return "&gt;";
            case '"': return "&quot;";
            default: return "&#39;";
        }
    });
}

function numberLocale(): string {
    return getLanguage() === "zh" ? "zh-CN" : "en-US";
}

function formatNumber(value: number, digits = 0): string {
    return value.toLocaleString(numberLocale(), {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
    });
}

function formatDifference(value: number, digits = 0): string {
    if (value > 0) return `+${formatNumber(value, digits)}`;
    if (value < 0) return `-${formatNumber(Math.abs(value), digits)}`;
    return formatNumber(0, digits);
}

function countLabel(count: number, singular: string, plural: string): string {
    return t(count === 1 ? singular : plural, { count: formatNumber(count) });
}

function regionLabel(region: string): string {
    return t(REGION_DISPLAY[region] ?? region);
}

function localizedName(nameEn: string, nameZh: string): string {
    return getLanguage() === "zh" ? nameZh : nameEn;
}

function classLabel(row: PopulationRow): string {
    return localizedName(row.nameEn, row.nameZh);
}

function buildingLabel(row: { buildingNameEn: string; buildingNameZh: string }): string {
    return localizedName(row.buildingNameEn, row.buildingNameZh);
}

function productLabel(name: string): string {
    return getLanguage() === "zh" ? tName(t(name)) : name;
}

function itemLabel(name: string): string {
    return getLanguage() === "zh" ? tName(name) : name;
}

function activeSettingsItemGuids(): string[] {
    const settings = SettingsManager.getInstance().getConfig();
    const activeItemGuids: string[] = [];
    for (const [key, value] of Object.entries(settings)) {
        if (value !== true || !key.startsWith("item.chain.")) continue;
        const match = /^item\.chain\..+\.item\.(.+)$/.exec(key);
        if (match?.[1]) activeItemGuids.push(match[1]);
    }
    return activeItemGuids;
}

function readLogisticsSettings(): LogisticsSettings {
    const settings = SettingsManager.getInstance().getConfig();
    const readNumber = (key: string, fallback: number): number => {
        const value = settings[key];
        return typeof value === "number" && Number.isFinite(value) ? value : fallback;
    };
    return {
        detourFactor: Math.max(1, readNumber("logistics.detourFactor", DEFAULT_LOGISTICS_SETTINGS.detourFactor)),
        speedTilesPerMinute: Math.max(1, readNumber("logistics.speedTilesPerMinute", DEFAULT_LOGISTICS_SETTINGS.speedTilesPerMinute)),
        portStopMinutes: Math.max(0, readNumber("logistics.portStopMinutes", DEFAULT_LOGISTICS_SETTINGS.portStopMinutes)),
    };
}

function readProductivitySettings(): ProductivitySettings {
    const settings = SettingsManager.getInstance().getConfig();
    return {
        aqueductEnabled: Boolean(settings["aqueduct.enabled"]),
        fieldIrrigation: Boolean(settings["aqueduct.fieldIrrigation"]),
        aquaArborica: Boolean(settings["aqueduct.aquaArborica"]),
        hushing: Boolean(settings["aqueduct.hushing"]),
        activeItemGuids: activeSettingsItemGuids(),
    };
}

function setProductivitySettings(settings: ProductivitySettings): void {
    const manager = SettingsManager.getInstance();
    for (const [key, value] of Object.entries({
        "aqueduct.enabled": settings.aqueductEnabled,
        "aqueduct.fieldIrrigation": settings.fieldIrrigation,
        "aqueduct.aquaArborica": settings.aquaArborica,
        "aqueduct.hushing": settings.hushing,
    })) {
        manager.setSettingValue(key, value);
    }
    const current = manager.getConfig();
    for (const key of Object.keys(current)) {
        if (key.startsWith("item.chain.")) {
            manager.setSettingValue(key, false);
        }
    }
    for (const guid of settings.activeItemGuids) {
        manager.setSettingValue(`item.chain.analysis.item.${guid}`, true);
    }
}

const REGION_ORDER: Record<string, number> = { Roman: 0, Celtic: 1, Egyptian: 2 };

interface ProductivityBindings {
    aqueductEnabled: HTMLInputElement | null;
    fieldIrrigation: HTMLInputElement | null;
    aquaArborica: HTMLInputElement | null;
    hushing: HTMLInputElement | null;
    itemContainer: HTMLElement | null;
}

function productivityPanelMarkup(): string {
    return `
        <div class="productivity-panel">
            <div class="productivity-options">
                <label class="productivity-option">
                    <input type="checkbox" id="productivity-aqueduct-enabled" data-productivity-control="aqueduct-enabled" />
                    <span>${escapeHtml(t("Aqueduct Network"))}</span>
                </label>
                <label class="productivity-option">
                    <input type="checkbox" id="productivity-field-irrigation" data-productivity-control="field-irrigation" />
                    <span>${escapeHtml(t("Field Irrigation (+50% farms)"))}</span>
                </label>
                <label class="productivity-option">
                    <input type="checkbox" id="productivity-aqua-arborica" data-productivity-control="aqua-arborica" />
                    <span>${escapeHtml(t("Aqua Arborica (+50% plantations)"))}</span>
                </label>
                <label class="productivity-option">
                    <input type="checkbox" id="productivity-hushing" data-productivity-control="hushing" />
                    <span>${escapeHtml(t("Hushing (+50% mines)"))}</span>
                </label>
            </div>
            <div class="productivity-items">
                <span class="productivity-items-label">${escapeHtml(t("Specialist items:"))}</span>
                <div id="productivity-items" data-productivity-control="items" class="productivity-items-list"></div>
            </div>
        </div>
    `;
}

type SortKey = "difference" | "good" | "planned";

interface SortState {
    key: SortKey;
    direction: "asc" | "desc";
}

type AnalysisView = "overview" | "buildings" | "islands" | "routes" | "linkage" | "alerts";

const ANALYSIS_VIEW_STORAGE_KEY = "anno117_analysis_view";

function isAnalysisView(value: string | null | undefined): value is AnalysisView {
    return value === "overview"
        || value === "buildings"
        || value === "islands"
        || value === "routes"
        || value === "linkage"
        || value === "alerts";
}

function readStoredAnalysisView(): AnalysisView {
    try {
        const stored = localStorage.getItem(ANALYSIS_VIEW_STORAGE_KEY);
        if (isAnalysisView(stored)) return stored;
    } catch {
        // ignore storage errors
    }
    return "overview";
}

interface AnalysisViewState {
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

const ISLAND_BALANCE_EPSILON = 0.005;

function islandStatus(balance: number): "shortage" | "surplus" | "balanced" {
    if (balance < -ISLAND_BALANCE_EPSILON) return "shortage";
    if (balance > ISLAND_BALANCE_EPSILON) return "surplus";
    return "balanced";
}

function renderIslandSection(result: SaveAnalysisResult, state: AnalysisViewState): string {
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

function routeName(row: { id: number; name: string }): string {
    return row.name || t("Route {id}", { id: formatNumber(row.id) });
}

function legRouteLabel(leg: { routeId: number; routeName: string }): string {
    return leg.routeName || t("Route {id}", { id: formatNumber(leg.routeId) });
}

function shipCargoText(ship: RouteAuditShip): string {
    if (!ship.cargo.length) return t("Empty hold");
    return ship.cargo
        .map((entry) => `${localizedName(entry.nameEn, entry.nameZh)} ×${formatNumber(entry.count)}`)
        .join(", ");
}

function routeIssueText(issue: RouteAuditIssue): string {
    switch (issue.code) {
        case "noShip":
            return t("No ship assigned to this route.");
        case "missingShip":
            return t("Ship #{id} not found in the save.", { id: formatNumber(issue.shipMetaId ?? 0) });
        case "cargoMismatch": {
            const goods = (issue.goods ?? [])
                .map((good) => `${localizedName(good.en, good.zh)} ×${formatNumber(good.count ?? 0)}`)
                .join(", ");
            return t("Ship #{id} carries goods this route does not handle: {goods}", {
                id: formatNumber(issue.shipMetaId ?? 0),
                goods,
            });
        }
        case "unusedSlots":
            return t("Ship #{id} has {shipSlots} slots but the route only uses {routeSlots}.", {
                id: formatNumber(issue.shipMetaId ?? 0),
                shipSlots: formatNumber(issue.shipSlots ?? 0),
                routeSlots: formatNumber(issue.routeSlots ?? 0),
            });
        case "slotOverflow":
            return t("Route uses {routeSlots} slots but ship #{id} only has {shipSlots}.", {
                id: formatNumber(issue.shipMetaId ?? 0),
                shipSlots: formatNumber(issue.shipSlots ?? 0),
                routeSlots: formatNumber(issue.routeSlots ?? 0),
            });
        case "unloadMismatch": {
            const good = issue.goods?.[0];
            return t("{good}: {loadSlots} slot(s) loaded but {unloadSlots} unloaded.", {
                good: good ? localizedName(good.en, good.zh) : "",
                loadSlots: formatNumber(issue.loadSlots ?? 0),
                unloadSlots: formatNumber(issue.unloadSlots ?? 0),
            });
        }
        case "noGoods":
            return t("No goods configured on this route.");
    }
}

function renderRouteDetail(row: RouteAuditRow, hidden: boolean): string {
    const badges: string[] = [];
    if (row.warningCount > 0) {
        badges.push(`<span class="island-badge shortage">${escapeHtml(countLabel(row.warningCount, "{count} warning", "{count} warnings"))}</span>`);
    }
    if (row.infoCount > 0) {
        badges.push(`<span class="island-badge neutral">${escapeHtml(countLabel(row.infoCount, "{count} note", "{count} notes"))}</span>`);
    }
    if (!row.warningCount && !row.infoCount) {
        badges.push(`<span class="island-badge surplus">${escapeHtml(t("No issues"))}</span>`);
    }

    const issuesHtml = row.issues.length
        ? `<ul class="route-issues">${row.issues
            .map((issue) => `<li class="route-issue ${issue.severity}">${escapeHtml(routeIssueText(issue))}</li>`)
            .join("")}</ul>`
        : "";

    const stationRows = row.stations.map((station, index) => {
        const goodsHtml = station.goods.length
            ? station.goods.map((good) => {
                const kindLabel = t(good.loading ? "Load" : "Unload");
                const label = `${kindLabel} ${localizedName(good.nameEn, good.nameZh)} ×${formatNumber(good.amount)}`;
                return `<span class="route-good ${good.loading ? "load" : "unload"}">${escapeHtml(label)}<span class="route-slot">${escapeHtml(t("Slot {index}", { index: formatNumber(good.slotIndex + 1) }))}</span></span>`;
            }).join("")
            : `<span class="route-none">${escapeHtml(t("No goods"))}</span>`;
        const meta = [station.region ? regionLabel(station.region) : null, `Area ${station.areaId}`]
            .filter(Boolean)
            .join(" · ");
        return `
            <tr>
                <td class="num">${formatNumber(index + 1)}</td>
                <td>
                    <strong>${escapeHtml(localizedName(station.nameEn, station.nameZh))}</strong>
                    <div class="existing-by-island">${escapeHtml(meta)}</div>
                </td>
                <td class="route-goods-cell">${goodsHtml}</td>
            </tr>`;
    }).join("");

    const shipRows = row.ships.length
        ? row.ships.map((ship) => {
            const cargoHtml = ship.cargo.length
                ? ship.cargo.map((entry) => `<span class="route-good cargo">${escapeHtml(`${localizedName(entry.nameEn, entry.nameZh)} ×${formatNumber(entry.count)}`)}</span>`).join("")
                : `<span class="route-none">${escapeHtml(t("Empty hold"))}</span>`;
            const statusParts: string[] = [];
            if (ship.routeStatus !== null) {
                statusParts.push(t("Route status {code}", { code: formatNumber(ship.routeStatus) }));
            }
            if (ship.targetBuildingId !== 0) {
                statusParts.push(t("Heading to a building"));
            }
            return `
            <tr>
                <td>
                    <strong>#${formatNumber(ship.metaId)}</strong>
                    <div class="existing-by-island">${escapeHtml(localizedName(ship.typeNameEn, ship.typeNameZh))} · ${escapeHtml(regionLabel(ship.region))}</div>
                </td>
                <td class="num">${escapeHtml(t("{slots} slots · {capacity} capacity", {
                    slots: formatNumber(ship.slotCount),
                    capacity: formatNumber(ship.capacity),
                }))}</td>
                <td class="route-goods-cell">
                    ${cargoHtml}
                    <div class="route-cargo-used">${escapeHtml(t("{used} / {capacity} loaded", {
                        used: formatNumber(ship.usedUnits),
                        capacity: formatNumber(ship.capacity),
                    }))}</div>
                </td>
                <td>${statusParts.length ? escapeHtml(statusParts.join(" · ")) : "—"}</td>
            </tr>`;
        }).join("")
        : `<tr><td colspan="4" class="route-none">${escapeHtml(t("No ship assigned to this route."))}</td></tr>`;

    const meta = [
        row.region ? regionLabel(row.region) : null,
        countLabel(row.stations.length, "{count} station", "{count} stations"),
        countLabel(row.ships.length, "{count} ship", "{count} ships"),
        `ID ${row.id}`,
    ].filter(Boolean).join(" · ");

    return `
    <div class="island-panel route-panel ${hidden ? "hidden" : ""}" data-route-panel="${escapeHtml(String(row.id))}">
        <div class="island-detail-header">
            <div class="island-detail-title">
                <strong>${escapeHtml(routeName(row))}</strong>
                <span class="island-detail-meta">${escapeHtml(meta)}</span>
                <span class="island-detail-badges">${badges.join("")}</span>
            </div>
        </div>
        ${issuesHtml}
        <div class="island-table-scroll route-detail-scroll">
            <table class="save-analysis-table route-stations-table">
                <thead>
                    <tr>
                        <th class="num">#</th>
                        <th>${escapeHtml(t("Station"))}</th>
                        <th>${escapeHtml(t("Load / unload"))}</th>
                    </tr>
                </thead>
                <tbody>${stationRows || `<tr><td colspan="3" class="route-none">${escapeHtml(t("No stations found."))}</td></tr>`}</tbody>
            </table>
            <table class="save-analysis-table route-ships-table">
                <thead>
                    <tr>
                        <th>${escapeHtml(t("Ship"))}</th>
                        <th class="num">${escapeHtml(t("Hold"))}</th>
                        <th>${escapeHtml(t("Cargo"))}</th>
                        <th>${escapeHtml(t("Status"))}</th>
                    </tr>
                </thead>
                <tbody>${shipRows}</tbody>
            </table>
        </div>
    </div>`;
}

function renderRoutesSection(result: SaveAnalysisResult, state: AnalysisViewState): string {
    const audit = result.routeAudit;
    if (!audit || !audit.routes.length) {
        return `<p class="save-analysis-note">${escapeHtml(t("No trade routes found."))}</p>`;
    }

    const selectedRouteId = state.routeId && audit.routes.some((row) => String(row.id) === state.routeId)
        ? state.routeId
        : String(audit.routes[0]!.id);

    const sidebarItems = audit.routes.map((row) => {
        const badges: string[] = [];
        if (row.warningCount > 0) {
            badges.push(`<span class="island-badge shortage">${escapeHtml(countLabel(row.warningCount, "{count} warning", "{count} warnings"))}</span>`);
        }
        if (row.infoCount > 0) {
            badges.push(`<span class="island-badge neutral">${escapeHtml(countLabel(row.infoCount, "{count} note", "{count} notes"))}</span>`);
        }
        const active = String(row.id) === selectedRouteId;
        return `
        <button type="button" class="island-list-item ${active ? "active" : ""}"
            role="tab" aria-selected="${active ? "true" : "false"}"
            data-route-select="${escapeHtml(String(row.id))}">
            <span class="island-list-name">${escapeHtml(routeName(row))}</span>
            <span class="island-list-meta">${escapeHtml([
                row.region ? regionLabel(row.region) : null,
                countLabel(row.stations.length, "{count} station", "{count} stations"),
                countLabel(row.ships.length, "{count} ship", "{count} ships"),
            ].filter(Boolean).join(" · "))}</span>
            ${badges.length ? `<span class="island-list-badges">${badges.join("")}</span>` : ""}
        </button>`;
    }).join("");

    const panels = audit.routes
        .map((row) => renderRouteDetail(row, String(row.id) !== selectedRouteId))
        .join("");

    const idleHtml = audit.idleShips.length
        ? `<p class="route-idle-ships">
            <span class="route-idle-label">${escapeHtml(t("Idle ships:"))}</span>
            ${audit.idleShips.map((ship) => `
                <span class="route-ship-chip">
                    <strong>#${formatNumber(ship.metaId)}</strong>
                    ${escapeHtml(localizedName(ship.typeNameEn, ship.typeNameZh))} ·
                    ${escapeHtml(regionLabel(ship.region))} ·
                    ${escapeHtml(t("{slots} slots", { slots: formatNumber(ship.slotCount) }))} ·
                    ${escapeHtml(shipCargoText(ship))}
                </span>`).join("")}
        </p>`
        : "";

    return `
        <div class="save-analysis-summary route-summary">
            <div class="save-analysis-card">
                <span>${escapeHtml(t("Routes"))}</span>
                <strong>${formatNumber(audit.totalRoutes)}</strong>
            </div>
            <div class="save-analysis-card">
                <span>${escapeHtml(t("Assigned ships"))}</span>
                <strong>${formatNumber(audit.assignedShipCount)} / ${formatNumber(audit.totalShips)}</strong>
            </div>
            <div class="save-analysis-card">
                <span>${escapeHtml(t("Idle ships"))}</span>
                <strong>${formatNumber(audit.idleShips.length)}</strong>
            </div>
            <div class="save-analysis-card">
                <span>${escapeHtml(t("Warnings"))}</span>
                <strong>${formatNumber(audit.warningCount)}</strong>
            </div>
        </div>
        ${idleHtml}
        <div class="island-layout route-layout">
            <aside class="island-sidebar" role="tablist" aria-label="${escapeHtml(t("Trade routes"))}">${sidebarItems}</aside>
            <div class="island-detail">${panels}</div>
        </div>
    `;
}

function linkageStatusClass(status: LinkageStatus): string {
    switch (status) {
        case "covered": return "surplus";
        case "insufficient":
        case "uncovered": return "shortage";
        case "sourceShort": return "warning";
    }
}

function linkageStatusLabel(status: LinkageStatus): string {
    switch (status) {
        case "covered": return t("Covered");
        case "insufficient": return t("Capacity short");
        case "uncovered": return t("Uncovered");
        case "sourceShort": return t("Source short");
        default: return t("Unknown");
    }
}

function alertStatusClass(status: ArrivalAlert["status"]): string {
    switch (status) {
        case "shortage": return "shortage";
        case "overflow": return "warning";
        case "normal": return "surplus";
    }
}

function alertStatusLabel(status: ArrivalAlert["status"]): string {
    switch (status) {
        case "shortage": return t("Shortage risk");
        case "overflow": return t("Overflow risk");
        case "normal": return t("Normal");
        default: return t("Unknown");
    }
}

function idleShipList(ships: IdleShipSuggestion[]): string {
    return ships
        .map((ship) => `#${formatNumber(ship.metaId)} (${countLabel(ship.slotCount, "{count} slot", "{count} slots")})`)
        .join(" · ");
}

function renderLinkageSection(result: SaveAnalysisResult, state: AnalysisViewState): string {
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

function renderAlertsSection(result: SaveAnalysisResult, state: AnalysisViewState): string {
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

function renderResults(
    result: SaveAnalysisResult,
    container: HTMLElement,
    bindProductivity: () => void,
    state: AnalysisViewState,
): void {
    // Render DOM first, then bind handlers so controls refer to the new panel.
    const populationRows = result.populations.map((row) => `
        <tr>
            <td>${escapeHtml(regionLabel(row.region))}</td>
            <td>${escapeHtml(classLabel(row))}</td>
            <td class="num">${formatNumber(row.residences)}</td>
            <td class="num">${formatNumber(Math.round(row.population))}</td>
        </tr>
    `).join("");

    const totalRequiredBuildings = result.requirements.reduce((sum, row) => sum + row.buildings, 0);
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

    const requirementContent = regions.length
        ? requirementBlocks
        : `<p class="save-analysis-note">${escapeHtml(t("No production buildings found."))}</p>`;
    const hiddenClass = (view: AnalysisView): string => state.activeView === view ? "" : "hidden";

    container.innerHTML = `
        <div class="analysis-view ${hiddenClass("overview")}" data-analysis-view-panel="overview">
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
        </div>

        <div class="analysis-view ${hiddenClass("buildings")}" data-analysis-view-panel="buildings">
            ${regionTabs}
            ${regions.length ? requirementTools : ""}
            <div class="requirement-scroll">
                ${requirementContent}
            </div>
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

    container.querySelectorAll<HTMLDetailsElement>(".productivity-details").forEach((details) => {
        details.addEventListener("toggle", () => {
            state.productivityOpen = details.open;
        });
    });
    container.querySelectorAll<HTMLDetailsElement>(".logistics-details").forEach((details) => {
        details.addEventListener("toggle", () => {
            state.logisticsOpen = details.open;
        });
    });

    const bindRowFilter = (
        panel: HTMLElement | null,
        options: {
            searchSelector: string;
            filterAttr: string;
            rowSelector: string;
            statusKey: string;
            emptySelector: string;
        },
    ): void => {
        if (!panel) return;
        const search = panel.querySelector<HTMLInputElement>(options.searchSelector);
        const buttons = Array.from(panel.querySelectorAll<HTMLElement>(`[${options.filterAttr}]`));
        let filter = "all";
        const apply = (): void => {
            const term = (search?.value ?? "").trim().toLowerCase();
            let visible = 0;
            panel.querySelectorAll<HTMLTableRowElement>(options.rowSelector).forEach((row) => {
                const status = row.dataset[options.statusKey] ?? "";
                const matchesFilter = filter === "all" || filter === status;
                const matchesSearch = !term || (row.dataset.search ?? "").includes(term);
                const show = matchesFilter && matchesSearch;
                row.classList.toggle("hidden", !show);
                if (show) visible += 1;
            });
            const empty = panel.querySelector<HTMLElement>(options.emptySelector);
            if (empty) empty.classList.toggle("hidden", visible > 0);
        };
        search?.addEventListener("input", apply);
        buttons.forEach((button) => {
            button.addEventListener("click", () => {
                const selected = button.getAttribute(options.filterAttr) ?? "all";
                filter = selected;
                buttons.forEach((other) => {
                    const active = other.getAttribute(options.filterAttr) === selected;
                    other.classList.toggle("active", active);
                    other.setAttribute("aria-pressed", String(active));
                });
                apply();
            });
        });
        apply();
    };

    bindRowFilter(container.querySelector<HTMLElement>(".linkage-panel"), {
        searchSelector: ".linkage-search",
        filterAttr: "data-linkage-filter",
        rowSelector: "tbody tr[data-linkage-status]",
        statusKey: "linkageStatus",
        emptySelector: ".linkage-empty",
    });
    bindRowFilter(container.querySelector<HTMLElement>(".alerts-panel"), {
        searchSelector: ".alerts-search",
        filterAttr: "data-alert-filter",
        rowSelector: "tbody tr[data-alert-status]",
        statusKey: "alertStatus",
        emptySelector: ".alerts-empty",
    });

    const selectIsland = (islandId: string | null): void => {
        if (!islandId) return;
        state.islandId = islandId;
        container.querySelectorAll<HTMLElement>("[data-island-select]").forEach((chip) => {
            const active = chip.dataset.islandSelect === islandId;
            chip.classList.toggle("active", active);
            chip.setAttribute("aria-selected", String(active));
        });
        container.querySelectorAll<HTMLElement>("[data-island-panel]").forEach((panel) => {
            panel.classList.toggle("hidden", panel.dataset.islandPanel !== islandId);
        });
    };

    container.querySelectorAll<HTMLElement>("[data-island-select]").forEach((chip) => {
        chip.addEventListener("click", () => {
            selectIsland(chip.dataset.islandSelect ?? null);
        });
    });

    const selectRoute = (routeId: string | null): void => {
        if (!routeId) return;
        state.routeId = routeId;
        container.querySelectorAll<HTMLElement>("[data-route-select]").forEach((item) => {
            const active = item.dataset.routeSelect === routeId;
            item.classList.toggle("active", active);
            item.setAttribute("aria-selected", String(active));
        });
        container.querySelectorAll<HTMLElement>("[data-route-panel]").forEach((panel) => {
            panel.classList.toggle("hidden", panel.dataset.routePanel !== routeId);
        });
    };

    container.querySelectorAll<HTMLElement>("[data-route-select]").forEach((item) => {
        item.addEventListener("click", () => {
            selectRoute(item.dataset.routeSelect ?? null);
        });
    });

    container.querySelectorAll<HTMLInputElement>("[data-logistics-param]").forEach((input) => {
        input.addEventListener("change", () => {
            const param = input.dataset.logisticsParam;
            const value = Number(input.value);
            if (!param || !Number.isFinite(value)) return;
            const next = readLogisticsSettings();
            if (param === "detourFactor") next.detourFactor = Math.max(1, value);
            else if (param === "speedTilesPerMinute") next.speedTilesPerMinute = Math.max(1, value);
            else if (param === "portStopMinutes") next.portStopMinutes = Math.max(0, value);
            else return;
            const manager = SettingsManager.getInstance();
            manager.setSettingValue("logistics.detourFactor", next.detourFactor);
            manager.setSettingValue("logistics.speedTilesPerMinute", next.speedTilesPerMinute);
            manager.setSettingValue("logistics.portStopMinutes", next.portStopMinutes);
        });
    });

    container.querySelectorAll<HTMLElement>("[data-island-panel]").forEach((panel) => {
        const search = panel.querySelector<HTMLInputElement>(".island-search");
        const filterButtons = Array.from(panel.querySelectorAll<HTMLElement>("[data-island-filter]"));
        let filter: "all" | "shortage" | "surplus" | "balanced" = "all";

        const applyIslandFilters = (): void => {
            const term = (search?.value ?? "").trim().toLowerCase();
            let visible = 0;
            panel.querySelectorAll<HTMLTableRowElement>("tbody tr").forEach((row) => {
                const difference = Number(row.dataset.islandDifference ?? 0);
                const status = islandStatus(difference);
                const matchesFilter = filter === "all" || filter === status;
                const matchesSearch = !term || (row.dataset.islandSearch ?? "").includes(term);
                const show = matchesFilter && matchesSearch;
                row.classList.toggle("hidden", !show);
                if (show) visible += 1;
            });
            const empty = panel.querySelector<HTMLElement>(".island-empty");
            if (empty) empty.classList.toggle("hidden", visible > 0);
        };

        search?.addEventListener("input", applyIslandFilters);
        filterButtons.forEach((button) => {
            button.addEventListener("click", () => {
                const selected = button.dataset.islandFilter;
                if (selected !== "all" && selected !== "shortage" && selected !== "surplus" && selected !== "balanced") return;
                filter = selected;
                filterButtons.forEach((other) => {
                    const active = other.dataset.islandFilter === selected;
                    other.classList.toggle("active", active);
                    other.setAttribute("aria-pressed", String(active));
                });
                applyIslandFilters();
            });
        });
        applyIslandFilters();
    });

    container.querySelectorAll<HTMLElement>("[data-region-filter]").forEach((button) => {
        button.addEventListener("click", () => {
            const selected = button.dataset.regionFilter;
            if (!selected) return;
            state.region = selected;
            container.querySelectorAll<HTMLElement>("[data-region-filter]").forEach((other) => {
                const active = other.dataset.regionFilter === selected;
                other.classList.toggle("active", active);
                other.setAttribute("aria-selected", String(active));
            });
            container.querySelectorAll<HTMLElement>(".save-analysis-region-block").forEach((block) => {
                block.classList.toggle("hidden", block.dataset.region !== selected);
            });
            const islandChip = Array.from(container.querySelectorAll<HTMLElement>("[data-island-select]"))
                .find((chip) => chip.dataset.islandRegion === selected);
            selectIsland(islandChip?.dataset.islandSelect ?? null);
        });
    });

    const applyRequirementFilters = () => {
        const term = state.search.trim().toLowerCase();
        container.querySelectorAll<HTMLElement>(".save-analysis-region-block").forEach((block) => {
            const rows = Array.from(block.querySelectorAll<HTMLTableRowElement>("tbody tr"));
            let visible = 0;
            for (const row of rows) {
                const difference = Number(row.dataset.difference ?? 0);
                const matchesFilter =
                    state.filter === "all" ||
                    (state.filter === "shortage" && difference > 0) ||
                    (state.filter === "surplus" && difference < 0) ||
                    (state.filter === "balanced" && difference === 0);
                const haystack = `${(row.dataset.search ?? "").toLowerCase()} ${(row.textContent ?? "").toLowerCase()}`;
                const matchesSearch = !term || haystack.includes(term);
                const show = matchesFilter && matchesSearch;
                row.classList.toggle("hidden", !show);
                if (show) visible += 1;
            }
            const empty = block.querySelector<HTMLElement>(".requirement-empty");
            if (empty) empty.classList.toggle("hidden", visible > 0);
        });
    };

    const searchInput = container.querySelector<HTMLInputElement>("#requirement-search");
    searchInput?.addEventListener("input", () => {
        state.search = searchInput.value;
        applyRequirementFilters();
    });
    container.querySelectorAll<HTMLElement>("[data-requirement-filter]").forEach((button) => {
        button.addEventListener("click", () => {
            const selected = button.dataset.requirementFilter;
            if (selected !== "all" && selected !== "shortage" && selected !== "surplus" && selected !== "balanced") return;
            state.filter = selected;
            container.querySelectorAll<HTMLElement>("[data-requirement-filter]").forEach((other) => {
                const active = other.dataset.requirementFilter === selected;
                other.classList.toggle("active", active);
                other.setAttribute("aria-pressed", String(active));
            });
            applyRequirementFilters();
        });
    });
    applyRequirementFilters();

    const applySort = (sortKey: SortKey, direction: "asc" | "desc") => {
        const headers = Array.from(container.querySelectorAll<HTMLElement>(`[data-sort="${sortKey}"]`));
        container.querySelectorAll<HTMLElement>("[data-sort]").forEach((header) => {
            if (header.getAttribute("data-sort") !== sortKey) {
                header.setAttribute("aria-sort", "none");
                const indicator = header.querySelector<HTMLElement>(".sort-indicator");
                if (indicator) indicator.textContent = "↕";
            }
        });
        for (const header of headers) {
            header.setAttribute("aria-sort", direction === "asc" ? "ascending" : "descending");
            const indicator = header.querySelector<HTMLElement>(".sort-indicator");
            if (indicator) indicator.textContent = direction === "asc" ? "▲" : "▼";
        }
        for (const header of headers) {
            const table = header.closest("table");
            const tbody = table?.querySelector("tbody");
            if (!tbody) continue;
            const rows = Array.from(tbody.querySelectorAll<HTMLTableRowElement>("tr"));
            const compare = (a: HTMLTableRowElement, b: HTMLTableRowElement): number => {
                if (sortKey === "good") {
                    const valueA = a.dataset.good ?? "";
                    const valueB = b.dataset.good ?? "";
                    const result = valueA.localeCompare(valueB, getLanguage() === "zh" ? "zh-CN" : "en", {
                        numeric: true,
                        sensitivity: "base",
                    });
                    return direction === "asc" ? result : -result;
                }
                if (sortKey === "planned") {
                    const plannedA = Number(a.dataset.planned ?? 0);
                    const plannedB = Number(b.dataset.planned ?? 0);
                    const result = plannedA - plannedB;
                    return direction === "asc" ? result : -result;
                }
                const differenceA = Number(a.dataset.difference ?? 0);
                const differenceB = Number(b.dataset.difference ?? 0);
                const result = differenceA - differenceB;
                return direction === "asc" ? result : -result;
            };
            rows.sort(compare);
            for (const row of rows) tbody.appendChild(row);
        }
    };

    const sortColumn = (sortKey: SortKey) => {
        const headers = Array.from(container.querySelectorAll<HTMLElement>(`[data-sort="${sortKey}"]`));
        const current = headers[0]?.getAttribute("aria-sort") ?? "none";
        const direction: "asc" | "desc" = current === "ascending" ? "desc" : "asc";
        state.sort = { key: sortKey, direction };
        applySort(sortKey, direction);
    };

    container.querySelectorAll<HTMLElement>("[data-sort]").forEach((header) => {
        const rawKey = header.dataset.sort;
        const sortKey: SortKey = rawKey === "good" ? "good" : rawKey === "planned" ? "planned" : "difference";
        header.addEventListener("click", () => sortColumn(sortKey));
        header.addEventListener("keydown", (event) => {
            if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                sortColumn(sortKey);
            }
        });
    });

    if (state.sort) {
        applySort(state.sort.key, state.sort.direction);
    }
    applyRequirementFilters();
}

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
    let bindings: ProductivityBindings | null = null;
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

    const loadItemChoices = async (itemContainer: HTMLElement) => {
        try {
            const repository = GoodsRepository.getInstance();
            await repository.loadItemCompatibility();
            const activeGuids = new Set(activeSettingsItemGuids());
            const choices = new Map<string, { name: string; productivity: number }>();
            const itemGuids = new Set<string>();
            for (const chain of repository.getCompatibleItemChains()) {
                for (const item of chain.items) itemGuids.add(item.guid);
            }
            await Promise.all(Array.from(itemGuids).map(async (guid) => {
                const details = await repository.loadItemDetails(guid);
                if (!details.displayName) return;
                choices.set(guid, { name: details.displayName, productivity: Math.round(details.productivity * 100) });
            }));
            itemContainer.innerHTML = "";
            const sorted = Array.from(choices.entries()).sort((a, b) => a[1].name.localeCompare(b[1].name));
            for (const [guid, choice] of sorted) {
                const label = document.createElement("label");
                label.className = "productivity-item-choice";
                const checkbox = document.createElement("input");
                checkbox.type = "checkbox";
                checkbox.checked = activeGuids.has(guid);
                checkbox.dataset.itemGuid = guid;
                const text = document.createElement("span");
                text.textContent = `${itemLabel(choice.name)}${choice.productivity ? ` (+${choice.productivity}%)` : ""}`;
                label.appendChild(checkbox);
                label.appendChild(text);
                itemContainer.appendChild(label);
            }
        } catch (error) {
            console.warn("[SaveAnalysis] Failed to load specialist items", error);
        }
    };

    const readProductivityFromControls = (): ProductivitySettings => {
        const activeItemGuids: string[] = [];
        bindings?.itemContainer?.querySelectorAll<HTMLInputElement>("input[data-item-guid]").forEach((checkbox) => {
            if (checkbox.checked) activeItemGuids.push(checkbox.dataset.itemGuid ?? "");
        });
        return {
            aqueductEnabled: Boolean(bindings?.aqueductEnabled?.checked),
            fieldIrrigation: Boolean(bindings?.fieldIrrigation?.checked),
            aquaArborica: Boolean(bindings?.aquaArborica?.checked),
            hushing: Boolean(bindings?.hushing?.checked),
            activeItemGuids,
        };
    };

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
            const settings = readProductivityFromControls();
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

    const loadItemProductivityMap = async () => {
        const map = new Map<string, { productivity: number; targets: Set<string> }>();
        const repository = GoodsRepository.getInstance();
        await repository.loadItemCompatibility();
        const guids = new Set<string>();
        for (const chain of repository.getCompatibleItemChains()) {
            for (const item of chain.items) guids.add(item.guid);
        }
        await Promise.all(Array.from(guids).map(async (guid) => {
            map.set(guid, await repository.loadItemDetails(guid));
        }));
        return map;
    };

    SettingsManager.getInstance().onChange(() => {
        scheduleRecalc();
    });

    const updateAqueductDependencies = () => {
        const enabled = Boolean(bindings?.aqueductEnabled?.checked);
        for (const checkbox of [bindings?.fieldIrrigation, bindings?.aquaArborica, bindings?.hushing]) {
            if (!checkbox) continue;
            checkbox.disabled = !enabled;
            if (!enabled) checkbox.checked = false;
        }
    };

    function bindProductivity(): void {
        const panel = results.querySelector<HTMLElement>(".productivity-panel");
        if (!panel) return;
        const aqueductEnabled = panel.querySelector<HTMLInputElement>('[data-productivity-control="aqueduct-enabled"]');
        const fieldIrrigation = panel.querySelector<HTMLInputElement>('[data-productivity-control="field-irrigation"]');
        const aquaArborica = panel.querySelector<HTMLInputElement>('[data-productivity-control="aqua-arborica"]');
        const hushing = panel.querySelector<HTMLInputElement>('[data-productivity-control="hushing"]');
        const itemContainer = panel.querySelector<HTMLElement>('[data-productivity-control="items"]');
        bindings = { aqueductEnabled, fieldIrrigation, aquaArborica, hushing, itemContainer };

        const savedSettings = SettingsManager.getInstance().getConfig();
        const savedAqueductEnabled = Boolean(savedSettings["aqueduct.enabled"]);
        const savedField = savedAqueductEnabled && Boolean(savedSettings["aqueduct.fieldIrrigation"]);
        const savedArborica = savedAqueductEnabled && Boolean(savedSettings["aqueduct.aquaArborica"]);
        const savedHushing = savedAqueductEnabled && Boolean(savedSettings["aqueduct.hushing"]);
        if (aqueductEnabled) aqueductEnabled.checked = savedAqueductEnabled;
        if (fieldIrrigation) fieldIrrigation.checked = savedField;
        if (aquaArborica) aquaArborica.checked = savedArborica;
        if (hushing) hushing.checked = savedHushing;

        aqueductEnabled?.addEventListener("change", updateAqueductDependencies);
        updateAqueductDependencies();
        if (itemContainer) void loadItemChoices(itemContainer);

        for (const checkbox of [aqueductEnabled, fieldIrrigation, aquaArborica, hushing]) {
            checkbox?.addEventListener("change", () => {
                updateAqueductDependencies();
                setProductivitySettings(readProductivityFromControls());
                scheduleRecalc();
            });
        }
        itemContainer?.addEventListener("change", () => {
            setProductivitySettings(readProductivityFromControls());
            scheduleRecalc();
        });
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
