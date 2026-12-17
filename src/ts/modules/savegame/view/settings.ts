import { SettingsManager } from "../../SettingsManager";
import { DEFAULT_LOGISTICS_SETTINGS } from "../saveAnalysis";
import type { LogisticsSettings, ProductivitySettings } from "../saveAnalysis";

export function activeSettingsItemGuids(): string[] {
    const settings = SettingsManager.getInstance().getConfig();
    const activeItemGuids: string[] = [];
    for (const [key, value] of Object.entries(settings)) {
        if (value !== true || !key.startsWith("item.chain.")) continue;
        const match = /^item\.chain\..+\.item\.(.+)$/.exec(key);
        if (match?.[1]) activeItemGuids.push(match[1]);
    }
    return activeItemGuids;
}

export function readLogisticsSettings(): LogisticsSettings {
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

export function readProductivitySettings(): ProductivitySettings {
    const settings = SettingsManager.getInstance().getConfig();
    return {
        aqueductEnabled: Boolean(settings["aqueduct.enabled"]),
        fieldIrrigation: Boolean(settings["aqueduct.fieldIrrigation"]),
        aquaArborica: Boolean(settings["aqueduct.aquaArborica"]),
        hushing: Boolean(settings["aqueduct.hushing"]),
        activeItemGuids: activeSettingsItemGuids(),
    };
}

export function setProductivitySettings(settings: ProductivitySettings): void {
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
