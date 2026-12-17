import { t } from "../../i18n";
import { GoodsRepository } from "../../GoodRepository";
import { SettingsManager } from "../../SettingsManager";
import { escapeHtml, itemLabel } from "./format";
import { activeSettingsItemGuids, setProductivitySettings } from "./settings";
import type { ProductivitySettings } from "../saveAnalysis";

export interface ProductivityBindings {
    aqueductEnabled: HTMLInputElement | null;
    fieldIrrigation: HTMLInputElement | null;
    aquaArborica: HTMLInputElement | null;
    hushing: HTMLInputElement | null;
    itemContainer: HTMLElement | null;
}

export function productivityPanelMarkup(): string {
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

export async function loadItemChoices(itemContainer: HTMLElement): Promise<void> {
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
}

function readProductivityFromControls(bindings: ProductivityBindings | null): ProductivitySettings {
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
}

export async function loadItemProductivityMap(): Promise<Map<string, { productivity: number; targets: Set<string> }>> {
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
}

function updateAqueductDependencies(bindings: ProductivityBindings | null): void {
    const enabled = Boolean(bindings?.aqueductEnabled?.checked);
    for (const checkbox of [bindings?.fieldIrrigation, bindings?.aquaArborica, bindings?.hushing]) {
        if (!checkbox) continue;
        checkbox.disabled = !enabled;
        if (!enabled) checkbox.checked = false;
    }
}

export interface ProductivityPanelBinding {
    read(): ProductivitySettings;
}

/**
 * Bind the productivity controls inside the rendered panel and return a reader
 * for the current control values.
 */
export function bindProductivityPanel(panel: HTMLElement, scheduleRecalc: () => void): ProductivityPanelBinding {
    const aqueductEnabled = panel.querySelector<HTMLInputElement>('[data-productivity-control="aqueduct-enabled"]');
    const fieldIrrigation = panel.querySelector<HTMLInputElement>('[data-productivity-control="field-irrigation"]');
    const aquaArborica = panel.querySelector<HTMLInputElement>('[data-productivity-control="aqua-arborica"]');
    const hushing = panel.querySelector<HTMLInputElement>('[data-productivity-control="hushing"]');
    const itemContainer = panel.querySelector<HTMLElement>('[data-productivity-control="items"]');
    const bindings: ProductivityBindings = { aqueductEnabled, fieldIrrigation, aquaArborica, hushing, itemContainer };

    const savedSettings = SettingsManager.getInstance().getConfig();
    const savedAqueductEnabled = Boolean(savedSettings["aqueduct.enabled"]);
    const savedField = savedAqueductEnabled && Boolean(savedSettings["aqueduct.fieldIrrigation"]);
    const savedArborica = savedAqueductEnabled && Boolean(savedSettings["aqueduct.aquaArborica"]);
    const savedHushing = savedAqueductEnabled && Boolean(savedSettings["aqueduct.hushing"]);
    if (aqueductEnabled) aqueductEnabled.checked = savedAqueductEnabled;
    if (fieldIrrigation) fieldIrrigation.checked = savedField;
    if (aquaArborica) aquaArborica.checked = savedArborica;
    if (hushing) hushing.checked = savedHushing;

    aqueductEnabled?.addEventListener("change", () => updateAqueductDependencies(bindings));
    updateAqueductDependencies(bindings);
    if (itemContainer) void loadItemChoices(itemContainer);

    for (const checkbox of [aqueductEnabled, fieldIrrigation, aquaArborica, hushing]) {
        checkbox?.addEventListener("change", () => {
            updateAqueductDependencies(bindings);
            setProductivitySettings(readProductivityFromControls(bindings));
            scheduleRecalc();
        });
    }
    itemContainer?.addEventListener("change", () => {
        setProductivitySettings(readProductivityFromControls(bindings));
        scheduleRecalc();
    });

    return {
        read: () => readProductivityFromControls(bindings),
    };
}
