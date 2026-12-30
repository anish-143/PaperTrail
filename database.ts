import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import {
  clean,
  describe,
  move,
  today,
  type Order,
  type Stage,
  type Row,
} from "./rules.ts";

type SeedOrder = Omit<Order, "version"> & { email: string };

export interface Change {
  id: number;
  reference: string;
  beforeStage: Stage;
  afterStage: Stage;
  actor: string;
  at: string;
  reason: string | null;
}

export interface StaffData {
  rows: Row[];
  history: Change[];
}

export type PublicStatus = Pick<Order, "reference" | "service" | "stage">;

type ChangeError = { status: 400 | 404 | 409; message: string };

export function openStore(path: string) {
  const db = new DatabaseSync(path);

  db.exec(`
    CREATE TABLE IF NOT EXISTS orders (
      reference TEXT PRIMARY KEY,
      customerName TEXT NOT NULL,
      email TEXT NOT NULL,
      service TEXT NOT NULL,
      receivedOn TEXT NOT NULL,
      stage TEXT NOT NULL,
      stageSince TEXT NOT NULL,
      neededBy TEXT,
      heldFrom TEXT,
      holdReason TEXT,
      version INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS history (
      id INTEGER PRIMARY KEY,
      reference TEXT NOT NULL REFERENCES orders(reference),
      beforeStage TEXT NOT NULL,
      afterStage TEXT NOT NULL,
      actor TEXT NOT NULL,
      at TEXT NOT NULL,
      reason TEXT
    );
  `);

  const insert = db.prepare(`
    INSERT INTO orders (
      reference, customerName, email, service, receivedOn,
      stage, stageSince, neededBy, heldFrom, holdReason
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(reference) DO NOTHING
  `);
  const seed: SeedOrder[] = JSON.parse(
    readFileSync(new URL("./orders.json", import.meta.url), "utf8"),
  );

  db.exec("BEGIN");
  try {
    for (const order of seed) {
      insert.run(
        order.reference,
        order.customerName,
        order.email.trim().toLowerCase(),
        order.service,
        order.receivedOn,
        order.stage,
        order.stageSince,
        order.neededBy,
        order.heldFrom,
        order.holdReason,
      );
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    db.close();
    throw error;
  }

  function list(): StaffData {
    const orders = db
      .prepare(
        `
      SELECT reference, customerName, service, receivedOn, stage,
             stageSince, neededBy, heldFrom, holdReason, version
      FROM orders ORDER BY reference
    `,
      )
      .all() as unknown as Order[];

    const history = db
      .prepare(
        `
      SELECT id, reference, beforeStage, afterStage, actor, at, reason
      FROM history ORDER BY id DESC
    `,
      )
      .all() as unknown as Change[];

    return { rows: orders.map((order) => describe(order)), history };
  }

  function lookup(
    reference: unknown,
    email: unknown,
  ): PublicStatus | undefined {
    // Select only the fields the customer is allowed to see.
    return db
      .prepare(
        `
      SELECT reference, service, stage
      FROM orders WHERE reference = ? AND email = ?
    `,
      )
      .get(
        clean(reference).toUpperCase(),
        clean(email).toLowerCase(),
      ) as unknown as PublicStatus | undefined;
  }

  function change(
    reference: string,
    body: Record<string, unknown>,
  ): ChangeError | undefined {
    const actor = clean(body.actor);
    const allowedFields = ["actor", "action", "reason", "version"];

    if (
      !actor ||
      Object.keys(body).some((key) => !allowedFields.includes(key)) ||
      typeof body.version !== "number" ||
      !Number.isSafeInteger(body.version) ||
      body.version < 0
    ) {
      return { status: 400, message: "Check your name and request fields." };
    }

    const order = db
      .prepare("SELECT * FROM orders WHERE reference = ?")
      .get(reference) as unknown as Order | undefined;
    if (!order) {
      return { status: 404, message: "Order not found." };
    }
    if (body.version !== order.version) {
      return {
        status: 409,
        message: "This order has changed. Refresh and try again.",
      };
    }

    const next = move(order, body.action, body.reason);
    if (!next) {
      return {
        status: 400,
        message: "Invalid change. A new hold requires a reason.",
      };
    }

    // An order change and its history entry must either both succeed or both fail.
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = db
        .prepare(
          `
        UPDATE orders
        SET stage = ?, stageSince = ?, heldFrom = ?, holdReason = ?, version = version + 1
        WHERE reference = ? AND version = ?
      `,
        )
        .run(
          next.stage,
          today,
          next.heldFrom,
          next.holdReason,
          reference,
          order.version,
        );

      if (!result.changes) {
        db.exec("ROLLBACK");
        return {
          status: 409,
          message: "This order has changed. Refresh and try again.",
        };
      }

      db.prepare(
        `
        INSERT INTO history (reference, beforeStage, afterStage, actor, at, reason)
        VALUES (?, ?, ?, ?, ?, ?)
      `,
      ).run(
        reference,
        order.stage,
        next.stage,
        actor,
        new Date().toISOString(),
        next.holdReason ?? order.holdReason,
      );
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }

  return { list, lookup, change, close: () => db.close() };
}

export type Store = ReturnType<typeof openStore>;
