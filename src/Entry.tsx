import { lazy, Suspense, useEffect, useState } from "react";
import { Appearance, watchAppearance } from "./Appearance";
import App from "./App";
import { AuthProvider } from "./auth/AuthProvider";

const Desk = lazy(() => import("./SampleDesk"));

export default function Entry() {
  const [route, go] = useState(location.hash);
  useEffect(watchAppearance, []);
  useEffect(() => {
    const change = () => go(location.hash);
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  const sample = route === "#sample";
  if (!sample) return <div className="private"><AuthProvider><App /></AuthProvider></div>;
  return (
    <div className="entry">
      <header>
        <a href="/" className="brand flex items-center gap-3"><img width="32" src="/favicon.svg" alt=""/>DocuMind</a>
        <Appearance />
        <a href="#signin">Sign in</a>
      </header>
      <main>
        <Suspense fallback={<p>Loading…</p>}><Desk sample /></Suspense>
        <footer>Synthetic SOP · No uploads or model calls. Sample decisions stay in this browser.</footer>
      </main>
    </div>
  );
}
