import test from "node:test";
import assert from "node:assert/strict";
import {
  addWorkingDays,
  describe,
  move,
  nextStage,
  shortlist,
  type Order,
  type Stage,
} from "./rules.ts";
import { openStore } from "./database.ts";

const sample: Order = {
  reference: "TEST-1",
  customerName: "Test Customer",
  service: "FINGERPRINT",
  receivedOn: "2027-01-06",
  stage: "RECEIVED",
  stageSince: "2027-01-06",
  neededBy: null,
  heldFrom: null,
  holdReason: null,
  version: 0,
};

test("the receipt day and weekends do not count", () => {
  assert.equal(addWorkingDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addWorkingDays("2027-01-02", 10), "2027-01-15");
  assert.equal(addWorkingDays("2027-01-08", 3), "2027-01-13");
  assert.equal(addWorkingDays("2027-01-10", 1), "2027-01-11");
});

test("the timing window includes today and the following two working days", () => {
  assert.equal(describe(sample, "2027-01-11").due, "2027-01-11");
  assert.equal(describe(sample, "2027-01-11").status, "At risk");
  assert.equal(describe(sample, "2027-01-12").status, "Late");
  assert.equal(describe(sample, "2027-01-07").status, "At risk");
  assert.equal(describe(sample, "2027-01-06").status, "On track");
  assert.equal(
    describe({ ...sample, stage: "DELIVERED" }, "2027-01-12").status,
    "Complete",
  );
});

test("every normal stage advances once, and delivered is terminal", () => {
  assert.equal(nextStage("RECEIVED"), "DOCS_CHECKED");
  assert.equal(nextStage("DOCS_CHECKED"), "SUBMITTED");
  assert.equal(nextStage("SUBMITTED"), "ISSUED");
  assert.equal(nextStage("ISSUED"), "DELIVERED");
  assert.equal(nextStage("DELIVERED"), undefined);
  assert.equal(
    move({ ...sample, stage: "DELIVERED" }, "hold", "Wait"),
    undefined,
  );
  assert.equal(
    move({ ...sample, stage: "DELIVERED" }, "advance", null),
    undefined,
  );
  assert.equal(move(sample, "DELIVERED", null), undefined);
  assert.equal(
    move({ ...sample, stage: "INVALID" as Stage }, "advance", null),
    undefined,
  );
});

test("a hold needs a reason and resumes to the previous stage", () => {
  const order = { ...sample, stage: "ISSUED" as const };
  assert.equal(move(order, "hold", "   "), undefined);
  assert.equal(move(order, "resume", null), undefined);

  const change = move(order, "hold", " Waiting for customer ")!;
  assert.deepEqual(change, {
    stage: "ON_HOLD",
    heldFrom: "ISSUED",
    holdReason: "Waiting for customer",
  });

  const held = { ...order, ...change };
  assert.equal(move(held, "advance", null), undefined);
  assert.equal(move(held, "hold", "Another reason"), undefined);
  assert.deepEqual(move(held, "resume", null), {
    stage: "ISSUED",
    heldFrom: null,
    holdReason: null,
  });
  assert.equal(move({ ...held, heldFrom: null }, "resume", null), undefined);
});

test("the assignment data produces the expected timing and ten picks", () => {
  const store = openStore(":memory:");
  try {
    const rows = store
      .list()
      .rows.map((order) => describe(order, "2027-01-11"));
    assert.equal(rows.length, 12);
    assert.equal(rows.filter((order) => order.status === "Late").length, 4);
    assert.equal(rows.filter((order) => order.status === "At risk").length, 4);
    assert.equal(rows.filter((order) => order.status === "On track").length, 3);
    assert.equal(rows.filter((order) => order.status === "Complete").length, 1);

    assert.deepEqual(
      shortlist(rows).map((order) => order.reference),
      [
        "PT-1009",
        "PT-1001",
        "PT-1012",
        "PT-1010",
        "PT-1002",
        "PT-1003",
        "PT-1007",
        "PT-1008",
        "PT-1011",
        "PT-1006",
      ],
    );
  } finally {
    store.close();
  }
});

test("prioritization is limited to ten even with 40+ open orders", () => {
  const orders = Array.from({ length: 41 }, (_, index) =>
    describe({
      ...sample,
      reference: "TEST-" + String(index).padStart(2, "0"),
      receivedOn: "2027-01-05",
      stageSince: "2027-01-08",
    }),
  );

  const earlierCustomerDeadline = describe({
    ...sample,
    reference: "URGENT",
    receivedOn: "2027-01-05",
    neededBy: "2027-01-07",
  });
  const longestWait = describe({
    ...sample,
    reference: "WAITING",
    receivedOn: "2027-01-05",
    stageSince: "2027-01-05",
  });
  const delivered = describe({
    ...sample,
    reference: "DONE",
    stage: "DELIVERED",
  });
  const picks = shortlist([
    delivered,
    ...orders.reverse(),
    longestWait,
    earlierCustomerDeadline,
  ]);

  assert.equal(picks.length, 10);
  assert.deepEqual(
    picks.map((order) => order.reference),
    [
      "URGENT",
      "WAITING",
      "TEST-00",
      "TEST-01",
      "TEST-02",
      "TEST-03",
      "TEST-04",
      "TEST-05",
      "TEST-06",
      "TEST-07",
    ],
  );
});
