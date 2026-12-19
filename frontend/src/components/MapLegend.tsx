import { WheelchairIcon } from "./TableGrid";
import { GoldCard } from "./ui/Cards";

const SEATS: [string, string][] = [
  ["Guest seated", "var(--seat-seated)"],
  ["Empty", "var(--seat-empty)"],
  ["Selected", "var(--seat-selected)"],
  ["Late RSVP", "var(--seat-late)"],
  ["Moved", "var(--seat-moved)"],
];

export function MapLegend() {
  return (
    <GoldCard title={<span className="eyebrow">Seats</span>} ornate={false}>
      <div className="legend-grid">
        {SEATS.map(([label, color]) => (
          <span key={label} className="legend-item">
            <span className="legend-swatch" style={{ background: color }} />
            {label}
          </span>
        ))}
        <span className="legend-item">
          <WheelchairIcon size={16} /> Accessible table
        </span>
        <span className="legend-item">
          <span
            className="legend-swatch"
            style={{ background: "rgb(246, 214, 172)" }}
          />
          Warm table
        </span>
        <span className="legend-item">
          <span
            className="legend-swatch"
            style={{ background: "rgb(205, 220, 236)" }}
          />
          Cold table (near the door)
        </span>
        <span className="legend-item">
          <span className="heater-icon" aria-hidden="true">
            ●
          </span>
          Heater
        </span>
      </div>
    </GoldCard>
  );
}
