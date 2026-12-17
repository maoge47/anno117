import { GoodsRepository } from "../GoodRepository";
import type { Goods } from "../../types/Goods";
import type { ProductivitySettings } from "./analysisTypes";

function aqueductProductivity(node: Goods, settings: ProductivitySettings): number {
    if (!settings.aqueductEnabled) return 0;
    if (node.type === "arable_farm" && settings.fieldIrrigation) return 0.5;
    if (node.type === "plantation" && settings.aquaArborica) return 0.5;
    if (node.type === "mine" && settings.hushing) return 0.5;
    return 0;
}

function normalizeItemTargetName(name: string): string {
    return name.trim().toLowerCase().replace(/[_-]/g, " ");
}

function itemProductivity(node: Goods, itemTargets: Map<string, { productivity: number; targets: Set<string> }>, activeItemGuids: string[]): number {
    const goodName = normalizeItemTargetName(node.name ?? "");
    if (!goodName) return 0;
    let productivity = 0;
    for (const guid of activeItemGuids) {
        const item = itemTargets.get(guid);
        if (!item) continue;
        if (item.targets.has(goodName)) productivity += item.productivity;
    }
    return productivity;
}

export function nodeProductivity(
    node: Goods,
    settings: ProductivitySettings,
    itemProductivityMap: Map<string, { productivity: number; targets: Set<string> }>,
): number {
    return 1
        + aqueductProductivity(node, settings)
        + itemProductivity(node, itemProductivityMap, settings.activeItemGuids);
}

export async function loadItemProductivity(): Promise<Map<string, { productivity: number; targets: Set<string> }>> {
    const result = new Map<string, { productivity: number; targets: Set<string> }>();
    const repository = GoodsRepository.getInstance();
    await repository.loadItemCompatibility();
    const guids = new Set<string>();
    for (const chain of repository.getCompatibleItemChains()) {
        for (const item of chain.items) guids.add(item.guid);
    }
    await Promise.all(Array.from(guids).map(async (guid) => {
        const item = await repository.loadItemDetails(guid);
        result.set(guid, item);
    }));
    return result;
}
