import { isOfflineDemo } from "../../api/client";
import { LogoMark } from "../../theme/Ornaments";

export type Tab = "guests" | "rules" | "solve" | "map" | "rsvp" | "seat";

export const TABS: { id: Tab; label: string; needsPlan?: boolean }[] = [
  { id: "guests", label: "Guests & hall" },
  { id: "rules", label: "Rules" },
  { id: "solve", label: "Solve" },
  { id: "map", label: "Hall map" },
  { id: "rsvp", label: "Late RSVP", needsPlan: true },
  { id: "seat", label: "Find your seat", needsPlan: true },
];

interface TopNavProps {
  weddingId: string | null;
  active: Tab;
  hasPlan: boolean;
  onNavigate: (path: string) => void;
}

export function tabPath(weddingId: string, tab: Tab): string {
  return `/w/${encodeURIComponent(weddingId)}/${tab}`;
}

export function TopNav({
  weddingId,
  active,
  hasPlan,
  onNavigate,
}: TopNavProps) {
  const offline = isOfflineDemo();
  const mocks = import.meta.env.VITE_USE_MOCKS === "true";
  return (
    <header className="topnav">
      <a
        href="/"
        className="brand"
        onClick={(e) => {
          e.preventDefault();
          onNavigate("/");
        }}
      >
        <LogoMark className="brand-mark" />
        <span>Shaadi Seating Solver</span>
      </a>
      <nav className="topnav-tabs" aria-label="Planner steps">
        {TABS.map((t) => {
          const disabled =
            (!weddingId && t.id !== "guests") || (t.needsPlan && !hasPlan);
          const href = weddingId ? tabPath(weddingId, t.id) : "/";
          return (
            <a
              key={t.id}
              href={disabled ? undefined : href}
              aria-current={t.id === active ? "page" : undefined}
              aria-disabled={disabled || undefined}
              title={
                disabled
                  ? weddingId
                    ? "Solve the plan first"
                    : "Load a guest list first"
                  : undefined
              }
              className={`topnav-tab${t.id === active ? " is-active" : ""}${disabled ? " is-disabled" : ""}`}
              onClick={(e) => {
                e.preventDefault();
                if (!disabled) onNavigate(href);
              }}
            >
              {t.label}
            </a>
          );
        })}
      </nav>
      <div className="topnav-meta">
        {offline ? (
          <span className="pill pill-amber">Offline demo</span>
        ) : mocks ? (
          <span className="pill">Mock API</span>
        ) : null}
        {weddingId && (
          <span className="topnav-wedding">
            Wedding <strong>{weddingId}</strong>
          </span>
        )}
      </div>
    </header>
  );
}
