import { PLAYER_PROFILE } from "./saveTypes";
import { SHIP_SLOT_UNITS } from "./routeAudit";
import { EPS, SHIPPING_MARGIN } from "./linkageTypes";
import type {
    LinkageLeg,
    LinkageStatus,
    SupplyRouteLinkageInput,
    SupplyRouteLinkageResult,
    SupplyRouteLinkageRow,
} from "./linkageTypes";
import { annotateLegSurpluses, buildRouteLegs, createGoodRowLookup, normalizeGoodName, suggestIdleShips } from "./linkageLegs";
import { buildArrivalAlerts } from "./linkageAlerts";

export { ARRIVAL_TOLERANCE, OVERFLOW_CAPACITY_RATIO } from "./linkageTypes";
export type {
    ArrivalAlert,
    ArrivalAlertStatus,
    IdleShipSuggestion,
    LinkageIslandInput,
    LinkageLeg,
    LinkageLegIssueCode,
    LinkageStatus,
    SupplyRouteLinkageInput,
    SupplyRouteLinkageResult,
    SupplyRouteLinkageRow,
} from "./linkageTypes";

export function computeSupplyRouteLinkage(input: SupplyRouteLinkageInput): SupplyRouteLinkageResult {
    const playerProfile = input.playerProfile ?? PLAYER_PROFILE;
    const legs = buildRouteLegs(input, playerProfile);
    const lookupGoodRow = createGoodRowLookup(input.islands);
    annotateLegSurpluses(legs, lookupGoodRow);

    const rows: SupplyRouteLinkageRow[] = [];
    for (const island of input.islands) {
        for (const row of island.goods) {
            if (!row.consumable) continue;
            if (row.balancePerMinute >= -EPS || row.deficitPerMinute <= EPS) continue;
            if (!row.logistics) continue;
            const logistics = row.logistics;
            const goodKey = normalizeGoodName(row.name);
            // Match route legs by product GUID when known; fall back to the
            // normalized English name for rows without a product GUID.
            const legMatchesRow = (leg: LinkageLeg): boolean =>
                row.productGuid
                    ? String(leg.productGuid) === row.productGuid
                    : normalizeGoodName(leg.goodNameEn) === goodKey;
            const candidates = legs.filter((leg) =>
                leg.destIslandId === island.islandId && legMatchesRow(leg));
            const surplusSources = new Set(row.sources.map((source) => source.islandId));
            const surplusLegs = candidates.filter((leg) => surplusSources.has(leg.sourceIslandId));
            const recommendedLegs = surplusLegs.filter((leg) => leg.sourceIslandId === logistics.sourceIslandId);
            const fromRecommendedSource = recommendedLegs.length > 0;
            const matchedLegs = fromRecommendedSource ? recommendedLegs : surplusLegs;

            const requiredSlots = Math.max(1, Math.ceil(logistics.suggestedBatch / SHIP_SLOT_UNITS - 1e-9));
            const requiredRate = (1 + SHIPPING_MARGIN) * row.deficitPerMinute;

            let status: LinkageStatus;
            if (!candidates.length) {
                status = "uncovered";
            } else if (!surplusLegs.length) {
                status = "sourceShort";
            } else {
                const coverageValues = matchedLegs
                    .map((leg) => leg.coveragePerMinute)
                    .filter((value): value is number => value !== null);
                const existingCoverage = coverageValues.length
                    ? coverageValues.reduce((sum, value) => sum + value, 0)
                    : null;
                const existingCapacity = matchedLegs.reduce((sum, leg) => sum + leg.capacityPerTrip, 0);
                const sufficient = existingCoverage !== null
                    ? existingCoverage >= requiredRate - 1e-9
                    : existingCapacity >= logistics.suggestedBatch - 1e-9;
                status = sufficient ? "covered" : "insufficient";
            }

            const existingLegs = status === "uncovered" ? [] : (matchedLegs.length ? matchedLegs : candidates);
            const existingSlots = existingLegs.reduce((sum, leg) => sum + leg.slots, 0);
            const existingCapacityPerTrip = existingLegs.reduce((sum, leg) => sum + leg.capacityPerTrip, 0);
            const existingCoverageValues = existingLegs
                .map((leg) => leg.coveragePerMinute)
                .filter((value): value is number => value !== null);
            const existingCoveragePerMinute = existingCoverageValues.length
                ? existingCoverageValues.reduce((sum, value) => sum + value, 0)
                : null;

            let shortfallSlots = 0;
            if (status === "uncovered" || status === "insufficient") {
                shortfallSlots = Math.max(0, requiredSlots - existingSlots);
                if (status === "insufficient" && shortfallSlots === 0) shortfallSlots = 1;
            }

            const idleShips = suggestIdleShips(
                input.idleShips,
                status === "uncovered" ? requiredSlots : status === "insufficient" ? shortfallSlots : 0,
                island.region,
            );

            rows.push({
                islandId: island.islandId,
                islandNameEn: island.nameEn,
                islandNameZh: island.nameZh,
                region: island.region,
                goodId: row.goodId,
                goodGuid: row.productGuid ?? "",
                goodName: row.name,
                deficitPerMinute: row.deficitPerMinute,
                demandPerMinute: row.demandPerMinute,
                sourceIslandId: logistics.sourceIslandId,
                sourceNameEn: logistics.sourceNameEn,
                sourceNameZh: logistics.sourceNameZh,
                sourceRegion: logistics.sourceRegion,
                distanceTiles: logistics.distanceTiles,
                roundTripMinutes: logistics.roundTripMinutes,
                suggestedBatch: logistics.suggestedBatch,
                requiredSlots,
                sourceSurplus: logistics.sourceSurplus,
                surplusSufficient: logistics.surplusSufficient,
                existingLegs,
                existingSlots,
                existingCapacityPerTrip,
                existingCoveragePerMinute,
                status,
                shortfallSlots,
                fromRecommendedSource,
                idleShips,
            });
        }
    }

    const statusOrder: Record<LinkageStatus, number> = {
        uncovered: 0,
        insufficient: 1,
        sourceShort: 2,
        covered: 3,
    };
    rows.sort((a, b) =>
        statusOrder[a.status] - statusOrder[b.status]
        || b.deficitPerMinute - a.deficitPerMinute
        || a.islandNameEn.localeCompare(b.islandNameEn));

    const alerts = buildArrivalAlerts(legs, lookupGoodRow);

    const coveredCount = rows.filter((row) => row.status === "covered").length;
    const insufficientCount = rows.filter((row) => row.status === "insufficient").length;
    const uncoveredCount = rows.filter((row) => row.status === "uncovered").length;
    const sourceShortCount = rows.filter((row) => row.status === "sourceShort").length;
    const shortageAlertCount = alerts.filter((alert) => alert.status === "shortage").length;
    const overflowAlertCount = alerts.filter((alert) => alert.status === "overflow").length;

    return {
        rows,
        legs,
        alerts,
        totalGaps: rows.length,
        coveredCount,
        insufficientCount,
        uncoveredCount,
        sourceShortCount,
        mismatchedLegCount: legs.filter((leg) => leg.issues.length > 0).length,
        shortageAlertCount,
        overflowAlertCount,
        normalAlertCount: alerts.length - shortageAlertCount - overflowAlertCount,
        inventoryParsed: false,
    };
}
