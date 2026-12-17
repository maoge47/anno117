import { t } from "./i18n";

export interface SkinDefinition {
    id: string;
    /** i18n key, also used as the English display name */
    nameKey: string;
    /** [page background, surface, primary] used for preview swatches */
    swatches: [string, string, string];
}

export const SKIN_STORAGE_KEY = "anno117_skin";
export const DEFAULT_SKIN_ID = "roman";

export const SKINS: SkinDefinition[] = [
    { id: "roman", nameKey: "Roman Wine", swatches: ["#d4b89b", "#ffe9de", "#5f032e"] },
    { id: "olive", nameKey: "Olive Grove", swatches: ["#cdc7a6", "#f7f2df", "#4a5a2a"] },
    { id: "mare", nameKey: "Mare Nostrum", swatches: ["#b7c9d8", "#f0f6fb", "#14416b"] },
    { id: "purple", nameKey: "Imperial Purple", swatches: ["#c9bcd2", "#f6f0fa", "#4b2168"] },
    { id: "marble", nameKey: "Marble Hall", swatches: ["#dedad2", "#fbfaf7", "#2f4858"] },
    { id: "nocturne", nameKey: "Nocturne Gold", swatches: ["#1b1a22", "#272531", "#e0b25c"] },
];

function isKnownSkin(id: string | null | undefined): id is string {
    return !!id && SKINS.some((skin) => skin.id === id);
}

export function getSkin(id: string): SkinDefinition {
    return SKINS.find((skin) => skin.id === id) ?? SKINS[0]!;
}

export function readStoredSkin(): string {
    try {
        const stored = localStorage.getItem(SKIN_STORAGE_KEY);
        if (isKnownSkin(stored)) return stored;
    } catch {
        // ignore storage errors
    }
    return DEFAULT_SKIN_ID;
}

function swatchesHtml(swatches: [string, string, string]): string {
    return `<span class="skin-swatches" aria-hidden="true">${swatches
        .map((color) => `<i style="background:${color}"></i>`)
        .join("")}</span>`;
}

export function applySkin(id: string): void {
    const skin = getSkin(id);
    document.documentElement.dataset.skin = skin.id;
    try {
        localStorage.setItem(SKIN_STORAGE_KEY, skin.id);
    } catch {
        // ignore storage errors
    }
}

/**
 * Applies the saved skin and mounts the skin picker into #skin-picker-root.
 * The picker is optional — pages without the mount point still get the skin applied.
 */
export function initSkins(): void {
    const currentId = readStoredSkin();
    document.documentElement.dataset.skin = currentId;

    const root = document.getElementById("skin-picker-root");
    if (!root) return;

    const current = getSkin(currentId);
    const details = document.createElement("details");
    details.className = "skin-picker";
    details.id = "skin-picker";
    details.innerHTML = `
        <summary class="skin-picker-button" title="${t("Theme")}" aria-label="${t("Theme")}">
            ${swatchesHtml(current.swatches)}
        </summary>
        <div class="skin-picker-panel" role="menu" aria-label="${t("Theme")}">
            <div class="skin-picker-title">${t("Theme")}</div>
            ${SKINS.map(
                (skin) => `
                <button type="button" class="skin-option" role="menuitemradio" data-skin-id="${skin.id}" aria-checked="${skin.id === currentId}">
                    ${swatchesHtml(skin.swatches)}
                    <span class="skin-option-name">${t(skin.nameKey)}</span>
                </button>`,
            ).join("")}
        </div>`;
    root.replaceChildren(details);

    const summary = details.querySelector<HTMLElement>("summary");
    const options = Array.from(details.querySelectorAll<HTMLButtonElement>(".skin-option"));
    if (!summary) return;

    const sync = (id: string): void => {
        const skin = getSkin(id);
        options.forEach((button) => {
            button.setAttribute("aria-checked", String(button.dataset.skinId === skin.id));
        });
        summary.innerHTML = swatchesHtml(skin.swatches);
    };

    options.forEach((button) => {
        button.addEventListener("click", () => {
            const id = button.dataset.skinId ?? DEFAULT_SKIN_ID;
            applySkin(id);
            sync(id);
            details.open = false;
            summary.focus();
        });
    });

    document.addEventListener("click", (event) => {
        if (!details.open) return;
        const target = event.target;
        if (target instanceof Node && !details.contains(target)) {
            details.open = false;
        }
    });

    document.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && details.open) {
            details.open = false;
            summary.focus();
        }
    });
}
