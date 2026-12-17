import { useState } from "react";
import type { Guest, GuestRow } from "../api/types";
import { parseLateRsvpCsvRows } from "../lib/csv";

interface RsvpFormProps {
  existingGuests: Guest[];
  busy: boolean;
  onSubmit: (guests: GuestRow[]) => Promise<void>;
}

interface MemberDraft {
  name: string;
  age_group: "adult" | "elderly" | "child";
  wheelchair: "no" | "yes";
}

function nextGuestIdNumber(guests: Guest[]): number {
  let max = 0;
  for (const g of guests) {
    const match = /^G(\d+)$/i.exec(g.guest_id.trim());
    if (match) {
      const n = Number.parseInt(match[1], 10);
      if (n > max) max = n;
    }
  }
  return max + 1;
}

function nextFamilyGroup(surname: string, guests: Guest[]): string {
  const clean =
    surname
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "_") || "LATE";
  let maxSuffix = 0;
  const prefix = `${clean}_`;
  for (const g of guests) {
    if (g.family_group.toUpperCase().startsWith(prefix)) {
      const num = Number.parseInt(g.family_group.slice(prefix.length), 10);
      if (!Number.isNaN(num) && num > maxSuffix) maxSuffix = num;
    }
  }
  return `${clean}_${maxSuffix + 1}`;
}

export function RsvpForm({ existingGuests, busy, onSubmit }: RsvpFormProps) {
  const [mode, setMode] = useState<"form" | "csv">("form");
  const [surname, setSurname] = useState("Sharma");
  const [side, setSide] = useState<"bride" | "groom">("bride");
  const [members, setMembers] = useState<MemberDraft[]>([
    { name: "Shanti Devi Sharma", age_group: "elderly", wheelchair: "yes" },
    { name: "Suresh Sharma", age_group: "adult", wheelchair: "no" },
  ]);
  const [csvText, setCsvText] = useState("");
  const [error, setError] = useState<string | null>(null);

  function addMember() {
    setMembers((prev) => [
      ...prev,
      { name: "", age_group: "adult", wheelchair: "no" },
    ]);
  }

  function updateMember(index: number, patch: Partial<MemberDraft>) {
    setMembers((prev) =>
      prev.map((m, i) => (i === index ? { ...m, ...patch } : m)),
    );
  }

  function removeMember(index: number) {
    setMembers((prev) => prev.filter((_, i) => i !== index));
  }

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
      setCsvText("");
      return;
    }

    if (!surname.trim()) {
      setError("Enter a family surname.");
      return;
    }
    const validMembers = members.filter((m) => m.name.trim().length > 0);
    if (validMembers.length === 0) {
      setError("Add at least one family member with a name.");
      return;
    }

    let nextId = nextGuestIdNumber(existingGuests);
    const familyGroup = nextFamilyGroup(surname, existingGuests);
    const rows: GuestRow[] = validMembers.map((m) => {
      const guestId = `G${String(nextId++).padStart(3, "0")}`;
      return {
        guest_id: guestId,
        name: m.name.trim(),
        family_group: familyGroup,
        side,
        age_group: m.age_group,
        wheelchair: m.wheelchair,
        keep_apart_with: "",
        rsvp: "late",
      };
    });

    await onSubmit(rows);
  }

  return (
    <form className="card rsvp-form" onSubmit={handleSubmit}>
      <div className="rsvp-header">
        <h3>Late RSVP</h3>
        <div className="tab-group">
          <button
            type="button"
            className={`tab-btn ${mode === "form" ? "tab-btn-active" : ""}`}
            onClick={() => setMode("form")}
          >
            Family form
          </button>
          <button
            type="button"
            className={`tab-btn ${mode === "csv" ? "tab-btn-active" : ""}`}
            onClick={() => setMode("csv")}
          >
            Paste CSV rows
          </button>
        </div>
      </div>

      {mode === "form" ? (
        <>
          <div className="row-gap">
            <div className="field">
              <label className="field-label" htmlFor="rsvp-surname">
                Family surname
              </label>
              <input
                id="rsvp-surname"
                className="input"
                value={surname}
                onChange={(e) => setSurname(e.target.value)}
                placeholder="e.g. Sharma"
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="rsvp-side">
                Side
              </label>
              <select
                id="rsvp-side"
                className="input"
                value={side}
                onChange={(e) => setSide(e.target.value as "bride" | "groom")}
              >
                <option value="bride">Bride</option>
                <option value="groom">Groom</option>
              </select>
            </div>
          </div>

          <div className="member-rows">
            {members.map((m, idx) => (
              <div key={idx} className="member-row">
                <input
                  className="input"
                  aria-label={`Member ${idx + 1} name`}
                  placeholder="Full name"
                  value={m.name}
                  onChange={(e) => updateMember(idx, { name: e.target.value })}
                />
                <select
                  className="input"
                  aria-label={`Member ${idx + 1} age group`}
                  value={m.age_group}
                  onChange={(e) =>
                    updateMember(idx, {
                      age_group: e.target.value as MemberDraft["age_group"],
                    })
                  }
                >
                  <option value="adult">Adult</option>
                  <option value="elderly">Elderly</option>
                  <option value="child">Child</option>
                </select>
                <select
                  className="input"
                  aria-label={`Member ${idx + 1} wheelchair`}
                  value={m.wheelchair}
                  onChange={(e) =>
                    updateMember(idx, {
                      wheelchair: e.target.value as "yes" | "no",
                    })
                  }
                >
                  <option value="no">No wheelchair</option>
                  <option value="yes">♿ Wheelchair</option>
                </select>
                {members.length > 1 && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => removeMember(idx)}
                    aria-label="Remove member"
                  >
                    ✕
                  </button>
                )}
              </div>
            ))}
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={addMember}
          >
            + Add family member
          </button>
        </>
      ) : (
        <div className="field">
          <label className="field-label" htmlFor="rsvp-csv-box">
            Paste CSV rows (8 columns: guest_id, name, family_group, side,
            age_group, wheelchair, keep_apart_with, rsvp)
          </label>
          <textarea
            id="rsvp-csv-box"
            className="input textarea"
            rows={4}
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

      <button type="submit" className="btn btn-primary" disabled={busy}>
        {busy ? "Fitting late family…" : "Add Late RSVP"}
      </button>
    </form>
  );
}
