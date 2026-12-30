import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { readFileSync } from "node:fs";
import { openStore, type Store } from "./database.ts";
import { clean } from "./rules.ts";

function sendJson(res: ServerResponse, status: number, value: unknown) {
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(value));
}

const maxBodyBytes = 8192;

type JsonResult =
  { body: Record<string, unknown> } | { error: 400 | 413; message: string };

async function readJson(req: IncomingMessage): Promise<JsonResult> {
  let raw = "";
  let bytes = 0;
  req.setEncoding("utf8");
  for await (const chunk of req) {
    bytes += Buffer.byteLength(chunk);
    if (bytes <= maxBodyBytes) raw += chunk;
  }
  if (bytes > maxBodyBytes) {
    return { error: 413, message: "Request too long." };
  }

  try {
    const body: unknown = JSON.parse(raw);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return { error: 400, message: "Expected a JSON object." };
    }
    return { body: body as Record<string, unknown> };
  } catch {
    return { error: 400, message: "Invalid JSON." };
  }
}

// Only the staff listener can access the order list or change an order.
export function createOrderServer(store: Store, staff: boolean) {
  const server = createServer(async (req, res) => {
    const address = server.address();
    if (!address || typeof address === "string") {
      return sendJson(res, 503, "Server unavailable.");
    }

    const host = "127.0.0.1:" + address.port;
    if (
      req.headers.host !== host ||
      (req.headers.origin && req.headers.origin !== "http://" + host)
    ) {
      return sendJson(res, 403, "Invalid origin.");
    }

    const url = req.url || "";

    try {
      if (req.method === "GET") {
        if (staff && url === "/api/orders") {
          return sendJson(res, 200, store.list());
        }

        if (url === "/" || /^\/assets\/[\w-]+\.(css|js)$/.test(url)) {
          const path = url === "/" ? "dist/index.html" : "dist" + url;
          const file = readFileSync(path, "utf8");

          if (url === "/") {
            res.setHeader("Content-Type", "text/html");
            return res.end(
              file.replace("APP_MODE", staff ? "staff" : "customer"),
            );
          }
          res.setHeader(
            "Content-Type",
            url.endsWith(".js") ? "text/javascript" : "text/css",
          );
          return res.end(file);
        }
      }

      const match = url.match(/^\/api\/orders\/(PT-\d+)$/);
      if (
        req.method === "POST" &&
        (url === "/api/status" || (staff && match))
      ) {
        const contentType = req.headers["content-type"]
          ?.split(";")[0]
          .trim()
          .toLowerCase();
        if (contentType !== "application/json") {
          return sendJson(res, 415, "Send a JSON request.");
        }

        const result = await readJson(req);
        if ("error" in result) {
          return sendJson(res, result.error, result.message);
        }
        const body = result.body;

        if (url === "/api/status") {
          if (!clean(body.reference) || !clean(body.email)) {
            return sendJson(res, 400, "Enter both your reference and email.");
          }
          const order = store.lookup(body.reference, body.email);
          return order
            ? sendJson(res, 200, order)
            : sendJson(
                res,
                404,
                "Check your reference and email and try again.",
              );
        }

        if (match) {
          const error = store.change(match[1], body);
          return error
            ? sendJson(res, error.status, error.message)
            : sendJson(res, 200, store.list());
        }
      }
      return sendJson(res, 404, "Unavailable.");
    } catch (error) {
      if (res.destroyed) return;
      if (res.headersSent) return res.end();
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return sendJson(res, 404, "File unavailable.");
      }
      console.error(error);
      return sendJson(res, 500, "Request failed. Please try again.");
    }
  });

  return server;
}

if (import.meta.main) {
  const store = openStore(process.env.DB_PATH || "papertrail.sqlite");
  const port = Number(process.env.PORT || 3000);

  createOrderServer(store, true).listen(port, "127.0.0.1", () => {
    console.log("Operations: http://127.0.0.1:" + port);
  });
  createOrderServer(store, false).listen(port + 1, "127.0.0.1", () => {
    console.log("Customer: http://127.0.0.1:" + (port + 1));
  });
}
