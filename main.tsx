import { createRoot } from "react-dom/client";
import Operations from "./Operations.tsx";
import Customer from "./Customer.tsx";
import "./style.css";

const staff = document.body.dataset.mode === "staff";
const demo = document.body.dataset.hosting === "demo";
createRoot(document.getElementById("root")!).render(
  <>
    <header>
      <div>
        <i>▤</i> PaperTrail{" "}
        <small>{staff ? "Operations" : "Order tracking"}</small>
        {staff && (
          <a
            target="_blank"
            rel="noopener"
            href={
              demo
                ? "/customer"
                : "http://127.0.0.1:" + (Number(location.port) + 1)
            }
          >
            Customer page ↗
          </a>
        )}
      </div>
    </header>
    {demo && (
      <p style={{ textAlign: "center" }}>
        Demo · Sample orders reset after 30 minutes or a server restart.
      </p>
    )}
    {staff ? <Operations /> : <Customer />}
  </>,
);
