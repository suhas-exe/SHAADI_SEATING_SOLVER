import { useMemo, useRef, useState } from "react";
import { ApiError, createWedding, parseRule } from "../api/client";
import type { Guest, ParsedRule } from "../api/types";
import { GoldCard, PageHeader } from "../components/ui/Cards";
import { tabPath } from "../components/ui/TopNav";
import { getCoupleTitle, setCoupleTitle } from "../lib/coupleTitle";
import { guestsToRows, withKeepApart } from "../lib/guests";
import { keepApartPairs, PENALTY } from "../lib/planStats";
import type { WeddingState } from "../state/useWedding";

interface RulesProps {
  ctx: WeddingState;
  onNavigate: (path: string, opts?: { remount?: boolean }) => void;
}

const HARD_RULES = [
  ["Table capacity", "No table goes over its 8 or 10 seats"],
  ["Keep apart", "The two guests of a pair never share a table"],
  ["Wheelchair users near the exit", "Only at tables marked accessible"],
  ["Kids with a parent", "Every child sits with an adult from their family"],
] as const;

const SOFT_RULES = [
  {
    name: "Keep families together",
    weight: `${PENALTY.familySplit} per extra table`,
    note: "A family of 12 may split over 2 neighbouring tables",
    level: 0.35,
  },
  {
    name: "Elderly in warm seats",
    weight: `${PENALTY.elderlyCold} × coldness`,
    note: "Nani and Dadaji away from the entrance draught",
    level: 0.7,
  },
  {
    name: "Bride and groom sides",
    weight: `${PENALTY.wrongHalf} per guest`,
    note: "Each side mostly on its own half of the hall",
    level: 0.07,
  },
  {
    name: "Late RSVP moves",
    weight: `${PENALTY.moveCost} per move · max ${PENALTY.maxMoves}`,
    note: "Moves guests already seated only when it must",
    level: 0.52,
  },
];

/** "Raju Verma (G002)" -> "G002"; a bare id or a unique exact name also work. */
function resolveGuest(raw: string, guests: Guest[]): Guest | null {
  const text = raw.trim();
  if (!text) return null;
  const m = /\(([^()]+)\)\s*$/.exec(text);
  const id = (m ? m[1] : text).toLowerCase();
  const byId = guests.find((g) => g.guest_id.toLowerCase() === id);
  if (byId) return byId;
  const byName = guests.filter(
    (g) => g.name.toLowerCase() === text.toLowerCase(),
  );
  return byName.length === 1 ? byName[0] : null;
}

export function Rules({ ctx, onNavigate }: RulesProps) {
  const { wedding, weddingId } = ctx;
  const guests = useMemo(() => wedding?.guests ?? [], [wedding]);
  const byId = useMemo(
    () => new Map(guests.map((g) => [g.guest_id, g])),
    [guests],
  );
  const pairs = useMemo(() => keepApartPairs(guests), [guests]);

  const [text, setText] = useState("");
  const [rule, setRule] = useState<ParsedRule | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<"parse" | "save" | null>(null);
  const [pairA, setPairA] = useState("");
  const [pairB, setPairB] = useState("");
  const [pairError, setPairError] = useState<string | null>(null);
  const [addingPair, setAddingPair] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const justAdded = new URLSearchParams(window.location.search).get("added");

  async function turnIntoRule(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy("parse");
    setParseError(null);
    setNotice(null);
    setRule(null);
    try {
      const res = await parseRule(weddingId, text.trim());
      setRule(res.rule);
    } catch (err) {
      if (
        err instanceof ApiError &&
        (err.status === 404 || err.status === 405)
      ) {
        setParseError(
          "The plain-words rule reader isn't switched on for this server yet. Add the pair with the list on the right instead.",
        );
      } else if (err instanceof ApiError && err.status === 400) {
        setParseError(
          `${err.message} Try "Keep <name> away from <name>" with names from the guest list.`,
        );
      } else {
        setParseError(
          err instanceof ApiError ? err.message : "Could not read that rule.",
        );
      }
    } finally {
      setBusy(null);
    }
  }

  /**
   * The API has no "save rule" call, so a confirmed pair re-creates the wedding (a new
   * id, no plan). A pair that is already a rule changes nothing, so it is not re-created.
   */
  async function saveKeepApart(a: string, b: string, from: "rule" | "pair") {
    if (!wedding) return;
    const exists = pairs.some(
      ([x, y]) =>
        (x.guest_id === a && y.guest_id === b) ||
        (x.guest_id === b && y.guest_id === a),
    );
    if (exists) {
      const names = [a, b].map((id) => byId.get(id)?.name ?? id).join(" and ");
      const msg = `${names} are already kept apart. Nothing to add.`;
      if (from === "rule") {
        setRule(null);
        setNotice(msg);
      } else {
        setPairError(msg);
      }
      return;
    }
    setBusy("save");
    try {
      const rows = withKeepApart(guestsToRows(wedding.guests), a, b);
      const res = await createWedding(wedding.hallId, rows);
      // A new wedding id: carry the couple's title over (it is stored per id).
      setCoupleTitle(res.weddingId, getCoupleTitle(weddingId));
      onNavigate(`${tabPath(res.weddingId, "rules")}?added=${a}-${b}`, {
        remount: true,
      });
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.message : "Could not save the rule.";
      setParseError(msg);
      setPairError(msg);
    } finally {
      setBusy(null);
    }
  }

  function addPair(e: React.FormEvent) {
    e.preventDefault();
    const a = resolveGuest(pairA, guests);
    const b = resolveGuest(pairB, guests);
    if (!a || !b) {
      setPairError("Pick both guests from the list.");
      return;
    }
    if (a.guest_id === b.guest_id) {
      setPairError("Pick two different guests.");
      return;
    }
    setPairError(null);
    void saveKeepApart(a.guest_id, b.guest_id, "pair");
  }

  const ruleGuests = rule ? rule.guestIds.map((id) => byId.get(id)) : [];

  return (
    <main className="page">
      <PageHeader
        eyebrow="Step 2 of 3 · Rules"
        title="Family politics, written down"
        subtitle="Hard rules are never broken. Soft rules are traded off against each other, with fixed weights."
        actions={
          <button
            type="button"
            className="btn btn-cta"
            onClick={() => onNavigate(tabPath(weddingId, "solve"))}
          >
            Next: solve →
          </button>
        }
      />

      {justAdded && (
        <div className="banner banner-success" role="status">
          ✓ Keep-apart rule saved for {justAdded.replace("-", " and ")}. Solve
          again to apply it. This is a new wedding link, so reprint the QR card
          if you printed one before.
        </div>
      )}

      <GoldCard title="Add a rule in plain words" className="rule-card">
        <p className="muted">Write it the way you'd say it to a cousin.</p>
        <form className="rule-input-row" onSubmit={turnIntoRule}>
          <input
            ref={input}
            className="input input-lg"
            aria-label="Rule in plain words"
            placeholder="Keep Raju Verma away from Mohan Verma"
            value={text}
            maxLength={200}
            onChange={(e) => setText(e.target.value)}
          />
          <button
            type="submit"
            className="btn btn-gold"
            disabled={busy !== null || !text.trim()}
          >
            {busy === "parse" ? "Reading…" : "Turn into a rule"}
          </button>
        </form>
        {parseError && (
          <p className="error-text" role="alert">
            {parseError}
          </p>
        )}
        {notice && (
          <p className="muted" role="status">
            ✓ {notice}
          </p>
        )}
        {rule && (
          <div className="check-card" role="status">
            <span className="check-label">CHECK THIS</span>
            <span className="check-rule">
              <span className="rule-type">
                {rule.type === "keep_apart" ? "Keep apart" : "Keep together"}
              </span>{" "}
              ·{" "}
              {ruleGuests
                .map((g, i) =>
                  g ? `${g.name} (${g.guest_id})` : rule.guestIds[i],
                )
                .join(" and ")}{" "}
              · {rule.type === "keep_apart" ? "hard rule" : "soft rule"}
            </span>
            {rule.type === "keep_apart" ? (
              <button
                type="button"
                className="btn btn-cta btn-sm"
                disabled={busy !== null}
                onClick={() =>
                  saveKeepApart(rule.guestIds[0], rule.guestIds[1], "rule")
                }
              >
                {busy === "save" ? "Saving…" : "Add rule"}
              </button>
            ) : (
              <span className="muted small">
                Keep-together rules can't be saved yet: give the guests the same
                family_group in the CSV.
              </span>
            )}
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setRule(null);
                input.current?.focus();
              }}
            >
              Edit
            </button>
          </div>
        )}
      </GoldCard>

      <div style={{ height: "1.5rem" }} />

      <div className="layout-3">
        <GoldCard
          title={
            <>
              Hard rules <span className="muted">· always kept</span>
            </>
          }
        >
          <div className="list-rows">
            {HARD_RULES.map(([title, note]) => (
              <div key={title} className="inner-card rule-item">
                <span className="lock-icon" aria-hidden="true">
                  🔒
                </span>
                <div>
                  <strong>{title}</strong>
                  <span className="muted">{note}</span>
                </div>
              </div>
            ))}
          </div>
        </GoldCard>

        <GoldCard
          title={
            <>
              Soft rules <span className="muted">· fixed weights</span>
            </>
          }
        >
          {SOFT_RULES.map((r) => (
            <div key={r.name} className="penalty-row">
              <div className="penalty-head">
                <span>{r.name}</span>
                <span>{r.weight}</span>
              </div>
              <div className="bar" aria-hidden="true">
                <span style={{ width: `${r.level * 100}%` }} />
              </div>
              <span className="muted small">{r.note}</span>
            </div>
          ))}
        </GoldCard>

        <GoldCard
          title="Keep-apart pairs"
          aside={`${pairs.length} pair${pairs.length === 1 ? "" : "s"}`}
        >
          <div className="list-rows">
            {pairs.map(([a, b]) => (
              <div key={`${a.guest_id}-${b.guest_id}`} className="pair-row">
                <span>{a.name}</span>
                <span className="pair-x" aria-label="kept apart from">
                  ✕
                </span>
                <span>{b.name}</span>
              </div>
            ))}
            {addingPair ? (
              <form className="add-pair stack" onSubmit={addPair}>
                <datalist id="pair-guests">
                  {guests.map((g) => (
                    <option
                      key={g.guest_id}
                      value={`${g.name} (${g.guest_id})`}
                    />
                  ))}
                </datalist>
                <input
                  className="input"
                  list="pair-guests"
                  aria-label="First guest"
                  placeholder="First guest"
                  value={pairA}
                  onChange={(e) => setPairA(e.target.value)}
                />
                <input
                  className="input"
                  list="pair-guests"
                  aria-label="Second guest"
                  placeholder="Second guest"
                  value={pairB}
                  onChange={(e) => setPairB(e.target.value)}
                />
                {pairError && (
                  <p className="error-text" role="alert">
                    {pairError}
                  </p>
                )}
                <div className="row-gap">
                  <button
                    type="submit"
                    className="btn btn-cta btn-sm"
                    disabled={busy !== null}
                  >
                    {busy === "save" ? "Saving…" : "Keep them apart"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setAddingPair(false)}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <button
                type="button"
                className="btn add-pair"
                onClick={() => setAddingPair(true)}
              >
                Add a pair
              </button>
            )}
          </div>
        </GoldCard>
      </div>
    </main>
  );
}
