import { nodeProductivity } from "./productivity";
import { REGION_ORDER } from "./analysisTypes";
import type {
    BuildingRow,
    IslandCount,
    PreparedAnalysis,
    PreparedIsland,
    PreparedSave,
    ProductivitySettings,
    RequirementRow,
} from "./analysisTypes";

export function computeRequirements(
    prepared: PreparedSave,
    analysis: PreparedAnalysis,
    productivitySettings: ProductivitySettings,
    itemProductivityMap: Map<string, { productivity: number; targets: Set<string> }>,
): RequirementRow[] {
    // Heated buildings burn charcoal (120 s per unit); charcoal works produce one unit per 30 s.
    const buildings = new Map<string, BuildingRow>();
    const fuelByRegion = new Map<string, number>();

    for (const entry of analysis.requiredGoods) {
        const time = entry.node.time || 60;
        const buildingName = prepared.buildingNames[entry.node.guid] ?? prepared.buildingNames[entry.goodId];
        const fallbackName = entry.node.name || entry.goodId;
        const productivity = nodeProductivity(entry.node, productivitySettings, itemProductivityMap);
        const adjustedTime = productivity > 0 ? time / productivity : time;
        const exact = (entry.rate * adjustedTime) / 60;
        buildings.set(`${entry.region}:${entry.goodId}`, {
            region: entry.region,
            goodId: entry.goodId,
            name: fallbackName,
            buildingNameEn: buildingName?.en ?? fallbackName,
            buildingNameZh: buildingName?.zh ?? buildingName?.en ?? fallbackName,
            buildingGuid: entry.node.guid || "",
            time,
            exact,
        });
        if (entry.node.needs_fuel) {
            const charcoalPerMinute = exact * (60 / 120);
            const charcoalBuildings = charcoalPerMinute / (60 / 30);
            fuelByRegion.set(entry.region, (fuelByRegion.get(entry.region) ?? 0) + charcoalBuildings);
        }
    }

    for (const [region, count] of fuelByRegion.entries()) {
        const key = `${region}:charcoal`;
        const existing = buildings.get(key);
        if (existing) {
            existing.exact += count;
        } else {
            const charcoalName = prepared.buildingNames["charcoal"] ?? { en: "Charcoal Burner", zh: "炭窑" };
            buildings.set(key, {
                region,
                goodId: "charcoal",
                name: "Charcoal",
                buildingNameEn: charcoalName.en,
                buildingNameZh: charcoalName.zh,
                buildingGuid: "",
                time: 30,
                exact: count,
            });
        }
    }

    const islandsByRegion = new Map<string, PreparedIsland[]>();
    for (const island of prepared.islands) {
        const list = islandsByRegion.get(island.region) ?? [];
        list.push(island);
        islandsByRegion.set(island.region, list);
    }

    const requirements: RequirementRow[] = Array.from(buildings.values())
        .map((row) => {
            const matchingGuids = row.goodId === "charcoal"
                ? prepared.charcoalGuids
                : row.buildingGuid ? [row.buildingGuid] : [];
            const buildCounts = (property: "actualBuildings" | "plannedBuildings"): IslandCount[] =>
                (islandsByRegion.get(row.region) ?? [])
                    .map((island) => ({
                        islandId: island.id,
                        nameEn: island.nameEn,
                        nameZh: island.nameZh,
                        count: matchingGuids.reduce(
                            (sum, guid) => sum + (island[property][guid] ?? 0),
                            0,
                        ),
                    }))
                    .filter((entry) => entry.count > 0)
                    .sort((a, b) => b.count - a.count || a.nameEn.localeCompare(b.nameEn));
            const existingByIsland = buildCounts("actualBuildings");
            const existingPlannedByIsland = buildCounts("plannedBuildings");
            const existing = existingByIsland.reduce((sum, entry) => sum + entry.count, 0);
            const existingPlanned = existingPlannedByIsland.reduce((sum, entry) => sum + entry.count, 0);
            return {
                region: row.region,
                goodId: row.goodId,
                name: row.name,
                buildingNameEn: row.buildingNameEn,
                buildingNameZh: row.buildingNameZh,
                buildingGuid: row.buildingGuid,
                existing,
                existingByIsland,
                existingPlanned,
                existingPlannedByIsland,
                demandPerMinute: (row.exact * 60) / row.time,
                buildingsExact: row.exact,
                buildings: Math.ceil(row.exact - 1e-9),
            };
        })
        .sort((a, b) => {
            const regionA = REGION_ORDER[a.region] ?? 99;
            const regionB = REGION_ORDER[b.region] ?? 99;
            return regionA - regionB || b.buildings - a.buildings || a.name.localeCompare(b.name);
        });

    return requirements;
}
