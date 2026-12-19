import { useState } from "react";
import { EditableTitle } from "../components/EditableTitle";
import { QrImage } from "../components/QrImage";
import { GoldCard, PageHeader } from "../components/ui/Cards";
import { getCoupleTitle, seatPath } from "../lib/coupleTitle";
import type { WeddingState } from "../state/useWedding";

interface FindSeatTabProps {
  ctx: WeddingState;
  onNavigate: (path: string) => void;
}

export function FindSeatTab({ ctx, onNavigate }: FindSeatTabProps) {
  const { weddingId, hall } = ctx;
  const [title, setTitle] = useState(() => getCoupleTitle(weddingId));
  const [copied, setCopied] = useState(false);
  const path = seatPath(weddingId, hall.id, title);
  const url = `${window.location.origin}${path}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard blocked: the link is still shown for manual copying
    }
  }

  return (
    <main className="page">
      <PageHeader
        eyebrow="Find your seat"
        title="Guests find their own table"
        subtitle="Print the card for the entrance. Guests scan it with their phone camera and type their name. They see names and table numbers only."
        actions={
          <button
            type="button"
            className="btn btn-cta"
            onClick={() => onNavigate(`/w/${encodeURIComponent(weddingId)}/qr`)}
          >
            Print the QR card
          </button>
        }
      />
      <div className="layout-2">
        <GoldCard title="Guest link">
          <div className="qr-panel">
            <QrImage url={url} size={220} />
            <div className="stack">
              <div>
                <p className="field-label">
                  Shown on the guest page and the card
                </p>
                <h2 className="display" style={{ fontSize: "1.6rem" }}>
                  <EditableTitle
                    weddingId={weddingId}
                    title={title}
                    onChange={setTitle}
                  />
                </h2>
              </div>
              <p className="qr-url">{url}</p>
              <div className="row-gap">
                <button type="button" className="btn btn-gold" onClick={copy}>
                  {copied ? "Copied" : "Copy link"}
                </button>
                <a
                  className="btn"
                  href={path}
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate(path);
                  }}
                >
                  Open the guest page
                </a>
              </div>
            </div>
          </div>
        </GoldCard>
        <GoldCard title="What guests see">
          <ol className="seat-steps" style={{ margin: 0 }}>
            <li>They scan the QR code at the entrance.</li>
            <li>They type at least 2 letters of their name.</li>
            <li>
              They tap their name and see their table, its row and side, a small
              map with the table lit up, and three steps to walk there.
            </li>
          </ol>
          <p className="muted small" style={{ marginTop: "1rem" }}>
            Families, ages, wheelchairs and keep-apart rules are never shown on
            the guest page.
          </p>
        </GoldCard>
      </div>
    </main>
  );
}
