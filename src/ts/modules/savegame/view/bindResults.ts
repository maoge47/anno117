import { getLanguage } from "../../i18n";
import { SettingsManager } from "../../SettingsManager";
import { readLogisticsSettings } from "./settings";
import { islandStatus } from "./status";
import type { AnalysisViewState, SortKey } from "./viewState";

export function bindResults(container: HTMLElement, state: AnalysisViewState): void {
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
