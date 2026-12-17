import { useEffect, useState } from "react";
import QRCode from "qrcode";

interface QrCardProps {
  weddingId: string;
  hallId: string;
  onNavigate?: (path: string) => void;
}

export function QrCard({ weddingId, hallId, onNavigate }: QrCardProps) {
  const [dataUrl, setDataUrl] = useState<string>("");
  const [copied, setCopied] = useState(false);

  const path = `/seat/${encodeURIComponent(weddingId)}?hall=${encodeURIComponent(hallId)}`;
  const seatUrl = `${window.location.origin}${path}`;

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(seatUrl, { width: 170, margin: 1 })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setDataUrl("");
      });
    return () => {
      active = false;
    };
  }, [seatUrl]);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(seatUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored if clipboard permission denied
    }
  }

  return (
    <div className="card qr-card">
      <h3>Find Your Seat (Guest QR)</h3>
      <div className="qr-body">
        {dataUrl ? (
          <img
            src={dataUrl}
            alt={`QR code for ${seatUrl}`}
            className="qr-image"
          />
        ) : (
          <div className="qr-placeholder">Generating QR…</div>
        )}
        <div className="qr-actions">
          <p className="small muted qr-url">{seatUrl}</p>
          <div className="row-gap">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleCopy}
            >
              {copied ? "Copied!" : "Copy link"}
            </button>
            {onNavigate && (
              <a
                href={path}
                className="btn btn-ghost btn-sm"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate(path);
                }}
              >
                Open seat page
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
