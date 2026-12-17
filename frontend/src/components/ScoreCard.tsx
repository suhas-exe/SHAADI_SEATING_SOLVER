import type { Guest, Plan } from "../api/types";

interface ScoreCardProps {
  plan: Plan;
  guests: Guest[];
}

export function ScoreCard({ plan, guests }: ScoreCardProps) {
  const seatedCount = Object.keys(plan.assignments).length;
  const { hardBreaks, soft, familiesTogether } = plan.score;
  const isClean = hardBreaks === 0;

  return (
    <div className="card score-card">
      <div className="score-header">
        <h3>Plan Score</h3>
        <span className={`badge ${isClean ? "badge-green" : "badge-red"}`}>
          {isClean
            ? "0 rules broken"
            : `${hardBreaks} rule${hardBreaks === 1 ? "" : "s"} broken`}
        </span>
      </div>
      <div className="score-grid">
        <div className="score-metric">
          <span className="score-label">Hard breaks</span>
          <strong className={isClean ? "text-green" : "text-red"}>
            {hardBreaks}
          </strong>
        </div>
        <div className="score-metric">
          <span className="score-label">Soft score</span>
          <strong>{soft.toFixed(1)}</strong>
        </div>
        <div className="score-metric">
          <span className="score-label">Families together</span>
          <strong>{familiesTogether}</strong>
        </div>
        <div className="score-metric">
          <span className="score-label">Seated / total</span>
          <strong>
            {seatedCount} / {guests.length}
          </strong>
        </div>
      </div>
    </div>
  );
}
