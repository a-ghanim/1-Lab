import type { CSSProperties } from "react";

// The 1Lab mark: a paper strip on an ink tile, its top folded down into the flag of a "1",
// with the fold showing the paper's vermilion underside. In the lockup the mark is the "1".

const FOLD = "#ff5b2e";

/** `inverted`: for ink bands (bg-foreground), where the tile is paper and the stem must be ink. */
export function LogoMark({
  size = 20,
  inverted = false,
  className = "",
  style,
}: {
  size?: number | string;
  inverted?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <svg
      style={style}
      width={size}
      height={size}
      viewBox="0 0 32 32"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
      shapeRendering="crispEdges"
    >
      <rect width="32" height="32" fill="currentColor" />
      <rect x="14" y="6" width="7" height="20" fill={inverted ? "var(--color-foreground)" : "var(--color-background)"} />
      <polygon points="14,6 14,13.5 7.5,13.5" fill={FOLD} shapeRendering="geometricPrecision" />
    </svg>
  );
}

// Optical alignment, measured on Bricolage Grotesque 700 (wdth 100): cap height is 0.66em.
// The stem is 20 of the mark's 32 units, so a 1.056em mark makes the "1" exactly cap height,
// and lowering it by 6/32 of its size puts the stem's foot on the text baseline.
const CAP = 0.66;
const MARK_EM = (CAP * 32) / 20;
const MARK_DROP_EM = (MARK_EM * 6) / 32;

const SIZES = {
  sm: "text-[1.3rem]",
  lg: "text-[2.6rem]",
} as const;

/** Mark + "Lab", read as one word: 1Lab. The mark's stem is the "1", aligned to the type. */
export function Logo({
  size = "sm",
  inverted = false,
  className = "",
}: {
  size?: keyof typeof SIZES;
  inverted?: boolean;
  className?: string;
}) {
  return (
    <span
      role="img"
      aria-label="1Lab"
      className={`inline-block whitespace-nowrap leading-none ${SIZES[size]} ${className}`}
      style={{
        fontFamily: "'Bricolage Grotesque', 'Inter', sans-serif",
        fontWeight: 700,
        fontVariationSettings: "'wdth' 100",
        letterSpacing: "-0.01em",
      }}
    >
      <LogoMark
        size={`${MARK_EM}em`}
        inverted={inverted}
        className="inline-block"
        style={{ verticalAlign: `-${MARK_DROP_EM}em`, marginRight: "0.14em" }}
      />
      <span aria-hidden="true">Lab</span>
    </span>
  );
}
