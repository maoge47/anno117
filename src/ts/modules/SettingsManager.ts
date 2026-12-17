export type SettingsSnapshot = Record<string, boolean | number | string>;

type ConfigChangeListener = (config: SettingsSnapshot) => void;

/**
 * Handles persistence and change notification for calculator settings.
 * Singleton — always access via SettingsManager.getInstance().
 */
export class SettingsManager {
    private static _instance: SettingsManager | null = null;

    public static getInstance(): SettingsManager {
        if (!SettingsManager._instance) {
            SettingsManager._instance = new SettingsManager();
        }
        return SettingsManager._instance;
    }

    private readonly storageKey: string;
    private config: SettingsSnapshot;
    private listeners: Set<ConfigChangeListener>;

    private constructor(storageKey = 'anno117_calculator_settings') {
        this.storageKey = storageKey;
        this.config = {};
        this.listeners = new Set();
    }

    init(): void {
        this.loadFromStorage();
        this.notify();
    }

    onChange(callback: ConfigChangeListener): () => void {
        this.listeners.add(callback);
        return () => this.listeners.delete(callback);
    }

    getConfig(): SettingsSnapshot {
        return { ...this.config };
    }

    getSetting(key: string): boolean {
        return Boolean(this.config[key]);
    }

    getSettingRaw(key: string): boolean | number | string {
        return this.config[key] ?? false;
    }

    setSetting(key: string, value: boolean): void {
        this.setSettingValue(key, value);
    }

    setSettingValue(key: string, value: boolean | number | string): void {
        if (this.config[key] === value) return;
        this.config[key] = value;
        this.persist();
        this.notify();
    }

    toggleSetting(key: string): void {
        this.setSetting(key, !this.getSetting(key));
    }

    private loadFromStorage(): void {
        try {
            const saved = localStorage.getItem(this.storageKey);
            if (!saved) return;
            const parsed = JSON.parse(saved) as Record<string, unknown>;
            this.config = this.migrateLegacyConfig(parsed);
        } catch (error) {
            console.error('[Settings] Failed to parse stored settings', error);
            this.config = {};
        }
    }

    private migrateLegacyConfig(raw: Record<string, unknown>): SettingsSnapshot {
        const normalized: SettingsSnapshot = {};
        for (const [key, value] of Object.entries(raw)) {
            if (typeof value === 'boolean' || typeof value === 'number' || typeof value === 'string') {
                normalized[key] = value;
            }
        }

        const enabled = this.readBoolean(raw, 'aqueduct.enabled', 'aqueductsEnabled');
        const field = this.readBoolean(raw, 'aqueduct.fieldIrrigation', 'fieldIrrigation');
        const arborica = this.readBoolean(raw, 'aqueduct.aquaArborica', 'aquaArborica');
        const hushing = this.readBoolean(raw, 'aqueduct.hushing', 'hushing');

        normalized['aqueduct.enabled'] = enabled;
        normalized['aqueduct.fieldIrrigation'] = field;
        normalized['aqueduct.aquaArborica'] = arborica;
        normalized['aqueduct.hushing'] = hushing;

        return normalized;
    }

    private readBoolean(source: Record<string, unknown>, key: string, fallbackKey?: string): boolean {
        if (typeof source[key] === 'boolean') return Boolean(source[key]);
        if (fallbackKey && typeof source[fallbackKey] === 'boolean') return Boolean(source[fallbackKey]);
        return false;
    }

    private persist(): void {
        try {
            localStorage.setItem(this.storageKey, JSON.stringify(this.config));
        } catch (error) {
            console.error('[Settings] Failed to persist settings', error);
        }
    }

    private notify(): void {
        const snapshot = this.getConfig();
        this.listeners.forEach((listener) => listener(snapshot));
    }
}
