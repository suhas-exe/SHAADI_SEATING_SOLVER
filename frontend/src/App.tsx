import { useCallback, useEffect, useState } from "react";
import { isOfflineDemo } from "./api/client";
import { Home } from "./pages/Home";
import { Planner } from "./pages/Planner";
import { Seat } from "./pages/Seat";

function matchRoute(pathname: string) {
  const clean = pathname.replace(/\/+$/, "") || "/";
  const plannerMatch = /^\/w\/([^/]+)$/.exec(clean);
  if (plannerMatch) {
    return {
      page: "planner" as const,
      weddingId: decodeURIComponent(plannerMatch[1]),
    };
  }
  const seatMatch = /^\/seat\/([^/]+)$/.exec(clean);
  if (seatMatch) {
    return {
      page: "seat" as const,
      weddingId: decodeURIComponent(seatMatch[1]),
    };
  }
  return { page: "home" as const, weddingId: null };
}

export function App() {
  const [locationKey, setLocationKey] = useState(
    () => `${window.location.pathname}${window.location.search}`,
  );

  useEffect(() => {
    const onPopState = () => {
      setLocationKey(`${window.location.pathname}${window.location.search}`);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const navigate = useCallback((nextPath: string) => {
    let target = nextPath;
    if (isOfflineDemo() && !target.includes("demo=offline")) {
      target += target.includes("?") ? "&demo=offline" : "?demo=offline";
    }
    window.history.pushState({}, "", target);
    setLocationKey(`${window.location.pathname}${window.location.search}`);
  }, []);

  const route = matchRoute(window.location.pathname);
  const offline = isOfflineDemo();
  const usingMocks = import.meta.env.VITE_USE_MOCKS === "true";

  // Keep locationKey referenced so route re-renders on navigation
  void locationKey;

  return (
    <div className="app-shell">
      <header className="app-header">
        <a
          href="/"
          className="brand-link"
          onClick={(e) => {
            e.preventDefault();
            navigate("/");
          }}
        >
          Shaadi Seating Solver
        </a>
        <div className="header-badges">
          {offline ? (
            <span className="badge badge-amber">Offline Demo Mode</span>
          ) : usingMocks ? (
            <span className="badge badge-slate">Mock API</span>
          ) : null}
        </div>
      </header>

      {route.page === "home" && <Home onNavigate={navigate} />}
      {route.page === "planner" && route.weddingId && (
        <Planner
          key={route.weddingId}
          weddingId={route.weddingId}
          onNavigate={navigate}
        />
      )}
      {route.page === "seat" && route.weddingId && (
        <Seat weddingId={route.weddingId} />
      )}
    </div>
  );
}

export default App;
