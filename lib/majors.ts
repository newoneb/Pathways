// Free-text majors → the CIP family we file them under (D-059). Plain code, safe in the browser:
// the "Your major" field shows where a typed major goes as you type.
import { CIP2 } from "./taxonomy";

export const MAJOR_SYNONYMS: Record<string, string> = {
  economics: "45", "business economics": "45", "applied economics": "45", "financial economics": "45", "political science": "45", government: "45",
  "political science and government": "45", politics: "45", "urban studies": "45", sociology: "45", anthropology: "45", "international relations": "45",
  finance: "52", accounting: "52", management: "52", "business administration": "52", "business management": "52", marketing: "52", "real estate": "52",
  "computer science": "11", "information science": "11", "data science": "30", "cognitive science": "30", neuroscience: "26",
  mathematics: "27", "applied mathematics": "27", statistics: "27", "computer science and mathematics": "11",
  physics: "40", chemistry: "40", engineering: "14", "mechanical engineering": "14", "electrical engineering": "14", "nuclear engineering": "14",
  art: "50", "art history": "50", "history of art": "50", "fine arts": "50", "studio art": "50", "industrial design": "50", design: "50", "graphic design": "50", architecture: "04",
  "english language": "23", "english language and literature": "23", literature: "23", "international business": "52", leadership: "52",
  philosophy: "38", "religious studies": "38", history: "54", english: "23", classics: "16", russian: "16", spanish: "16", "public policy": "44",
};
export function majorToCip(raw: string): string | null {
  const v = raw.trim().toLowerCase();
  if (/^\d{2}$/.test(v) && CIP2[v]) return v;
  if (!v) return null;
  if (MAJOR_SYNONYMS[v]) return MAJOR_SYNONYMS[v];
  const hit = Object.entries(CIP2).find(([, name]) => name.toLowerCase() === v) ?? Object.entries(CIP2).find(([, name]) => name.toLowerCase().includes(v) || v.includes(name.toLowerCase().split(" (")[0]));
  return hit?.[0] ?? null;
}

/** Suggestions for a typed major: family names and well-known majors that contain the text. */
export function majorSuggestions(text: string, limit = 8): { label: string; cip: string }[] {
  const q = text.trim().toLowerCase();
  const out: { label: string; cip: string }[] = [];
  const seen = new Set<string>();
  const push = (label: string, cip: string) => {
    const k = label.toLowerCase();
    if (!seen.has(k)) { seen.add(k); out.push({ label, cip }); }
  };
  const named = Object.keys(MAJOR_SYNONYMS).map((k) => ({ label: k.replace(/\b\w/g, (c) => c.toUpperCase()), cip: MAJOR_SYNONYMS[k] }));
  const families = Object.entries(CIP2).map(([cip, label]) => ({ label, cip }));
  for (const x of [...named, ...families]) if (!q || x.label.toLowerCase().includes(q)) push(x.label, x.cip);
  return out.sort((a, b) => Number(!a.label.toLowerCase().startsWith(q)) - Number(!b.label.toLowerCase().startsWith(q))).slice(0, limit);
}
