export const today = "2027-01-11";
export const targets = { POLICE_CERT: 10, APOSTILLE: 7, FINGERPRINT: 3 };

export const steps = [
  "RECEIVED",
  "DOCS_CHECKED",
  "SUBMITTED",
  "ISSUED",
  "DELIVERED",
] as const;

type Step = (typeof steps)[number];
export type Stage = Step | "ON_HOLD";
export type Service = keyof typeof targets;
export type Action = "advance" | "hold" | "resume";
export type Timing = "Late" | "At risk" | "On track" | "Complete";

export interface Order {
  reference: string;
  customerName: string;
  service: Service;
  receivedOn: string;
  stage: Stage;
  stageSince: string;
  neededBy: string | null;
  heldFrom: Step | null;
  holdReason: string | null;
  version: number;
}

export function addWorkingDays(day: string, count: number) {
  const date = new Date(day + "T00:00:00Z");

  // The receipt date itself never counts toward the target.
  while (count > 0) {
    date.setUTCDate(date.getUTCDate() + 1);
    const weekday = date.getUTCDay();
    if (weekday !== 0 && weekday !== 6) count--;
  }

  return date.toISOString().slice(0, 10);
}

export function describe(order: Order, asOf = today) {
  const due = addWorkingDays(order.receivedOn, targets[order.service]);

  let status: Timing = "On track";
  if (order.stage === "DELIVERED") {
    status = "Complete";
  } else if (due < asOf) {
    status = "Late";
  } else if (due <= addWorkingDays(asOf, 2)) {
    status = "At risk";
  }

  const priority =
    order.neededBy && order.neededBy < due ? order.neededBy : due;
  return { ...order, due, status, priority };
}

export type Row = ReturnType<typeof describe>;

export function shortlist(rows: Row[]) {
  return rows
    .filter((order) => order.stage !== "DELIVERED")
    .sort(
      (a, b) =>
        a.priority.localeCompare(b.priority) ||
        a.stageSince.localeCompare(b.stageSince) ||
        a.reference.localeCompare(b.reference),
    )
    .slice(0, 10);
}

export function clean(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

export function nextStage(stage: Stage): Step | undefined {
  if (stage === "ON_HOLD") return;
  const index = steps.indexOf(stage);
  if (index < 0 || index === steps.length - 1) return;
  return steps[index + 1];
}

type StageChange = Pick<Order, "stage" | "heldFrom" | "holdReason">;

export function move(
  order: Order,
  action: unknown,
  input: unknown,
): StageChange | undefined {
  if (order.stage === "ON_HOLD") {
    const previous = order.heldFrom;
    if (action === "resume" && previous && nextStage(previous)) {
      return { stage: previous, heldFrom: null, holdReason: null };
    }
    return;
  }

  const next = nextStage(order.stage);
  if (!next) return; // Delivered or an unrecognized stage.

  if (action === "hold") {
    const reason = clean(input);
    if (!reason) return;
    return { stage: "ON_HOLD", heldFrom: order.stage, holdReason: reason };
  }

  if (action === "advance") {
    return { stage: next, heldFrom: null, holdReason: null };
  }
}
