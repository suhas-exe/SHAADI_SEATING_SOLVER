import type { Hall } from "../api/types";

export function computeWarmth(hall: Hall): Record<string, number> {
  if (hall.tables.length === 0) return {};
  const D = Math.hypot(hall.width, hall.height);
  const nearest = (x: number, y: number, type: string) => {
    const fs = hall.features.filter((f) => f.type === type);
    return fs.length
      ? Math.min(...fs.map((f) => Math.hypot(f.x - x, f.y - y)))
      : null;
  };
  const raw = hall.tables.map((t) => {
    const dh = nearest(t.x, t.y, "heater");
    const dd = nearest(t.x, t.y, "door");
    return (dh === null ? 0 : 1 - dh / D) - (dd === null ? 0 : 1 - dd / D);
  });
  const min = Math.min(...raw);
  const max = Math.max(...raw);
  return Object.fromEntries(
    hall.tables.map((t, i) => [
      t.id,
      max === min ? 0.5 : (raw[i] - min) / (max - min),
    ]),
  );
}

/** 0 = cold blue, 1 = warm amber */
export const warmthColor = (w: number): string =>
  `hsl(${Math.round(210 - 175 * w)}, 75%, 55%)`;
