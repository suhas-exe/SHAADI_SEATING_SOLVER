import type { Conflict } from "../api/types";

interface ConflictListProps {
  conflicts: Conflict[];
}

export function ConflictList({ conflicts }: ConflictListProps) {
  if (conflicts.length === 0) return null;

  return (
    <div className="banner banner-conflict" role="alert">
      <strong>Rule conflicts ({conflicts.length})</strong>
      <ul className="conflict-list">
        {conflicts.map((c, idx) => (
          <li key={`${c.rule}-${idx}`}>
            <div>{c.message}</div>
            <div className="small">
              <strong>Suggested fix:</strong> {c.suggestedFix}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
