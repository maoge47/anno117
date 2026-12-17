import { t } from "../../../i18n";
import { countLabel, escapeHtml, formatNumber, localizedName, regionLabel, routeName } from "../format";
import type { RouteAuditIssue, RouteAuditRow, RouteAuditShip } from "../../routeAudit";
import type { SaveAnalysisResult } from "../../saveAnalysis";
import type { AnalysisViewState } from "../viewState";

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

export function renderRoutesSection(result: SaveAnalysisResult, state: AnalysisViewState): string {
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
