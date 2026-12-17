import { SHIP_SLOT_UNITS } from "./routeAudit";
import { ARRIVAL_TOLERANCE, EPS, OVERFLOW_CAPACITY_RATIO, SHIPPING_MARGIN } from "./linkageTypes";
import type { ArrivalAlert, ArrivalAlertStatus, GoodRowLookup, LinkageLeg } from "./linkageTypes";

export function buildArrivalAlerts(legs: LinkageLeg[], lookupGoodRow: GoodRowLookup): ArrivalAlert[] {
    interface AlertGroup {
        destIslandId: string;
        productGuid: number;
        legs: LinkageLeg[];
    }
    const alertGroups = new Map<string, AlertGroup>();
    for (const leg of legs) {
        if (leg.roundTripMinutes === null) continue;
        const key = `${leg.destIslandId}|${leg.productGuid}`;
        const group = alertGroups.get(key) ?? { destIslandId: leg.destIslandId, productGuid: leg.productGuid, legs: [] };
        group.legs.push(leg);
        alertGroups.set(key, group);
    }

    const alerts: ArrivalAlert[] = [];
    for (const group of alertGroups.values()) {
        const destEntry = lookupGoodRow(group.destIslandId, group.legs[0]!.goodNameEn, group.productGuid);
        if (!destEntry) continue;
        const { island, row } = destEntry;
        const demand = row.demandPerMinute;
        // Only resident-consumption rows have a known consumption rate.
        if (demand <= EPS) continue;

        const slots = group.legs.reduce((sum, leg) => sum + leg.slots, 0);
        const roundTripMinutes = group.legs.reduce(
            (sum, leg) => sum + (leg.roundTripMinutes ?? 0) * leg.slots,
            0,
        ) / Math.max(slots, 1);
        const cycleMinutes = roundTripMinutes + 1;
        const batchPerTrip = slots * SHIP_SLOT_UNITS;
        const cycleConsumption = demand * cycleMinutes;
        const suggestedBatch = Math.max(1, Math.ceil((1 + SHIPPING_MARGIN) * cycleConsumption - 1e-9));
        const suggestedSlots = Math.max(1, Math.ceil(suggestedBatch / SHIP_SLOT_UNITS - 1e-9));
        const warehouseCapacity = island.storageCapacity ?? null;
        const capacityRatio = warehouseCapacity !== null && warehouseCapacity > 0
            ? batchPerTrip / warehouseCapacity
            : null;
        const pureConsumer = row.capacityPerMinute <= EPS;
        const capacityHigh = warehouseCapacity !== null
            && warehouseCapacity > 0
            && batchPerTrip >= OVERFLOW_CAPACITY_RATIO * warehouseCapacity;

        let status: ArrivalAlertStatus = "normal";
        if (batchPerTrip < cycleConsumption * (1 - ARRIVAL_TOLERANCE) - 1e-9) {
            status = "shortage";
        } else if (batchPerTrip > suggestedBatch + 1e-9 && (capacityHigh || pureConsumer)) {
            status = "overflow";
        }

        let slotDelta = 0;
        if (status === "shortage") slotDelta = Math.max(1, suggestedSlots - slots);
        else if (status === "overflow") slotDelta = Math.min(0, suggestedSlots - slots);

        const routeIds: number[] = [];
        const routeNames: string[] = [];
        for (const leg of group.legs) {
            if (routeIds.includes(leg.routeId)) continue;
            routeIds.push(leg.routeId);
            routeNames.push(leg.routeName);
        }

        alerts.push({
            islandId: island.islandId,
            islandNameEn: island.nameEn,
            islandNameZh: island.nameZh,
            region: island.region,
            goodId: row.goodId,
            goodGuid: row.productGuid ?? "",
            goodName: row.name,
            goodNameEn: group.legs[0]!.goodNameEn,
            goodNameZh: group.legs[0]!.goodNameZh,
            routeIds,
            routeNames,
            slots,
            batchPerTrip,
            roundTripMinutes,
            cycleMinutes,
            demandPerMinute: demand,
            cycleConsumption,
            warehouseCapacity,
            capacityRatio,
            pureConsumer,
            suggestedBatch,
            status,
            shortagePerTrip: Math.max(0, cycleConsumption - batchPerTrip),
            excessPerTrip: Math.max(0, batchPerTrip - cycleConsumption),
            suggestedSlots,
            slotDelta,
        });
    }

    const alertOrder: Record<ArrivalAlertStatus, number> = { shortage: 0, overflow: 1, normal: 2 };
    alerts.sort((a, b) =>
        alertOrder[a.status] - alertOrder[b.status]
        || (b.status === "shortage" ? b.shortagePerTrip - a.shortagePerTrip : b.excessPerTrip - a.excessPerTrip)
        || a.islandNameEn.localeCompare(b.islandNameEn));

    return alerts;
}
