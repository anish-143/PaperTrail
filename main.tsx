import { createRoot } from "react-dom/client";
import Operations from "./Operations.tsx";
import Customer from "./Customer.tsx";
import "./style.css";

const staff = document.body.dataset.mode === "staff";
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
            href={"http://127.0.0.1:" + (Number(location.port) + 1)}
          >
            Customer page ↗
          </a>
        )}
      </div>
    </header>
    {staff ? <Operations /> : <Customer />}
  </>,
);
