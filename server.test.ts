import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import type { Server } from "node:http";
import { createOrderServer } from "./server.ts";
import { openStore } from "./database.ts";

async function listen(server: Server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("No TCP address");
  return "http://127.0.0.1:" + address.port;
}

function post(url: string, body: unknown) {
  return fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify(body),
  });
}

test("customer requests expose only safe fields; staff routes are unavailable", async (t) => {
  const store = openStore(":memory:");
  const server = createOrderServer(store, false);
  const base = await listen(server);
  t.after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    store.close();
  });

  const status = base + "/api/status";
  const response = await post(status, {
    reference: "PT-1004",
    email: "lucas.pereira@example.com",
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    reference: "PT-1004",
    service: "POLICE_CERT",
    stage: "ON_HOLD",
  });
  assert.equal(
    (await post(status, { reference: "PT-1004", email: "wrong@example.com" }))
      .status,
    404,
  );
  assert.equal(
    (await post(status, { reference: "PT-1004", email: "" })).status,
    400,
  );
  assert.equal((await fetch(base + "/api/orders")).status, 404);
  assert.equal(
    (
      await post(base + "/api/orders/PT-1004", {
        actor: "Sam",
        action: "resume",
        version: 0,
      })
    ).status,
    404,
  );
  assert.equal(store.list().history.length, 0);
});

test("staff API rejects malformed, unauthorized and stale requests before changing data", async (t) => {
  const store = openStore(":memory:");
  const server = createOrderServer(store, true);
  const base = await listen(server);
  t.after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    store.close();
  });

  const url = base + "/api/orders/PT-1002";
  const request = { actor: "Sam", action: "advance", version: 0 };
  assert.equal((await post(url, [])).status, 400);
  assert.equal((await post(url, null)).status, 400);
  assert.equal(
    (
      await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{",
      })
    ).status,
    400,
  );
  assert.equal((await fetch(url, { method: "POST", body: "{}" })).status, 415);
  assert.equal(
    (await post(url, { ...request, reason: "a".repeat(9000) })).status,
    413,
  );
  assert.equal(
    (
      await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://example.com",
        },
        body: JSON.stringify(request),
      })
    ).status,
    403,
  );
  assert.equal(
    (await post(url, { ...request, stage: "DELIVERED" })).status,
    400,
  );
  assert.equal((await post(url, { ...request, action: "resume" })).status, 400);
  assert.equal(
    (await post(url, { ...request, action: "hold", reason: " " })).status,
    400,
  );
  assert.equal(store.list().history.length, 0);

  const valid = await post(url, request);
  assert.equal(valid.status, 200);
  assert.equal((await post(url, request)).status, 409);
  const rows = store.list().rows;
  assert.equal(
    rows.find((order) => order.reference === "PT-1002")?.stage,
    "SUBMITTED",
  );
  assert.equal(store.list().history.length, 1);
});

test("a hold stays private across both APIs and resuming restores the exact stage", async (t) => {
  const store = openStore(":memory:");
  t.after(() => store.close());

  async function start(staff: boolean) {
    const server = createOrderServer(store, staff);
    const base = await listen(server);
    t.after(
      () => new Promise<void>((resolve) => server.close(() => resolve())),
    );
    return base;
  }

  const url = (await start(true)) + "/api/orders/PT-1002";
  const status = (await start(false)) + "/api/status";
  const reference = "PT-1002";
  const actor = "Sam";
  const reason = "Check spelling with customer";

  async function checkCustomer(stage: string) {
    const response = await post(status, {
      reference,
      email: "daniel.okoro@example.com",
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      reference,
      service: "APOSTILLE",
      stage,
    });
  }

  await checkCustomer("DOCS_CHECKED");
  assert.equal(
    (await post(url, { actor, action: "hold", reason, version: 0 })).status,
    200,
  );
  await checkCustomer("ON_HOLD");

  // A direct request must not bypass the hold, even with a current version.
  assert.equal(
    (await post(url, { actor, action: "advance", version: 1 })).status,
    400,
  );
  assert.equal(
    (await post(url, { actor, action: "resume", version: 1 })).status,
    200,
  );
  await checkCustomer("DOCS_CHECKED");
  assert.equal(
    (await post(url, { actor, action: "advance", version: 2 })).status,
    200,
  );
  await checkCustomer("SUBMITTED");

  const { history } = store.list();
  assert.deepEqual(
    history.map((entry) => [entry.beforeStage, entry.afterStage, entry.reason]),
    [
      ["DOCS_CHECKED", "SUBMITTED", null],
      ["ON_HOLD", "DOCS_CHECKED", reason],
      ["DOCS_CHECKED", "ON_HOLD", reason],
    ],
  );
  for (const entry of history) {
    assert.equal(entry.reference, reference);
    assert.equal(entry.actor, actor);
    assert.ok(Number.isFinite(Date.parse(entry.at)));
  }
});

test("hosted demo shares changes only within one browser session", async (t) => {
  const server = createOrderServer(null, true, "http://127.0.0.1");
  const base = await listen(server);
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));

  const { request } = await import("node:http");
  function call(path: string, cookie = "", body?: object) {
    return new Promise<{ status?: number; cookie: string; text: string }>(
      (resolve, reject) => {
        const req = request(
          base + path,
          {
            method: body ? "POST" : "GET",
            headers: {
              Host: "127.0.0.1",
              Cookie: cookie,
              "Content-Type": "application/json",
            },
          },
          (res) => {
            let text = "";
            res.on("data", (chunk) => {
              text += chunk;
            });
            res.on("end", () =>
              resolve({
                status: res.statusCode,
                cookie: res.headers["set-cookie"]?.[0].split(";")[0] ?? "",
                text,
              }),
            );
          },
        );
        req.on("error", reject);
        req.end(body && JSON.stringify(body));
      },
    );
  }

  assert.equal((await call("/health")).status, 200);
  const { cookie } = await call("/api/orders");
  assert.match(cookie, /^pt_demo=/);
  const change = await call("/api/orders/PT-1002", cookie, {
    actor: "Sam",
    action: "advance",
    version: 0,
  });
  assert.equal(change.status, 200);
  const lookup = { reference: "PT-1002", email: "daniel.okoro@example.com" };
  const same = await call("/api/status", cookie, lookup);
  const other = await call("/api/status", "", lookup);
  assert.equal(JSON.parse(same.text).stage, "SUBMITTED");
  assert.equal(JSON.parse(other.text).stage, "DOCS_CHECKED");
});
