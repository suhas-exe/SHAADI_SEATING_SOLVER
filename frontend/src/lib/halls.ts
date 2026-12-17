import type { Hall } from "../api/types";

const PREFERRED_ORDER = ["lawn_tent", "banquet_hall", "rooftop_terrace"];

const copiedHallModules = import.meta.glob<{ default: Hall }>(
  "../halls/*.json",
  { eager: true },
);

const mockHallModules = import.meta.glob<{ default: Hall }>(
  "../mocks/halls/*.json",
  { eager: true },
);

function extractHalls(modules: Record<string, { default: Hall }>): Hall[] {
  const list = Object.values(modules).map((m) => m.default);
  return list.sort((a, b) => {
    const ia = PREFERRED_ORDER.indexOf(a.id);
    const ib = PREFERRED_ORDER.indexOf(b.id);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.id.localeCompare(b.id);
  });
}

export function getHalls(): Hall[] {
  const copied = extractHalls(copiedHallModules);
  if (copied.length > 0) return copied;
  return extractHalls(mockHallModules);
}

export function getHallById(hallId: string): Hall | undefined {
  return getHalls().find((h) => h.id === hallId);
}
