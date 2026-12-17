import type { RecipeListItem } from "../../types/RecipeList";
import type { Goods } from "../../types/Goods";
import { GoodsRepository } from "../GoodRepository";
import { ModifierRegistry } from "../ModifierRegistry";
import { Item } from "../modifier/Item";
import { SettingsManager } from "../SettingsManager";
import { formatDuration } from "../Utils";
import { t, tName } from "../i18n";
import type { BaseBuildingInfo, FuelInfo, ProductionChainViewConfig } from "./chainViewTypes";
import {
    buildBaseInputCards as buildBaseInputCardsTemplate,
    buildFuelCards as buildFuelCardsTemplate,
    buildMainMarkup,
    buildModifierToolbar as buildModifierToolbarTemplate,
    buildTimeBadge as buildTimeBadgeTemplate,
} from "./chainViewTemplates";
import { buildCostElement, buildCostElements as buildCostElementsList } from "./costElements";

export class ProductionChainView {    container: HTMLElement;
    goodsRepository: GoodsRepository;
    settingsManager: SettingsManager;
    modifierRegistry: ModifierRegistry;
    calculator: ProductionChainViewConfig['calculator'];
    graphRenderer: ProductionChainViewConfig['graphRenderer'];
    currentGood: RecipeListItem | null;
    sourceRecipe: Goods | null;
    currentRate: number;
    baseInputs: Map<string, Goods>;
    graphHost: HTMLElement | null;
    targetInput: HTMLInputElement | null;
    recommendButton: HTMLElement | null;
    buildingCostElement: HTMLElement | null;
    maintenanceElement: HTMLElement | null;
    onBack: (() => void) | null;

    constructor(config: ProductionChainViewConfig) {
        const { container, calculator, graphRenderer } = config;
        this.container = container;
        this.goodsRepository = GoodsRepository.getInstance()!;
        this.settingsManager = SettingsManager.getInstance();
        this.modifierRegistry = ModifierRegistry.getInstance();
        this.calculator = calculator;
        this.graphRenderer = graphRenderer;
        this.currentGood = null;
        this.sourceRecipe = null;
        this.currentRate = 1;
        this.baseInputs = new Map();
        this.graphHost = null;
        this.targetInput = null;
        this.recommendButton = null;
        this.buildingCostElement = null;
        this.maintenanceElement = null;
        this.onBack = null;
    }

    setBackHandler(handler: () => void): void {
        this.onBack = handler;
    }

    hasSelection(): boolean {
        return Boolean(this.currentGood && this.sourceRecipe);
    }

    showLoading(good: RecipeListItem): void {
        this.currentGood = good;
        this.container.classList.remove('hidden');
        this.container.innerHTML = `
            <div class="calculator-header">
                <button type="button" class="back-button" data-action="back">&larr;</button>
                <h3>${t('Production Chain: {name}', { name: tName(good.displayName) })}</h3>
            </div>
            <div class="calculator-content">
                <p>${t('Loading production data for')} <strong>${tName(good.displayName)}</strong>...</p>
            </div>
        `;
        this.bindBackButton();
    }

    async showChain(good: RecipeListItem, recipe: Goods, options: { preserveRate?: boolean } = {}): Promise<void> {
        this.currentGood = good;
        if (!options.preserveRate || !this.sourceRecipe) {
            this.sourceRecipe = this.calculator.cloneRecipe(recipe);
        }
        await this.renderFromSource({ preserveRate: Boolean(options.preserveRate) });
    }

    async refresh(): Promise<void> {
        if (!this.hasSelection()) return;
        await this.renderFromSource({ preserveRate: true });
    }

    async renderFromSource(options: { preserveRate: boolean }): Promise<void> {
        if (!this.sourceRecipe || !this.currentGood) return;
        if (!options.preserveRate) {
            this.currentRate = 1;
        }
        Item.setActiveChain(this.currentGood.id);
        const recipe = this.calculator.cloneRecipe(this.sourceRecipe);
        this.baseInputs = this.calculator.collectBaseInputs(recipe);
        this.container.classList.remove('hidden');
        this.container.innerHTML = this.buildMarkup(this.currentGood);
        this.graphHost = this.container.querySelector('[data-role="graph-host"]') as HTMLElement | null;
        this.targetInput = this.container.querySelector('#target-rate') as HTMLInputElement | null;
        this.recommendButton = this.container.querySelector('#recommend-ratio-btn') as HTMLElement | null;
        this.buildingCostElement = this.container.querySelector('#total-building-cost') as HTMLElement | null;
        this.maintenanceElement = this.container.querySelector('#total-maintenance') as HTMLElement | null;
        this.bindBackButton();
        this.bindControls(recipe);
        if (this.graphHost) {
            await this.graphRenderer.attach(this.graphHost, this.currentGood.id);
        }
        this.updateCalculations(recipe);
    }

    applySettingsToCurrentView(): void {
        if (!this.sourceRecipe || !this.currentGood) return;
        this.syncModifierControlState();
        const recipe = this.calculator.cloneRecipe(this.sourceRecipe);
        this.baseInputs = this.calculator.collectBaseInputs(recipe);
        this.updateCalculations(recipe);
        this.updateTimeBadges(recipe);
    }

    bindBackButton(): void {
        const backButton = this.container.querySelector('[data-action="back"]') as HTMLElement;
        backButton?.addEventListener('click', () => this.onBack?.());
    }

    bindControls(recipe: Goods): void {
        if (this.targetInput) {
            this.targetInput.value = (this.currentRate ?? 1).toString();
            this.targetInput.addEventListener('input', () => {
                const value = parseFloat(this.targetInput!.value);
                this.currentRate = Number.isFinite(value) && value >= 0 ? value : 0;
                this.updateCalculations(recipe);
            });
        }
        this.recommendButton?.addEventListener('click', () => {
            const recommended = this.calculator.findRecommendedRate(recipe);
            this.currentRate = recommended;
            if (this.targetInput) {
                this.targetInput.value = recommended.toFixed(2);
            }
            this.updateCalculations(recipe);
        });

        this.container.querySelectorAll('[data-setting-key]').forEach((node) => {
            node.addEventListener('click', () => {
                const button = node as HTMLButtonElement;
                const key = button.dataset.settingKey;
                const requires = button.dataset.settingRequires;
                if (!key) return;
                if (requires && !this.settingsManager.getSetting(requires)) return;
                this.settingsManager.toggleSetting(key);
            });
        });

        this.container.querySelectorAll('[data-setting-num-key]').forEach((node) => {
            node.addEventListener('input', () => {
                const input = node as HTMLInputElement;
                const key = input.dataset.settingNumKey;
                const requires = input.dataset.settingRequires;
                if (!key) return;
                if (requires && !this.settingsManager.getSetting(requires)) return;
                const val = parseFloat(input.value);
                if (Number.isFinite(val)) this.settingsManager.setSettingValue(key, val);
            });
        });

        this.container.querySelectorAll('[data-setting-select-key]').forEach((node) => {
            node.addEventListener('change', () => {
                const select = node as HTMLSelectElement;
                const key = select.dataset.settingSelectKey;
                const requires = select.dataset.settingRequires;
                if (!key) return;
                if (requires && !this.settingsManager.getSetting(requires)) return;
                this.settingsManager.setSettingValue(key, select.value);
            });
        });
    }

    buildMarkup(good: RecipeListItem): string {
        return buildMainMarkup(good, this.currentRate, this.buildModifierToolbar());
    }

    buildBaseInputCards(baseInputs: Map<string, Goods> = new Map()): string {
        return buildBaseInputCardsTemplate(baseInputs, this.goodsRepository.getGoodsList(), this.calculator);
    }

    buildFuelCards(fuelList: FuelInfo[] = []): string {
        return buildFuelCardsTemplate(fuelList, this.goodsRepository.getGoodsList());
    }

    buildTimeBadge(node: Goods | BaseBuildingInfo | { time?: number }, nodeId?: string): string {
        return buildTimeBadgeTemplate(node, nodeId, this.calculator);
    }

    buildModifierToolbar(): string {
        return buildModifierToolbarTemplate(this.modifierRegistry, this.settingsManager);
    }

    updateCalculations(recipe: Goods): void {
        if (!recipe) return;
        const rate = typeof this.currentRate === 'number' ? this.currentRate : 1;
        const workingRecipe = this.calculator.cloneRecipe(recipe);
        const allBuildings = this.calculator.collectAllBuildings(workingRecipe, rate, {});
        this.updateBuildingCounts(allBuildings);
        this.updateCostSummary(allBuildings);
        this.graphRenderer.render(recipe, allBuildings);
    }

    updateBuildingCounts(allBuildings: Record<string, number> = {}): void {
        Object.entries(allBuildings).forEach(([goodId, buildings]) => {
            if (goodId === '_metadata') return;
            const target = this.container.querySelector(`[data-building-count="${goodId}"]`) as HTMLElement | null;
            if (target) {
                target.textContent = `${(buildings || 0).toFixed(2)}x`;
            }
        });
    }

    updateCostSummary(allBuildings: Record<string, number>): void {
        if (!this.buildingCostElement || !this.maintenanceElement) return;
        const totals = this.calculator.calculateTotals(allBuildings);
        this.buildingCostElement.replaceChildren(...this.buildCostElements(totals.buildingCost));

        const maintenanceElements = this.buildCostElements(totals.maintenance);
        const metadata = (allBuildings as Record<string, unknown>)['_metadata'] as Record<string, Goods> | undefined;
        const charcoalFuelBuildings = metadata
            ? Object.values(metadata).reduce((sum, node) => {
                if (!node?.id) return sum;
                const nodeCharcoal = this.calculator
                    .calculateFuelBuildings(node, allBuildings)
                    .filter((fuel) => fuel.id === 'charcoal')
                    .reduce((nodeSum, fuel) => nodeSum + fuel.count, 0);
                return sum + nodeCharcoal;
            }, 0)
            : 0;

        if (charcoalFuelBuildings > 0) {
            maintenanceElements.push(buildCostElement('charcoal', `${charcoalFuelBuildings.toFixed(2)}x`, t('Coal')));
        }

        this.maintenanceElement.replaceChildren(...maintenanceElements);
    }

    private syncModifierControlState(): void {
        this.container.querySelectorAll('[data-setting-key]').forEach((node) => {
            const button = node as HTMLButtonElement;
            const key = button.dataset.settingKey;
            const requires = button.dataset.settingRequires;
            if (!key) return;
            const active = this.settingsManager.getSetting(key);
            const unlocked = !requires || this.settingsManager.getSetting(requires);
            button.classList.toggle('active', active);
            button.classList.toggle('locked', !unlocked);
            button.setAttribute('aria-pressed', String(active));
        });

        this.container.querySelectorAll('[data-setting-num-key]').forEach((node) => {
            const input = node as HTMLInputElement;
            const key = input.dataset.settingNumKey;
            const requires = input.dataset.settingRequires;
            if (!key) return;

            const unlocked = !requires || this.settingsManager.getSetting(requires);
            const currentVal = this.settingsManager.getSettingRaw(key);
            if (typeof currentVal === 'number' || typeof currentVal === 'string') {
                input.value = String(currentVal);
            }
            input.disabled = !unlocked;
            input.closest('.modifier-num-input-label')?.classList.toggle('locked', !unlocked);
        });

        this.container.querySelectorAll('[data-setting-select-key]').forEach((node) => {
            const select = node as HTMLSelectElement;
            const key = select.dataset.settingSelectKey;
            const requires = select.dataset.settingRequires;
            if (!key) return;

            const unlocked = !requires || this.settingsManager.getSetting(requires);
            const currentVal = this.settingsManager.getSettingRaw(key);
            if (typeof currentVal === 'string') {
                select.value = currentVal;
            }
            select.disabled = !unlocked;
            select.closest('.modifier-select-label')?.classList.toggle('locked', !unlocked);
        });
    }

    private updateTimeBadges(recipe: Goods): void {
        this.container.querySelectorAll<HTMLElement>('.production-card-time[data-time-node-id]').forEach((badge) => {
            const nodeId = badge.dataset.timeNodeId;
            if (!nodeId) return;

            const node = (recipe.id === nodeId ? recipe : this.baseInputs.get(nodeId)) as Goods | undefined;
            if (!node?.time) return;

            const baseTime = node.time;
            const adjusted = this.calculator.getAdjustedTime(node);
            const boosted = Math.abs(adjusted - baseTime) > 0.01;

            badge.title = boosted ? t('Base {time}', { time: formatDuration(baseTime) }) : t('No active boost');
            badge.innerHTML = `
                ${formatDuration(adjusted)}
                ${boosted ? `<div class="boosted-indicator">${t('Boosted')}</div>` : ''}
            `;
        });
    }

    buildCostElements(costs: Record<string, number> = {}): HTMLElement[] {
        return buildCostElementsList(costs);
    }

    showBasicInfo(good: RecipeListItem): void {
        this.currentGood = good;
        this.sourceRecipe = null;
        this.container.classList.remove('hidden');
        this.container.innerHTML = `
            <div class="calculator-header">
                <button class="back-button" type="button" data-action="back" aria-label="${t('Back to list')}">&larr;</button>
                <h3>${tName(good.displayName)}</h3>
            </div>
            <div class="calculator-content">
                <div class="production-info">
                    <p><strong>${t('ID:')}</strong> ${good.id}</p>
                    <p><strong>${t('Icon:')}</strong> ${good.icon}</p>
                </div>
                <p class="info-note">${t('No detailed production data available for this good.')}</p>
            </div>
        `;
        this.bindBackButton();
    }
}
