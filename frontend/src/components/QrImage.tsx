import { useEffect, useState } from "react";
import QRCode from "qrcode";

interface QrImageProps {
  url: string;
  size?: number;
}

/** Dark-on-cream QR code (high contrast scans best), in a gold frame. */
export function QrImage({ url, size = 220 }: QrImageProps) {
  const [generated, setGenerated] = useState<{
    url: string;
    data: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(url, {
      width: size * 2,
      margin: 1,
      color: { dark: "#14110d", light: "#fbf6ea" },
    })
      .then((data) => {
        if (active) setGenerated({ url, data });
      })
      .catch(() => {
        if (active) setGenerated(null);
      });
    return () => {
      active = false;
    };
  }, [url, size]);

  const data = generated?.url === url ? generated.data : "";
  return (
    <div className="qr-frame">
      {data ? (
        <img
          src={data}
          alt={`QR code that opens ${url}`}
          width={size}
          height={size}
        />
      ) : (
        <div
          style={{ width: size, height: size }}
          aria-label="Generating QR code"
        />
      )}
    </div>
  );
}
