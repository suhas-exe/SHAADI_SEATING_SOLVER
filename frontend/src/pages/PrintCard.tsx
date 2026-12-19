import { QrImage } from "../components/QrImage";
import { tabPath } from "../components/ui/TopNav";
import { getCoupleTitle, seatPath, splitTitle } from "../lib/coupleTitle";
import { Corners, Divider, Mandala } from "../theme/Ornaments";
import type { WeddingState } from "../state/useWedding";

interface PrintCardProps {
  ctx: WeddingState;
  onNavigate: (path: string) => void;
}

/** A5-shaped card for the entrance: print it, or save it as PDF. */
export function PrintCard({ ctx, onNavigate }: PrintCardProps) {
  const { weddingId, hall } = ctx;
  const title = getCoupleTitle(weddingId);
  const { couple, event } = splitTitle(title);
  const path = seatPath(weddingId, hall.id, title);
  const url = `${window.location.origin}${path}`;
  // Typed by hand if the QR code won't scan: keep the hall so the map and directions match.
  const shortUrl = `${window.location.host}/seat/${weddingId}?hall=${hall.id}`;

  return (
    <main className="print-page">
      <div>
        <div className="print-actions no-print">
          <button
            type="button"
            className="btn"
            onClick={() => onNavigate(tabPath(weddingId, "seat"))}
          >
            Back to the planner
          </button>
          <button
            type="button"
            className="btn btn-gold"
            onClick={() => window.print()}
          >
            Print
          </button>
        </div>
        <article className="print-card">
          <Mandala className="mandala mandala-a" size={340} />
          <Mandala className="mandala mandala-b" size={340} />
          <Corners />
          <p className="print-eyebrow">
            {couple}
            {event ? ` · ${event}` : ""}
          </p>
          <h1 className="print-title">Find your seat</h1>
          <p>Scan with your phone camera and type your name</p>
          <QrImage url={url} size={260} />
          <p className="qr-url">{shortUrl}</p>
          <Divider className="grid-stage-ornament" />
          <p className="print-footer">
            {hall.name} · {hall.tables.length} tables · ask any usher if you
            need help
          </p>
        </article>
      </div>
    </main>
  );
}
