import { useRef, useState, type FormEvent } from "react";
import type { PublicStatus } from "./database.ts";
import type { Stage } from "./rules.ts";
import { api, labels, services } from "./ui.ts";

const messages: Record<Stage, string> = {
  RECEIVED: "We have your order. We’ll check your documents next.",
  DOCS_CHECKED:
    "We’ve checked your documents and are preparing to submit your request.",
  SUBMITTED:
    "Your request has been submitted. We’re waiting for it to be processed.",
  ISSUED: "Your document is ready. Delivery is next.",
  DELIVERED: "Your order has been delivered.",
  ON_HOLD:
    "Your order is paused. Please check your email or contact PaperTrail with your reference for the next step.",
};

export default function Customer() {
  const [reference, setReference] = useState("");
  const [email, setEmail] = useState("");
  const [result, setResult] = useState<PublicStatus>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const revision = useRef(0);

  function clearResult() {
    // Ignore a response if either input has changed since the request.
    revision.current++;
    setResult(undefined);
    setError("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;

    const requestRevision = revision.current;
    setBusy(true);
    setError("");
    setResult(undefined);

    try {
      const order = await api<PublicStatus>("status", { reference, email });
      if (requestRevision === revision.current) setResult(order);
    } catch (error) {
      if (requestRevision === revision.current)
        setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="lookup">
      <section>
        <h1>Track your order</h1>
        <p>Use the details from your confirmation email.</p>
        <form onSubmit={submit}>
          <label>
            Order reference
            <input
              required
              name="reference"
              placeholder="PT-1001"
              value={reference}
              onChange={(event) => {
                setReference(event.target.value);
                clearResult();
              }}
            />
          </label>
          <label>
            Email address
            <input
              type="email"
              required
              name="email"
              placeholder="you@example.com"
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
                clearResult();
              }}
            />
          </label>
          <button disabled={busy}>
            {busy ? "Checking..." : "Check status →"}
          </button>
        </form>
        {error && <p role="alert">{error}</p>}
        {result && (
          <article role="status">
            {result.reference} · {services[result.service]}
            <h2>{labels[result.stage]}</h2>
            {messages[result.stage]}
          </article>
        )}
      </section>
    </main>
  );
}
