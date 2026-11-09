export type BillingInterval = "WEEK" | "MONTH" | "YEAR";

/**
 * Adds one billing interval to a date. Month and year steps clamp to the last
 * day of the target month, so 31 Jan + 1 month = 28/29 Feb (not 3 Mar).
 */
export function addInterval(from: Date, interval: BillingInterval | string): Date {
  const d = new Date(from);

  if (interval === "WEEK") {
    d.setDate(d.getDate() + 7);
    return d;
  }

  const monthsToAdd = interval === "YEAR" ? 12 : 1;
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + monthsToAdd);
  const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, lastDay));
  return d;
}

/**
 * Next billing date after a successful charge. Anchors to the due date so the
 * billing day does not drift, and skips ahead if we are still in the past
 * (e.g. after downtime or a long pause).
 */
export function nextBillingAfter(
  due: Date,
  interval: BillingInterval | string,
  now = new Date(),
): Date {
  let next = addInterval(due, interval);
  if (next <= now) next = addInterval(now, interval);
  return next;
}

export function nextDeliveryDate(from: Date, frequency: string): Date {
  const d = new Date(from);
  switch (frequency) {
    case "WEEKLY":
      d.setDate(d.getDate() + 7);
      break;
    case "FORTNIGHTLY":
      d.setDate(d.getDate() + 14);
      break;
    case "MONTHLY":
    default:
      return addInterval(d, "MONTH");
  }
  return d;
}