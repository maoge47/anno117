import { t } from "../../i18n";
import type { ArrivalAlert, LinkageStatus } from "../linkage";

export const ISLAND_BALANCE_EPSILON = 0.005;

export function islandStatus(balance: number): "shortage" | "surplus" | "balanced" {
    if (balance < -ISLAND_BALANCE_EPSILON) return "shortage";
    if (balance > ISLAND_BALANCE_EPSILON) return "surplus";
    return "balanced";
}

export function linkageStatusClass(status: LinkageStatus): string {
    switch (status) {
        case "covered": return "surplus";
        case "insufficient":
        case "uncovered": return "shortage";
        case "sourceShort": return "warning";
    }
}

export function linkageStatusLabel(status: LinkageStatus): string {
    switch (status) {
        case "covered": return t("Covered");
        case "insufficient": return t("Capacity short");
        case "uncovered": return t("Uncovered");
        case "sourceShort": return t("Source short");
        default: return t("Unknown");
    }
}

export function alertStatusClass(status: ArrivalAlert["status"]): string {
    switch (status) {
        case "shortage": return "shortage";
        case "overflow": return "warning";
        case "normal": return "surplus";
    }
}

export function alertStatusLabel(status: ArrivalAlert["status"]): string {
    switch (status) {
        case "shortage": return t("Shortage risk");
        case "overflow": return t("Overflow risk");
        case "normal": return t("Normal");
        default: return t("Unknown");
    }
}
