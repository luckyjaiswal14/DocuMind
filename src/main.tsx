import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import Entry from "./Entry";
import "./index.css";
import "./lilac.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Entry />
  </StrictMode>,
);
import "./enterprise.css";
