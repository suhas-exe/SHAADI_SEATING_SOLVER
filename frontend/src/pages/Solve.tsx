import { useMemo } from "react";
import { ConflictList } from "../components/ConflictList";
import {
  GoldCard,
  PageHeader,
  StatCard,
  StatRow,
} from "../components/ui/Cards";
import { tabPath } from "../components/ui/TopNav";
import { downloadExportCsv } from "../lib/csv";
import {
  familyCount,
  hardRuleStats,
  PENALTY,
  softBreakdown,
} from "../lib/planStats";
import type { WeddingState } from "../state/useWedding";

interface SolveProps {
  ctx: WeddingState;
  onNavigate: (path: string) => void;
}

const fmt = (n: number) => n.toFixed(1);
const secs = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

export function Solve({ ctx, onNavigate }: SolveProps) {
  const { wedding, plan, hall, weddingId, busy, lastRun } = ctx;
  const guests = useMemo(() => wedding?.guests ?? [], [wedding]);
  const attending = guests.filter((g) => g.rsvp !== "no").length;
  const running = busy === "solve";

  const hard = useMemo(
    () => (plan ? hardRuleStats(guests, hall, plan) : null),
    [guests, hall, plan],
  );
  const soft = useMemo(
    () =>
      plan ? softBreakdown(guests, hall, plan, ctx.rsvpResult?.before) : null,
    [guests, hall, plan, ctx.rsvpResult],
  );
  const families = useMemo(() => familyCount(guests), [guests]);
  const seated = plan ? Object.keys(plan.assignments).length : 0;
  const clean = plan ? plan.score.hardBreaks === 0 : false;

  const stepState = running ? "is-running" : plan ? "is-done" : "is-pending";
  const steps = [
    {
      title: "Validate guest list",
      note: `${guests.length} guests · ${attending} attending`,
    },
    {
      title: "Solve",
      note: "Greedy start, then up to 20,000 moves and swaps",
    },
    {
      title: "Check rules",
      note: plan
        ? clean
          ? "All 4 hard rules met"
          : `${plan.score.hardBreaks} hard rule breaks`
        : "Capacity, keep-apart, wheelchair, children",
    },
    {
      title: "Save plan",
      note: plan ? `Version ${plan.version} saved` : "Saved as a new version",
    },
  ];

  const maxSoft = soft
    ? Math.max(soft.family, soft.elderly, soft.sides, soft.moves, 1)
    : 1;
  const softRows = soft
    ? [
        {
          label: "Keep families together",
          value: soft.family,
          note: `${PENALTY.familySplit} per extra table a family is split over · ${soft.splitFamilies} families split`,
        },
        {
          label: "Elderly in warm seats",
          value: soft.elderly,
          note: `${PENALTY.elderlyCold} × (1 − warmth) for each of ${soft.elderlyCount} elderly guests`,
        },
        {
          label: "Bride and groom sides on their own halves",
          value: soft.sides,
          note: `${PENALTY.wrongHalf} per guest on the wrong half`,
        },
        ...(soft.moves > 0
          ? [
              {
                label: "Late RSVP moves",
                value: soft.moves,
                note: `${PENALTY.moveCost} per guest moved to fit the late family`,
              },
            ]
          : []),
      ]
    : [];

  return (
    <main className="page">
      <PageHeader
        eyebrow="Step 3 of 3 · Solve"
        title={`Seat all ${attending} guests`}
        subtitle="Hardest guests first, then thousands of small swaps to lower the score. Runs in under 10 seconds."
        actions={
          <>
            {plan && (
              <span className={`pill ${clean ? "pill-green" : "pill-red"}`}>
                {clean ? "Plan found" : "Rules clash"}
              </span>
            )}
            <button
              type="button"
              className="btn btn-cta"
              disabled={running || guests.length === 0}
              onClick={() => void ctx.runSolve()}
            >
              {running ? (
                <>
                  <span className="spinner" aria-hidden="true" /> Seating{" "}
                  {attending} guests…
                </>
              ) : plan ? (
                "Run solver again"
              ) : (
                "Run solver"
              )}
            </button>
          </>
        }
      />

      {ctx.actionError && (
        <div className="banner banner-conflict" role="alert">
          {ctx.actionError}
        </div>
      )}

      <GoldCard
        title="Solver run"
        aside={
          running
            ? "Running…"
            : lastRun && plan
              ? `Finished in ${secs(lastRun.ms)} · plan version ${plan.version} saved`
              : plan
                ? `Plan version ${plan.version} loaded`
                : "Not run yet"
        }
      >
        <div className="steps-grid">
          {steps.map((s, i) => (
            <div key={s.title} className={`inner-card step-card ${stepState}`}>
              <div className="step-title">
                <span className="step-num">{i + 1}</span>
                {s.title}
              </div>
              <div className="bar" aria-hidden="true">
                <span
                  style={{ width: stepState === "is-pending" ? "0%" : "100%" }}
                />
              </div>
              <span className="muted small">{s.note}</span>
            </div>
          ))}
        </div>
      </GoldCard>

      <div style={{ height: "1.5rem" }} />

      {plan && <ConflictList conflicts={plan.conflicts} />}

      <StatRow>
        <StatCard
          label="Hard rules broken"
          value={plan ? plan.score.hardBreaks : "–"}
          tone={plan ? (clean ? "good" : "bad") : "default"}
          note={
            plan
              ? clean
                ? "Must be 0, and it is"
                : "Must be 0: see the fixes above"
              : "Must be 0"
          }
        />
        <StatCard
          label="Soft-rule score"
          value={plan ? fmt(plan.score.soft) : "–"}
          note="Lower is better"
        />
        <StatCard
          label="Families fully together"
          value={plan ? `${plan.score.familiesTogether} / ${families}` : "–"}
          note="The rest sit at neighbouring tables"
        />
        <StatCard
          label="Guests seated"
          value={`${seated} / ${attending}`}
          note={`${hall.tables.length} tables in the ${hall.name.toLowerCase()}`}
        />
      </StatRow>

      {plan && hard && soft && (
        <div className="layout-3">
          <GoldCard title="Hard rules">
            <div className="list-rows">
              <HardRule
                ok={hard.overCapacity === 0 && hard.unseated === 0}
                title="Table capacity"
                note={
                  hard.overCapacity === 0
                    ? "No table over its 8 or 10 seats"
                    : `${hard.overCapacity} guests over capacity`
                }
              />
              <HardRule
                ok={hard.keepApartBroken === 0}
                title="Keep apart"
                note={
                  hard.keepApartPairs === 0
                    ? "No keep-apart pairs in this guest list"
                    : hard.keepApartBroken === 0
                      ? `All ${hard.keepApartPairs} pairs apart${hard.closestPairTables !== null ? `, the closest pair is ${hard.closestPairTables} table${hard.closestPairTables === 1 ? "" : "s"} away` : ""}`
                      : `${hard.keepApartBroken} of ${hard.keepApartPairs} pairs share a table`
                }
              />
              <HardRule
                ok={hard.wheelchairOk === hard.wheelchairUsers}
                title="Wheelchair users at accessible tables"
                note={`${hard.wheelchairOk} of ${hard.wheelchairUsers} at accessible tables`}
              />
              <HardRule
                ok={hard.childrenOk === hard.children}
                title="Kids with a parent"
                note={
                  hard.childrenOk === hard.children
                    ? `All ${hard.children} children share a table with an adult from their family`
                    : `${hard.children - hard.childrenOk} children without a family adult`
                }
              />
            </div>
          </GoldCard>

          <GoldCard
            title={
              <>
                Soft-rule score <span className="muted">· lower is better</span>
              </>
            }
          >
            {softRows.map((r) => (
              <div key={r.label} className="penalty-row">
                <div className="penalty-head">
                  <span>{r.label}</span>
                  <span>{fmt(r.value)}</span>
                </div>
                <div className="bar" aria-hidden="true">
                  <span style={{ width: `${(r.value / maxSoft) * 100}%` }} />
                </div>
                <span className="muted small">{r.note}</span>
              </div>
            ))}
            <button
              type="button"
              className="btn btn-gold"
              onClick={() => onNavigate(tabPath(weddingId, "map"))}
            >
              Open the hall map
            </button>
          </GoldCard>

          <GoldCard title="Saved plan">
            <div className="version-row">
              <div>
                <strong>Version {plan.version}</strong>
                <div className="muted small">
                  {plan.moved.length > 0
                    ? `Late RSVP: ${plan.moved.length} guests moved`
                    : plan.locked.length > 0
                      ? `${plan.locked.length} guests pinned`
                      : "Solved from the guest list"}
                </div>
              </div>
              <span className="muted small">
                {lastRun
                  ? lastRun.at.toLocaleTimeString([], {
                      hour: "numeric",
                      minute: "2-digit",
                    })
                  : "Latest"}
              </span>
            </div>
            <p className="muted small" style={{ margin: "0.8rem 0 1rem" }}>
              Every solve, late RSVP and pin saves a new version. This screen
              shows the latest one.
            </p>
            <button
              type="button"
              className="btn btn-block"
              onClick={() => downloadExportCsv(guests, plan)}
            >
              Download plan as CSV
            </button>
          </GoldCard>
        </div>
      )}
    </main>
  );
}

function HardRule({
  ok,
  title,
  note,
}: {
  ok: boolean;
  title: string;
  note: string;
}) {
  return (
    <div className="inner-card rule-item">
      <span
        className={`check${ok ? "" : " is-bad"}`}
        aria-label={ok ? "Met" : "Broken"}
      >
        {ok ? "✓" : "!"}
      </span>
      <div>
        <strong>{title}</strong>
        <span className="muted">{note}</span>
      </div>
    </div>
  );
}
