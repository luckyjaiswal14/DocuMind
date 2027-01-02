import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import Entry from "./Entry";
import "./index.css";
import "./lilac.css";
import "./enterprise.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Entry />
  </StrictMode>,
);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const installShell = () => {
    void navigator.serviceWorker.register('/shell-worker.js', { updateViaCache: 'none' })
      .catch(() => { /* The normal online app works without Cache Storage. */ });
  };
  if (document.readyState === 'complete') installShell();
  else window.addEventListener('load', installShell, { once: true });
}
