export function Legend() {
  return (
    <div className="legend">
      <div className="legend-warmth">
        <span>Cold (near doors)</span>
        <div
          className="legend-gradient"
          title="Warmth scale: 0.00 (cold blue, near doors) to 1.00 (warm amber, near heaters)"
        />
        <span>Warm (near heaters)</span>
      </div>
      <div className="legend-badges">
        <span>♿ Accessible table</span>
        <span>📌 Pinned guest</span>
        <span className="legend-moved-chip">Moved table</span>
      </div>
    </div>
  );
}
