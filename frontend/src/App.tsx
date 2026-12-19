import { useCallback, useEffect, useState } from "react";
import { isOfflineDemo } from "./api/client";
import { TopNav, type Tab } from "./components/ui/TopNav";
import { FindSeatTab } from "./pages/FindSeatTab";
import { GuestsHall } from "./pages/GuestsHall";
import { HallMapPage } from "./pages/HallMapPage";
import { LateRsvp } from "./pages/LateRsvp";
import { PrintCard } from "./pages/PrintCard";
import { Rules } from "./pages/Rules";
import { Seat } from "./pages/Seat";
import { Solve } from "./pages/Solve";
import { useWedding } from "./state/useWedding";
import { PageOrnaments } from "./theme/Ornaments";

export type Navigate = (path: string, opts?: { remount?: boolean }) => void;

const TAB_IDS: Tab[] = ["guests", "rules", "solve", "map", "rsvp", "seat"];

type Route =
  | { page: "start" }
  | { page: "wedding"; weddingId: string; tab: Tab | null }
  | { page: "print"; weddingId: string }
  | { page: "seat"; weddingId: string };

export function matchRoute(pathname: string): Route {
  const clean = pathname.replace(/\/+$/, "") || "/";
  const seat = /^\/seat\/([^/]+)$/.exec(clean);
  if (seat) return { page: "seat", weddingId: decodeURIComponent(seat[1]) };
  const w = /^\/w\/([^/]+)(?:\/([^/]+))?$/.exec(clean);
  if (w) {
    const weddingId = decodeURIComponent(w[1]);
    if (w[2] === "qr") return { page: "print", weddingId };
    const tab = TAB_IDS.includes(w[2] as Tab) ? (w[2] as Tab) : null;
    return { page: "wedding", weddingId, tab };
  }
  return { page: "start" };
}

export function App() {
  const [location, setLocation] = useState(
    () => `${window.location.pathname}${window.location.search}`,
  );
  // Bumped to reload a wedding whose id did not change (offline demo re-creates in place).
  const [generation, setGeneration] = useState(0);

  useEffect(() => {
    const onPop = () =>
      setLocation(`${window.location.pathname}${window.location.search}`);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const navigate: Navigate = useCallback((nextPath, opts) => {
    let target = nextPath;
    if (isOfflineDemo() && !target.includes("demo=offline")) {
      target += target.includes("?") ? "&demo=offline" : "?demo=offline";
    }
    window.history.pushState({}, "", target);
    window.scrollTo(0, 0);
    setLocation(`${window.location.pathname}${window.location.search}`);
    if (opts?.remount) setGeneration((g) => g + 1);
  }, []);

  const route = matchRoute(location.split("?")[0]);

  if (route.page === "seat") {
    return <Seat key={route.weddingId} weddingId={route.weddingId} />;
  }

  return (
    <>
      <PageOrnaments />
      <div className="app-shell">
        {route.page === "start" ? (
          <>
            <TopNav
              weddingId={null}
              active="guests"
              hasPlan={false}
              onNavigate={navigate}
            />
            <GuestsHall
              key={`start-${generation}`}
              ctx={null}
              onNavigate={navigate}
            />
          </>
        ) : (
          <WeddingRoute
            key={`${route.weddingId}-${generation}`}
            weddingId={route.weddingId}
            tab={route.page === "print" ? "print" : route.tab}
            onNavigate={navigate}
          />
        )}
      </div>
    </>
  );
}

interface WeddingRouteProps {
  weddingId: string;
  tab: Tab | "print" | null;
  onNavigate: Navigate;
}

function WeddingRoute({ weddingId, tab, onNavigate }: WeddingRouteProps) {
  const ctx = useWedding(weddingId);
  // `/w/{id}` opens the map when there is a plan, else Solve.
  const active: Tab | "print" = tab ?? (ctx.plan ? "map" : "solve");

  if (active === "print") {
    return <PrintCard ctx={ctx} onNavigate={onNavigate} />;
  }

  let body;
  if (ctx.loading) {
    body = (
      <div className="gold-card loading-card" role="status">
        <span className="spinner" aria-hidden="true" /> Loading wedding{" "}
        {weddingId}…
      </div>
    );
  } else if (ctx.loadError || !ctx.wedding) {
    body = (
      <div className="banner banner-conflict loading-card" role="alert">
        <strong>{ctx.loadError ?? "Wedding not found."}</strong>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => onNavigate("/")}
        >
          Start again
        </button>
      </div>
    );
  } else {
    switch (active) {
      case "guests":
        body = <GuestsHall ctx={ctx} onNavigate={onNavigate} />;
        break;
      case "rules":
        body = <Rules ctx={ctx} onNavigate={onNavigate} />;
        break;
      case "solve":
        body = <Solve ctx={ctx} onNavigate={onNavigate} />;
        break;
      case "map":
        body = <HallMapPage ctx={ctx} onNavigate={onNavigate} />;
        break;
      case "rsvp":
        body = <LateRsvp ctx={ctx} onNavigate={onNavigate} />;
        break;
      case "seat":
        body = <FindSeatTab ctx={ctx} onNavigate={onNavigate} />;
        break;
    }
  }

  return (
    <>
      <TopNav
        weddingId={weddingId}
        active={active}
        hasPlan={Boolean(ctx.plan)}
        onNavigate={onNavigate}
      />
      {body}
    </>
  );
}

export default App;
