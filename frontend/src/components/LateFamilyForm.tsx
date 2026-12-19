import { useState } from "react";
import type { Guest, GuestRow } from "../api/types";
import { parseLateRsvpCsvRows } from "../lib/csv";
import { GoldCard } from "./ui/Cards";

interface LateFamilyFormProps {
  existingGuests: Guest[];
  busy: boolean;
  onSubmit: (rows: GuestRow[]) => Promise<unknown>;
}

interface MemberDraft {
  name: string;
  age_group: "adult" | "elderly" | "child";
  wheelchair: boolean;
}

/** The demo family (data/late_family_sharma.json), so the video needs no typing. */
const DEMO_FAMILY: MemberDraft[] = [
  { name: "Shanti Devi Sharma", age_group: "elderly", wheelchair: true },
  { name: "Suresh Sharma", age_group: "adult", wheelchair: false },
  { name: "Meena Sharma", age_group: "adult", wheelchair: false },
  { name: "Rohan Sharma", age_group: "adult", wheelchair: false },
  { name: "Aarav Sharma", age_group: "child", wheelchair: false },
  { name: "Diya Sharma", age_group: "child", wheelchair: false },
];

export function nextGuestIdNumber(guests: Guest[]): number {
  let max = 0;
  for (const g of guests) {
    const m = /^G(\d+)$/i.exec(g.guest_id.trim());
    if (m) max = Math.max(max, Number.parseInt(m[1], 10));
  }
  return max + 1;
}

export function nextFamilyGroup(surname: string, guests: Guest[]): string {
  const clean =
    surname
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "_") || "LATE";
  const prefix = `${clean}_`;
  let maxSuffix = 0;
  for (const g of guests) {
    if (g.family_group.toUpperCase().startsWith(prefix)) {
      const n = Number.parseInt(g.family_group.slice(prefix.length), 10);
      if (!Number.isNaN(n)) maxSuffix = Math.max(maxSuffix, n);
    }
  }
  return `${clean}_${maxSuffix + 1}`;
}

/** "Name (G002)" in the keep-apart box -> "G002"; also accepts a bare id. */
function pickGuestId(raw: string, guests: Guest[]): string | null {
  const text = raw.trim();
  if (!text) return null;
  const m = /\(([^()]+)\)\s*$/.exec(text);
  const id = m ? m[1] : text;
  const byId = guests.find(
    (g) => g.guest_id.toLowerCase() === id.toLowerCase(),
  );
  if (byId) return byId.guest_id;
  const byName = guests.filter(
    (g) => g.name.toLowerCase() === text.toLowerCase(),
  );
  return byName.length === 1 ? byName[0].guest_id : null;
}

export function LateFamilyForm({
  existingGuests,
  busy,
  onSubmit,
}: LateFamilyFormProps) {
  const [mode, setMode] = useState<"form" | "csv">("form");
  const [surname, setSurname] = useState("Sharma");
  const [side, setSide] = useState<"bride" | "groom">("bride");
  const [members, setMembers] = useState<MemberDraft[]>(DEMO_FAMILY);
  const [apartFrom, setApartFrom] = useState("");
  const [csvText, setCsvText] = useState("");
  const [error, setError] = useState<string | null>(null);

  const named = members.filter((m) => m.name.trim());
  const update = (i: number, patch: Partial<MemberDraft>) =>
    setMembers((prev) =>
      prev.map((m, j) => (j === i ? { ...m, ...patch } : m)),
    );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (mode === "csv") {
      const parsed = parseLateRsvpCsvRows(csvText);
      if (parsed.error || parsed.rows.length === 0) {
        setError(parsed.error ?? "Paste at least one valid CSV row.");
        return;
      }
      await onSubmit(parsed.rows);
      return;
    }
    if (!surname.trim()) {
      setError("Enter the family name.");
      return;
    }
    if (named.length === 0) {
      setError("Add at least one family member with a name.");
      return;
    }
    if (
      named.some((m) => m.age_group === "child") &&
      !named.some((m) => m.age_group !== "child")
    ) {
      setError(
        "A child needs an adult from their family at the table: add one.",
      );
      return;
    }
    let apartId = "";
    if (apartFrom.trim()) {
      const id = pickGuestId(apartFrom, existingGuests);
      if (!id) {
        setError(
          `No single guest matches "${apartFrom}". Pick a name from the list.`,
        );
        return;
      }
      apartId = id;
    }
    let next = nextGuestIdNumber(existingGuests);
    const familyGroup = nextFamilyGroup(surname, existingGuests);
    const rows: GuestRow[] = named.map((m) => ({
      guest_id: `G${String(next++).padStart(3, "0")}`,
      name: m.name.trim(),
      family_group: familyGroup,
      side,
      age_group: m.age_group,
      wheelchair: m.wheelchair ? "yes" : "no",
      keep_apart_with: apartId,
      rsvp: "late",
    }));
    await onSubmit(rows);
  }

  return (
    <GoldCard
      title="New family"
      aside={
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => setMode(mode === "form" ? "csv" : "form")}
        >
          {mode === "form" ? "Paste CSV rows" : "Use the form"}
        </button>
      }
    >
      <form className="stack" onSubmit={handleSubmit}>
        {mode === "form" ? (
          <>
            <div className="field">
              <label className="field-label" htmlFor="late-surname">
                Family name
              </label>
              <input
                id="late-surname"
                className="input"
                value={surname}
                onChange={(e) => setSurname(e.target.value)}
              />
            </div>
            <fieldset
              className="field"
              style={{ border: 0, padding: 0, margin: 0 }}
            >
              <legend className="field-label">Side</legend>
              <div className="radio-row">
                {(["bride", "groom"] as const).map((s) => (
                  <label key={s}>
                    <input
                      type="radio"
                      name="late-side"
                      checked={side === s}
                      onChange={() => setSide(s)}
                    />
                    {s === "bride" ? "Bride" : "Groom"}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="field">
              <span className="field-label">Members ({named.length})</span>
              {members.map((m, i) => (
                <div key={i} className="member-row">
                  <input
                    className="input"
                    aria-label={`Member ${i + 1} name`}
                    placeholder="Full name"
                    value={m.name}
                    onChange={(e) => update(i, { name: e.target.value })}
                  />
                  <select
                    className="input"
                    aria-label={`Member ${i + 1} age group`}
                    value={m.age_group}
                    onChange={(e) =>
                      update(i, {
                        age_group: e.target.value as MemberDraft["age_group"],
                      })
                    }
                  >
                    <option value="adult">Adult</option>
                    <option value="elderly">Elderly</option>
                    <option value="child">Child</option>
                  </select>
                  <label className="check-label-inline">
                    <input
                      type="checkbox"
                      checked={m.wheelchair}
                      onChange={(e) =>
                        update(i, { wheelchair: e.target.checked })
                      }
                    />
                    Wheelchair
                  </label>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    aria-label={`Remove member ${i + 1}`}
                    disabled={members.length === 1}
                    onClick={() =>
                      setMembers((prev) => prev.filter((_, j) => j !== i))
                    }
                  >
                    ✕
                  </button>
                </div>
              ))}
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ alignSelf: "flex-start" }}
                onClick={() =>
                  setMembers((prev) => [
                    ...prev,
                    { name: "", age_group: "adult", wheelchair: false },
                  ])
                }
              >
                + Add a member
              </button>
            </div>
            <div className="field">
              <label className="field-label" htmlFor="late-apart">
                Keep apart from (optional)
              </label>
              <input
                id="late-apart"
                className="input"
                list="late-apart-guests"
                placeholder="Start typing a guest's name"
                value={apartFrom}
                onChange={(e) => setApartFrom(e.target.value)}
              />
              <datalist id="late-apart-guests">
                {existingGuests.map((g) => (
                  <option
                    key={g.guest_id}
                    value={`${g.name} (${g.guest_id})`}
                  />
                ))}
              </datalist>
            </div>
          </>
        ) : (
          <div className="field">
            <label className="field-label" htmlFor="late-csv">
              CSV rows with the 8 columns: guest_id, name, family_group, side,
              age_group, wheelchair, keep_apart_with, rsvp
            </label>
            <textarea
              id="late-csv"
              className="input textarea"
              rows={6}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder="G401,Shanti Devi Sharma,SHARMA_9,bride,elderly,yes,,late"
            />
          </div>
        )}

        {error && (
          <p className="error-text" role="alert">
            {error}
          </p>
        )}

        <button type="submit" className="btn btn-cta btn-block" disabled={busy}>
          {busy ? (
            <>
              <span className="spinner" aria-hidden="true" /> Finding seats…
            </>
          ) : mode === "form" ? (
            `Find seats for ${named.length} guest${named.length === 1 ? "" : "s"}`
          ) : (
            "Find seats"
          )}
        </button>
      </form>
    </GoldCard>
  );
}
