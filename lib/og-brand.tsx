// Brand pieces for the server-drawn card images (D-071). Plain functions returning elements, so the image
// renderer gets ordinary <svg> nodes.
import { ARROW_PATH, BRAND, WORDMARK } from "@/lib/brand";

/** Colors on an Evergreen card: hairlines and secondary text, both checked against Evergreen. */
export const ON_EVERGREEN = { rule: "#3F5D53", sub: "#C3C9C1" } as const;

/** The compact lockup at a given height. */
export function ogWordmark(height: number, color: string = BRAND.ivory) {
  const width = Math.round((WORDMARK.width / WORDMARK.height) * height);
  return (
    <svg width={width} height={height} viewBox={`0 0 ${WORDMARK.width} ${WORDMARK.height}`}>
      <path d={WORDMARK.letters} fill={color} />
      <path d={WORDMARK.arrow} fill={color} />
    </svg>
  );
}

/** The standalone arrow, square. */
export function ogArrow(size: number, color: string = BRAND.growth) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100">
      <path d={ARROW_PATH} fill={color} />
    </svg>
  );
}

/** The tag on card images while made-up people are in the numbers (D-074). */
export function ogDemoTag(size: number) {
  return (
    <div style={{ display: "flex", fontSize: size, fontWeight: 700, color: BRAND.evergreen, background: BRAND.growth, padding: `${Math.round(size * 0.25)}px ${Math.round(size * 0.6)}px` }}>
      Demo data: made-up profiles
    </div>
  );
}
