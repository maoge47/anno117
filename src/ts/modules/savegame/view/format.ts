import { getLanguage, t, tName } from "../../i18n";
import type { PopulationRow } from "../saveAnalysis";

const REGION_DISPLAY: Record<string, string> = {
    Roman: "Latium",
    Celtic: "Albion",
    Egyptian: "Aegyptus",
    Unknown: "Unknown",
};

export function escapeHtml(value: unknown): string {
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

export function formatNumber(value: number, digits = 0): string {
    return value.toLocaleString(numberLocale(), {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
    });
}

export function formatDifference(value: number, digits = 0): string {
    if (value > 0) return `+${formatNumber(value, digits)}`;
    if (value < 0) return `-${formatNumber(Math.abs(value), digits)}`;
    return formatNumber(0, digits);
}

export function countLabel(count: number, singular: string, plural: string): string {
    return t(count === 1 ? singular : plural, { count: formatNumber(count) });
}

export function regionLabel(region: string): string {
    return t(REGION_DISPLAY[region] ?? region);
}

export function localizedName(nameEn: string, nameZh: string): string {
    return getLanguage() === "zh" ? nameZh : nameEn;
}

export function classLabel(row: PopulationRow): string {
    return localizedName(row.nameEn, row.nameZh);
}

export function buildingLabel(row: { buildingNameEn: string; buildingNameZh: string }): string {
    return localizedName(row.buildingNameEn, row.buildingNameZh);
}

export function productLabel(name: string): string {
    return getLanguage() === "zh" ? tName(t(name)) : name;
}

export function itemLabel(name: string): string {
    return getLanguage() === "zh" ? tName(name) : name;
}

export function routeName(row: { id: number; name: string }): string {
    return row.name || t("Route {id}", { id: formatNumber(row.id) });
}

export function legRouteLabel(leg: { routeId: number; routeName: string }): string {
    return leg.routeName || t("Route {id}", { id: formatNumber(leg.routeId) });
}
