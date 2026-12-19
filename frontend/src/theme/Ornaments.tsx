/** Decorative gold line-art, drawn in code (no image files). All aria-hidden. */

const GOLD = "currentColor";

function leaf(r1: number, r2: number, w: number): string {
  // A petal from radius r1 to r2 pointing up (negative y), w = half width.
  const mid = (r1 + r2) / 2;
  return `M0 ${-r1} C ${w} ${-mid} ${w * 0.6} ${-r2 + w * 0.4} 0 ${-r2} C ${-w * 0.6} ${-r2 + w * 0.4} ${-w} ${-mid} 0 ${-r1} Z`;
}

function ring(
  count: number,
  r1: number,
  r2: number,
  w: number,
  key: string,
  inner = false,
) {
  return Array.from({ length: count }, (_, i) => (
    <g key={`${key}${i}`} transform={`rotate(${(360 / count) * i})`}>
      <path d={leaf(r1, r2, w)} />
      {inner && (
        <path d={leaf(r1 + (r2 - r1) * 0.3, r2 - (r2 - r1) * 0.25, w * 0.45)} />
      )}
    </g>
  ));
}

function dots(count: number, r: number, size: number, key: string) {
  return Array.from({ length: count }, (_, i) => {
    const a = (2 * Math.PI * i) / count;
    return (
      <circle
        key={`${key}${i}`}
        cx={(r * Math.cos(a)).toFixed(2)}
        cy={(r * Math.sin(a)).toFixed(2)}
        r={size}
        fill={GOLD}
        stroke="none"
      />
    );
  });
}

interface OrnamentProps {
  className?: string;
  size?: number;
}

/** A layered mandala, used large and faint in page corners. */
export function Mandala({ className, size = 600 }: OrnamentProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="-200 -200 400 400"
      aria-hidden="true"
      focusable="false"
    >
      <g fill="none" stroke={GOLD} strokeWidth="1.1">
        <circle r="14" />
        <circle r="6" fill={GOLD} />
        {ring(8, 16, 46, 11, "a", true)}
        <circle r="50" />
        {dots(24, 56, 1.8, "d1")}
        {ring(16, 62, 104, 13, "b", true)}
        <circle r="110" />
        <circle r="116" strokeDasharray="2 5" />
        {ring(24, 120, 158, 10, "c", true)}
        <circle r="164" />
        {dots(48, 172, 2.2, "d2")}
        {ring(32, 178, 198, 6, "e")}
      </g>
    </svg>
  );
}

/** Small mandala mark for the logo. */
export function LogoMark({ className, size = 30 }: OrnamentProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="-50 -50 100 100"
      aria-hidden="true"
      focusable="false"
    >
      <g fill="none" stroke={GOLD} strokeWidth="3">
        <circle r="44" />
        {ring(8, 8, 36, 10, "l")}
        <circle r="7" fill={GOLD} />
      </g>
    </svg>
  );
}

/** A curling corner flourish; rotate it with the `corner-*` classes. */
export function CornerFlourish({ className, size = 70 }: OrnamentProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 100 100"
      aria-hidden="true"
      focusable="false"
    >
      <g fill="none" stroke={GOLD} strokeWidth="2" strokeLinecap="round">
        <path d="M4 96 V40 C4 18 18 4 40 4 H96" />
        <path d="M12 96 V48 C12 26 26 12 48 12 H96" opacity="0.6" />
        <path d="M22 60 C22 40 40 22 60 22 C48 30 40 38 36 52 C33 62 26 64 22 60 Z" />
        <path d="M30 30 C38 34 40 42 34 46 C28 50 22 42 30 30 Z" />
        <circle cx="46" cy="46" r="3" fill={GOLD} />
        <path d="M60 22 C70 20 76 26 72 32 C69 36 63 34 64 29" />
        <path d="M22 60 C20 70 26 76 32 72 C36 69 34 63 29 64" />
      </g>
    </svg>
  );
}

/** Four corner flourishes for a framed card. Place inside a `position: relative` box. */
export function Corners() {
  return (
    <>
      <CornerFlourish className="corner corner-tl" size={34} />
      <CornerFlourish className="corner corner-tr" size={34} />
      <CornerFlourish className="corner corner-bl" size={34} />
      <CornerFlourish className="corner corner-br" size={34} />
    </>
  );
}

/** A thin rule with a lotus in the middle, used above the stage and under titles. */
export function Divider({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 240 24"
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
      focusable="false"
    >
      <g fill="none" stroke={GOLD} strokeWidth="1.2" strokeLinecap="round">
        <path d="M4 14 H92" />
        <path d="M148 14 H236" />
        <path d="M120 2 C128 8 130 14 120 22 C110 14 112 8 120 2 Z" />
        <path d="M104 14 C108 8 114 8 118 14 C114 20 108 20 104 14 Z" />
        <path d="M136 14 C132 8 126 8 122 14 C126 20 132 20 136 14 Z" />
        <path d="M92 14 C96 10 100 10 102 14" />
        <path d="M148 14 C144 10 140 10 138 14" />
      </g>
    </svg>
  );
}

/** The page-wide background ornaments: faint mandalas in two corners. */
export function PageOrnaments() {
  return (
    <div className="page-ornaments" aria-hidden="true">
      <Mandala className="mandala mandala-tr" size={520} />
      <Mandala className="mandala mandala-bl" size={620} />
    </div>
  );
}
