import { useState } from "react";
import { MAX_TITLE, setCoupleTitle } from "../lib/coupleTitle";

interface EditableTitleProps {
  weddingId: string;
  title: string;
  onChange: (title: string) => void;
}

/** The couple's title as a serif heading, with an Edit button (kept in localStorage). */
export function EditableTitle({
  weddingId,
  title,
  onChange,
}: EditableTitleProps) {
  const [draft, setDraft] = useState<string | null>(null);

  if (draft === null) {
    return (
      <span className="editable-title">
        <span>{title}</span>
        <button
          type="button"
          className="btn btn-ghost btn-sm edit-btn no-print"
          onClick={() => setDraft(title)}
          aria-label="Edit the couple's names and event"
        >
          Edit
        </button>
      </span>
    );
  }

  const save = () => {
    onChange(setCoupleTitle(weddingId, draft));
    setDraft(null);
  };

  return (
    <form
      className="editable-title"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <input
        className="input title-input"
        value={draft}
        maxLength={MAX_TITLE}
        autoFocus
        aria-label="Couple's names and event, for example Ananya & Rohan · Winter reception"
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setDraft(null);
        }}
      />
      <button type="submit" className="btn btn-gold btn-sm">
        Save
      </button>
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        onClick={() => setDraft(null)}
      >
        Cancel
      </button>
    </form>
  );
}
