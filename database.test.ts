import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { openStore } from "./database.ts";

test("lookup normalizes email and reference and returns only public fields", () => {
  const store = openStore(":memory:");
  try {
    assert.equal(store.lookup("PT-1004", "mei.tanaka@example.com"), undefined);
    assert.equal(store.lookup("PT-1003", "' OR 1=1 --"), undefined);
    assert.deepEqual(
      { ...store.lookup(" pt-1003 ", " MEI.Tanaka@example.com ") },
      {
        reference: "PT-1003",
        service: "FINGERPRINT",
        stage: "RECEIVED",
      },
    );
  } finally {
    store.close();
  }
});

test("updates reject stale writes and record each valid change", () => {
  const store = openStore(":memory:");
  const request = {
    version: 0,
    actor: " Sam ",
    action: "hold",
    reason: " Waiting ",
  };
  try {
    assert.equal(
      store.change("PT-1002", { ...request, reason: " " })?.status,
      400,
    );
    assert.equal(
      store.change("PT-1002", { ...request, actor: " " })?.status,
      400,
    );
    assert.equal(
      store.change("PT-1002", { ...request, stage: "DELIVERED" })?.status,
      400,
    );
    assert.equal(store.change("PT-1005", request)?.status, 400);
    assert.equal(store.change("PT-9999", request)?.status, 404);
    assert.equal(
      store.change("PT-1002", { ...request, version: "0" })?.status,
      400,
    );
    assert.equal(store.list().history.length, 0);

    assert.equal(store.change("PT-1002", request), undefined);
    assert.equal(store.change("PT-1002", request)?.status, 409);
    assert.equal(
      store.change("PT-1002", { ...request, version: 1, action: "advance" })
        ?.status,
      400,
    );
    assert.equal(
      store.change("PT-1002", { ...request, version: 1, action: "resume" }),
      undefined,
    );
    assert.equal(
      store.list().rows.find((order) => order.reference === "PT-1002")?.stage,
      "DOCS_CHECKED",
    );
    assert.equal(
      store.change("PT-1002", { ...request, version: 2, action: "advance" }),
      undefined,
    );

    const { rows, history } = store.list();
    const order = rows.find((row) => row.reference === "PT-1002")!;
    assert.equal(order.stage, "SUBMITTED");
    assert.equal(order.version, 3);
    assert.equal(order.due, "2027-01-11");
    assert.equal(history.length, 3);
    assert.deepEqual(
      history.map((event) => event.afterStage),
      ["SUBMITTED", "DOCS_CHECKED", "ON_HOLD"],
    );
    assert.equal(history[2].actor, "Sam");
    assert.equal(history[2].reason, "Waiting");
    assert.equal(history[1].reason, "Waiting");
    assert.ok(Number.isFinite(Date.parse(history[0].at)));
  } finally {
    store.close();
  }
});

test("restart does not reset orders or duplicate seed and history rows", () => {
  const directory = mkdtempSync(join(tmpdir(), "papertrail-"));
  const file = join(directory, "test.sqlite");
  try {
    const first = openStore(file);
    try {
      assert.equal(
        first.change("PT-1002", {
          version: 0,
          actor: "Sam",
          action: "advance",
        }),
        undefined,
      );
    } finally {
      first.close();
    }
    const reopened = openStore(file);
    try {
      const { rows, history } = reopened.list();
      assert.equal(rows.length, 12);
      assert.equal(history.length, 1);
      assert.equal(
        rows.find((order) => order.reference === "PT-1002")?.stage,
        "SUBMITTED",
      );
    } finally {
      reopened.close();
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("a failed history insert rolls back the order update", () => {
  const directory = mkdtempSync(join(tmpdir(), "papertrail-"));
  const file = join(directory, "test.sqlite");
  const store = openStore(file);
  try {
    const db = new DatabaseSync(file);
    db.exec(
      "CREATE TRIGGER fail_history BEFORE INSERT ON history BEGIN SELECT RAISE(ABORT, 'test failure'); END;",
    );
    db.close();

    assert.throws(() =>
      store.change("PT-1002", { version: 0, actor: "Sam", action: "advance" }),
    );
    const { rows, history } = store.list();
    const order = rows.find((row) => row.reference === "PT-1002")!;
    assert.equal(order.stage, "DOCS_CHECKED");
    assert.equal(order.version, 0);
    assert.equal(history.length, 0);
  } finally {
    store.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
