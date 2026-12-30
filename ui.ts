import type { Service, Stage } from "./rules.ts";

export const services: Record<Service, string> = {
  APOSTILLE: "Apostille",
  POLICE_CERT: "Police certificate",
  FINGERPRINT: "Fingerprinting",
};

export const labels: Record<Stage, string> = {
  RECEIVED: "Received",
  DOCS_CHECKED: "Documents checked",
  SUBMITTED: "Submitted",
  ISSUED: "Issued",
  DELIVERED: "Delivered",
  ON_HOLD: "On hold",
};

export function formatDate(day: string) {
  return new Date(day).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export async function api<T>(path: string, body?: object): Promise<T> {
  const response = await fetch(
    "/api/" + path,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {},
  );

  const value: unknown = await response.json().catch(() => null);
  if (!response.ok || value === null) {
    throw new Error(
      typeof value === "string" ? value : "Request failed. Please try again.",
    );
  }
  return value as T;
}
