import type { RecipeListItem } from "../../types/RecipeList";
import type { Goods } from "../../types/Goods";
import { ModifierRegistry } from "../ModifierRegistry";
import { SettingsManager } from "../SettingsManager";
import { formatDuration } from "../Utils";
import { t, tName } from "../i18n";
import type { BaseBuildingInfo, FuelInfo } from "./chainViewTypes";

export interface TimeCalculator {
    getAdjustedTime(node: Goods): number;
}

export function buildMainMarkup(good: RecipeListItem, currentRate: number, modifierToolbar: string): string {
    return `
        <div class="calculator-header">
            <button class="back-button" type="button" data-action="back" aria-label="${t('Back to list')}">&larr;</button>
            <h3>${t('Production Chain: {name}', { name: tName(good.displayName) })}</h3>
        </div>
        <div class="calculator-content two-column">
            <div class="production-column">
                <div class="production-command-deck">
                    <div class="production-rate-inline">
                        <label for="target-rate">${t('Output / min')}</label>
                        <input id="target-rate" type="number" min="0" step="0.5" value="${currentRate ?? 1}" />
                        <button id="recommend-ratio-btn" type="button" class="recommend-button">${t('Auto Ratio')}</button>
                    </div>
                    ${modifierToolbar}
                </div>
            </div>
            <div class="graph-column">
                <div class="production-graph">
                    <h4>${t('Dependency Graph')}</h4>
                    <div class="graph-host" data-role="graph-host"></div>
                </div>
                <div class="cost-summary">
                    <div class="cost-item">
                        <strong>${t('Building Cost:')}</strong>
                        <span id="total-building-cost">-</span>
                    </div>
                    <div class="cost-item">
                        <strong>${t('Maintenance:')}</strong>
                        <span id="total-maintenance">-</span>
                    </div>
                </div>
            </div>
        </div>
    `;
}

export function buildTimeBadge(
    node: Goods | BaseBuildingInfo | { time?: number },
    nodeId: string | undefined,
    calculator: TimeCalculator,
): string {
    const time = (node as any).time;
    if (!time) {
        return '';
    }
    const baseTime = time;
    const adjusted = (node as Goods).time ? calculator.getAdjustedTime(node as Goods) : baseTime;
    const boosted = Math.abs(adjusted - baseTime) > 0.01;
    const dataNode = nodeId ? ` data-time-node-id="${nodeId}"` : '';
    return `
        <div class="production-card-time"${dataNode} title="${boosted ? t('Base {time}', { time: formatDuration(baseTime) }) : t('No active boost')}">
            ${formatDuration(adjusted)}
            ${boosted ? `<div class="boosted-indicator">${t('Boosted')}</div>` : ''}
        </div>
    `;
}

export function buildBaseInputCards(
    baseInputs: Map<string, Goods> = new Map(),
    goodsList: RecipeListItem[],
    calculator: TimeCalculator,
): string {
    const cards: string[] = [];
    baseInputs.forEach((input, id) => {
        const goodsListEntry = goodsList.find((g: RecipeListItem) => g.id === id);
        const displayName = tName(goodsListEntry?.displayName || input.name || id);
        const icon = goodsListEntry?.icon || input.id || id;
        const time = buildTimeBadge(input, id, calculator);
        cards.push(`
            <div class="production-card" data-input-id="${id}">
                <div class="production-card-icon">
                    <img src="./assets/icons/${icon}.png" alt="${displayName}" onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';" />
                    <div class="icon-placeholder" style="display:none;">${icon.substring(0, 2).toUpperCase()}</div>
                </div>
                <div class="production-card-name">${displayName}</div>
                ${time}
                <div class="production-card-count" data-building-count="${id}">0.00x</div>
            </div>
        `);
    });

    const content = cards.length
        ? cards.join('')
        : `<p class="production-empty-note">${t('No direct base input required.')}</p>`;

    return `
        <div class="production-info production-info-compact">
            <h4>${t('Inputs')}</h4>
            <div class="production-grid compact-grid">
                ${content}
            </div>
        </div>
    `;
}

export function buildFuelCards(fuelList: FuelInfo[] = [], goodsList: RecipeListItem[]): string {
    const cards = fuelList.map((fuel) => {
        const goodsListEntry = goodsList.find((g: RecipeListItem) => g.id === fuel.id);
        const displayName = tName(goodsListEntry?.displayName || fuel.id);
        const icon = goodsListEntry?.icon || fuel.id;
        const burnLabel = fuel.burning_time ? `<div class="production-card-time">${formatDuration(fuel.burning_time)}</div>` : '';
        return `
            <div class="production-card">
                <div class="production-card-icon">
                    <img src="./assets/icons/${icon}.png" alt="${displayName}" onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';" />
                    <div class="icon-placeholder" style="display:none;">${icon.substring(0, 2).toUpperCase()}</div>
                </div>
                <div class="production-card-name">${displayName}</div>
                ${burnLabel}
                <div class="production-card-count" data-fuel-building-count="${fuel.id}">0.00x</div>
            </div>
        `;
    });

    const content = cards.length
        ? cards.join('')
        : `<p class="production-empty-note">${t('No fuel dependency.')}</p>`;

    return `
        <div class="production-info production-info-compact">
            <h4>${t('Fuel')}</h4>
            <div class="production-grid compact-grid">
                ${content}
            </div>
        </div>
    `;
}

export function buildModifierToolbar(registry: ModifierRegistry, settingsManager: SettingsManager): string {
    const cards: string[] = [];

    registry.getDefinitions().forEach((modifier) => {
        const toggles = (modifier.toggles ?? []).map((toggle) => {
            const active = settingsManager.getSetting(toggle.key);
            const requiredKey = toggle.requires || '';
            const unlocked = !requiredKey || settingsManager.getSetting(requiredKey);
            const classes = [
                'modifier-toggle-btn',
                active ? 'active' : '',
                unlocked ? '' : 'locked',
            ].filter(Boolean).join(' ');
            return `
                <button
                    type="button"
                    class="${classes}"
                    data-setting-key="${toggle.key}"
                    data-setting-requires="${requiredKey}"
                    aria-label="${t(toggle.label)}"
                    aria-pressed="${active}"
                    data-tooltip="${t(toggle.label)}: ${t(toggle.description)}">
                    <img src="./assets/icons/${toggle.icon}" alt="" aria-hidden="true" />
                    <span>${t(toggle.label)}</span>
                </button>
            `;
        }).join('');

        const numInputs = (modifier.numInputs ?? []).map((numInput) => {
            const requiredKey = numInput.requires || '';
            const unlocked = !requiredKey || settingsManager.getSetting(requiredKey);
            const currentVal = settingsManager.getSettingRaw(numInput.key) ?? numInput.defaultValue ?? 0;
            const minAttr = numInput.min !== undefined ? `min="${numInput.min}"` : '';
            const maxAttr = numInput.max !== undefined ? `max="${numInput.max}"` : '';
            const stepAttr = numInput.step !== undefined ? `step="${numInput.step}"` : '';
            return `
                <label class="modifier-num-input-label ${unlocked ? '' : 'locked'}"
                       data-tooltip="${t(numInput.label)}: ${t(numInput.description)}">
                    <img src="./assets/icons/${numInput.icon}" alt="" aria-hidden="true" />
                    <span>${t(numInput.label)}</span>
                    <input type="number" class="modifier-num-input"
                           ${minAttr} ${maxAttr} ${stepAttr}
                           value="${currentVal}"
                           data-setting-num-key="${numInput.key}"
                           data-setting-requires="${requiredKey}"
                           ${unlocked ? '' : 'disabled'} />
                </label>
            `;
        }).join('');

        const selects = (modifier.selects ?? []).map((select) => {
            const requiredKey = select.requires || '';
            const unlocked = !requiredKey || settingsManager.getSetting(requiredKey);
            const currentVal = settingsManager.getSettingRaw(select.key) ?? select.defaultValue ?? '';
            const options = select.options.map((opt) =>
                `<option value="${opt.value}" ${currentVal === opt.value ? 'selected' : ''}>${t(opt.label)}</option>`
            ).join('');
            return `
                <label class="modifier-select-label ${unlocked ? '' : 'locked'}"
                       data-tooltip="${t(select.label)}: ${t(select.description)}">
                    <img src="./assets/icons/${select.icon}" alt="" aria-hidden="true" />
                    <span>${t(select.label)}</span>
                    <select class="modifier-select"
                            data-setting-select-key="${select.key}"
                            data-setting-requires="${requiredKey}"
                            ${unlocked ? '' : 'disabled'}>
                        ${options}
                    </select>
                </label>
            `;
        }).join('');

        const hasControls = toggles || numInputs || selects;
        if (!hasControls) return;

        cards.push(`
            <div class="modifier-toolbar-group compact">
                <span class="modifier-toolbar-label">${t('{name} Settings', { name: t(modifier.label) })}</span>
                <div class="modifier-toggle-row">
                    ${toggles}
                    ${numInputs}
                    ${selects}
                </div>
            </div>
        `);
    });

    if (!cards.length) {
        return `
            <section class="aqueduct-settings-panel">
                <h4>${t('Modifier Settings')}</h4>
                <p>${t('Apply productivity boosts to improve efficiency.')}</p>
                <div class="modifier-toolbar-empty">
                    ${t('No modifier settings registered.')}
                </div>
            </section>
        `;
    }

    return `
        <section class="aqueduct-settings-panel">
            <h4>${t('Modifier Settings')}</h4>
            <p>${t('Apply productivity boosts to improve efficiency.')}</p>
            <div class="production-modifier-inline">
                ${cards.join('')}
            </div>
        </section>
    `;
}
