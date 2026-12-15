/**
 * Issue decoration shared by the REST route and the live SSE snapshot.
 *
 * A stored issue only carries ids (driver, orders). Every consumer — the
 * issues page, the live feed, the notification bell — needs the driver name,
 * the provider, the affected order rows and the replacement suggestions. Doing
 * that in one place keeps the two transports identical.
 *
 * The functions are pure: they read a `data` snapshot and an issue, and never
 * mutate either.
 */

/** The orders an issue actually covers, resolved against the current plan. */
export function affectedOrdersFor(data, issue) {
  if (issue.affectedOrderIds?.length) {
    return issue.affectedOrderIds;
  }
  const assignment = data.plan?.days
    ?.find((d) => d.date === issue.affectedDate)
    ?.assignments?.find((a) => a.driverId === issue.driverId);
  return assignment?.orders ?? [];
}

/**
 * Who could take this driver's work that day?
 *
 * Same provider first — that is usually the contractual route — then the
 * driver with the most room left, then the better compliance score. Only
 * drivers who are available and actually have capacity and hours left.
 */
export function suggestionsFor(data, issue) {
  const reporter = data.drivers.find((d) => d.id === issue.driverId) || null;
  const day = data.plan?.days?.find((d) => d.date === issue.affectedDate);

  return data.drivers
    .filter((driver) => driver.id !== issue.driverId)
    .filter((driver) => driver.availability?.[issue.affectedDate] !== false)
    .map((driver) => {
      const vehicle = data.vehicles.find((v) => v.id === driver.vehicleId) || null;
      const assignment = day?.assignments?.find((a) => a.driverId === driver.id);
      const usedSize = assignment?.totalSize ?? 0;
      const usedMinutes = assignment?.totalMinutes ?? 0;
      const capacity = vehicle?.capacity ?? 0;

      return {
        driverId: driver.id,
        driverName: driver.name,
        providerId: driver.providerId ?? null,
        providerName:
          data.providers?.find((p) => p.id === driver.providerId)?.name ?? "No provider",
        sameProvider: Boolean(reporter?.providerId && driver.providerId === reporter.providerId),
        capacity,
        remainingCapacity: Math.max(0, capacity - usedSize),
        maxDailyHours: driver.maxDailyHours,
        remainingHours: Math.max(0, driver.maxDailyHours - usedMinutes / 60),
        complianceScore: driver.complianceScore,
        stopsToday: assignment?.orders?.length ?? 0,
      };
    })
    .filter((candidate) => candidate.remainingCapacity > 0 && candidate.remainingHours > 0)
    .sort(
      (a, b) =>
        Number(b.sameProvider) - Number(a.sameProvider) ||
        b.remainingCapacity - a.remainingCapacity ||
        b.complianceScore - a.complianceScore
    );
}

/** Attach names, the affected order list and the replacement suggestions. */
export function decorateIssue(data, issue) {
  const driver = data.drivers.find((d) => d.id === issue.driverId) || null;
  const provider = data.providers?.find((p) => p.id === driver?.providerId) || null;
  const ordersById = new Map(data.orders.map((o) => [o.id, o]));
  const affectedIds = affectedOrdersFor(data, issue);

  return {
    ...issue,
    driverName: driver?.name ?? issue.driverId,
    providerId: driver?.providerId ?? null,
    providerName: provider?.name ?? "No provider",
    coversWholeDay: !issue.affectedOrderIds?.length,
    affectedOrders: affectedIds
      .map((id) => ordersById.get(id))
      .filter(Boolean)
      .map((order) => ({
        id: order.id,
        reference: order.reference,
        destination: order.destination,
        size: order.size,
        priority: order.priority,
        status: order.status,
      })),
    suggestions: issue.status === "resolved" ? [] : suggestionsFor(data, issue),
  };
}
