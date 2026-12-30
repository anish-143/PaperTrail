import { useEffect, useState } from "react";
import { shortlist, nextStage, today, type Row, type Action } from "./rules.ts";
import type { StaffData } from "./database.ts";
import { api, formatDate, labels, services } from "./ui.ts";

export default function Operations() {
  const [data, setData] = useState<StaffData>({ rows: [], history: [] });
  const [stage, setStage] = useState("");
  const [status, setStatus] = useState("");
  const [focus, setFocus] = useState(false);
  const [selected, setSelected] = useState("");
  const [actor, setActor] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  async function loadOrders() {
    setLoading(true);
    setLoadError("");
    try {
      setData(await api<StaffData>("orders"));
    } catch (error) {
      setLoadError((error as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadOrders();
  }, []);
  const picks = shortlist(data.rows);
  const rows = (focus ? picks : data.rows).filter(
    (o) => (!stage || stage === o.stage) && (!status || status === o.status),
  );
  const current = data.rows.find((o) => o.reference === selected);
  const changes = data.history.filter((c) => c.reference === selected);
  const followingStage = current && nextStage(current.stage);

  function open(reference: string) {
    setSelected(reference);
    setReason("");
    setError("");
  }
  async function update(order: Row, action: Action) {
    setBusy(true);
    setError("");
    try {
      setData(
        await api<StaffData>("orders/" + order.reference, {
          actor,
          action,
          version: order.version,
          reason,
        }),
      );
      setReason("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main>
      <div className="heading">
        <h1>Orders</h1>
        <span>{formatDate(today)}</span>
      </div>
      <div className="bar">
        <div className="tabs">
          {[false, true].map((mode) => (
            <button
              key={String(mode)}
              aria-pressed={mode === focus}
              onClick={() => {
                setFocus(mode);
                setStage("");
                setStatus("");
              }}
            >
              {mode
                ? "Morning picks · " + picks.length
                : "All orders · " + data.rows.length}
            </button>
          ))}
        </div>
        <select
          aria-label="Stage"
          value={stage}
          onChange={(e) => setStage(e.target.value)}
        >
          <option value="">All stages</option>
          {Object.entries(labels).map(([k, v]) => (
            <option value={k} key={k}>
              {v}
            </option>
          ))}
        </select>
        <select
          aria-label="Timing"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="">All timing</option>
          {["Late", "At risk", "On track", "Complete"].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </div>
      {focus && (
        <p>
          Earliest deadline first. Follow up on holds. Filters narrow these ten
          picks.
        </p>
      )}
      {loadError && !current && (
        <p role="alert">
          {loadError} <button onClick={loadOrders}>Retry</button>
        </p>
      )}
      <section className="grid">
        <table>
          <thead>
            <tr>
              {[
                "Reference",
                "Customer",
                "Service",
                "Stage",
                "Due date",
                "Timing",
                focus ? "Picked for" : "",
              ].map((h) => (
                <th key={h} scope="col" aria-label={h ? undefined : "Details"}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((o) => (
              <tr key={o.reference} onClick={() => open(o.reference)}>
                <td>
                  <button
                    className="link"
                    onClick={(event) => {
                      event.stopPropagation();
                      open(o.reference);
                    }}
                  >
                    {o.reference}
                  </button>
                </td>
                <td>{o.customerName}</td>
                <td>{services[o.service]}</td>
                <td>
                  {labels[o.stage]}
                  {o.stage === "ON_HOLD" && !o.holdReason && (
                    <span
                      title="Hold reason missing from import"
                      aria-label="Hold reason missing"
                    >
                      {" "}
                      ⚑
                    </span>
                  )}
                </td>
                <td>{formatDate(o.due)}</td>
                <td>
                  <b className={o.status.split(" ")[0]}>{o.status}</b>
                </td>
                <td>
                  {focus
                    ? o.priority < o.due
                      ? "Needed " + formatDate(o.priority)
                      : "Service due"
                    : "›"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {loading && <p role="status">Loading orders...</p>}
        {!loading && !loadError && !rows.length && <p>No matching orders.</p>}
      </section>
      {current && (
        <dialog
          ref={(d) => {
            if (d && !d.open) d.showModal();
          }}
          onCancel={(event) => {
            if (busy || loading) event.preventDefault();
            else open("");
          }}
          aria-label="Order details"
        >
          <button
            className="close"
            aria-label="Close"
            disabled={busy || loading}
            onClick={() => open("")}
          >
            ×
          </button>
          <strong>
            {selected} · {services[current.service]}
          </strong>
          <h2>{current.customerName}</h2>
          <p>
            Received {formatDate(current.receivedOn)} · Due{" "}
            {formatDate(current.due)}
            <br />
            Needed by {current.neededBy ? formatDate(current.neededBy) : "—"}
          </p>
          <article>
            <strong>{labels[current.stage]}</strong> since{" "}
            {formatDate(current.stageSince)}
            {current.heldFrom && (
              <div>
                Paused at {labels[current.heldFrom]}
                <br />
                {current.holdReason ||
                  "Reason missing from import. Investigate before resuming."}
              </div>
            )}
          </article>
          {current.stage !== "DELIVERED" && (
            <fieldset disabled={busy || loading}>
              <label>
                Your name
                <input
                  value={actor}
                  onChange={(e) => setActor(e.target.value)}
                />
              </label>
              {current.stage === "ON_HOLD" ? (
                <button
                  disabled={!actor.trim() || !current.heldFrom}
                  onClick={() => update(current, "resume")}
                >
                  Resume {current.heldFrom && labels[current.heldFrom]}
                </button>
              ) : (
                <>
                  {followingStage && (
                    <button
                      disabled={!actor.trim()}
                      onClick={() => update(current, "advance")}
                    >
                      Move to {labels[followingStage]} →
                    </button>
                  )}
                  <label>
                    Hold reason (internal)
                    <input
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                    />
                  </label>
                  <button
                    className="secondary"
                    disabled={!reason.trim() || !actor.trim()}
                    onClick={() => update(current, "hold")}
                  >
                    Put on hold
                  </button>
                </>
              )}
            </fieldset>
          )}
          {(error || loadError) && (
            <p role="alert">
              {error || loadError}{" "}
              <button
                disabled={loading}
                onClick={() => {
                  setError("");
                  void loadOrders();
                }}
              >
                Refresh orders
              </button>
            </p>
          )}
          <h3>Order history</h3>
          {!changes.length && <p>No changes since import.</p>}
          {changes.map((change) => (
            <div className="event" key={change.id}>
              {labels[change.beforeStage]} → {labels[change.afterStage]}
              <small>
                {change.actor} · {new Date(change.at).toLocaleString()}
              </small>
              {change.reason}
            </div>
          ))}
        </dialog>
      )}
    </main>
  );
}
