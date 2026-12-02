// AI suggestions for Plan B Radar (brief §4, D-048). Any OpenAI-compatible endpoint works; the default
// setup is Groq's free tier (LLM_BASE_URL=https://api.groq.com/openai/v1). Only coarse, non-identifying
// inputs are sent (goal, outcome, GPA band, school tier, interests, candidate track names), never an
// email, school name or employer history. Results are cached so the free tier's daily limit goes far.
// The AI never produces the statistics users see: it only writes labeled explanations.
import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import * as t from "../db/schema";
import type { Db } from "./db";
import { llmConfig } from "./env";

export type AiAlternative = { track: string; why: string; requirements: string[]; skills: string[] };
export type AiResult = { model: string; alternatives: AiAlternative[] };

const SYSTEM = `You help a student whose first career plan may not work out. You are given their coarse profile and a fixed list of alternative paths.
For EACH path in the list, write: "why" (one or two plain sentences on why it could suit this person, no statistics, no numbers about outcomes, no promises),
"requirements" (2-4 short items: what it typically takes to get in), and "skills" (2-4 short items: skills from their background that transfer).
Use only the given path names. Reply with strict JSON only: {"alternatives":[{"track":"<name>","why":"...","requirements":["..."],"skills":["..."]}]}`;

const clean = (s: unknown, max: number) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** Strict parsing: only listed tracks, short strings, no numbers dressed up as statistics. */
export function parseAi(content: string, allowed: string[]): AiAlternative[] {
  try {
    const json = JSON.parse(content.replace(/^```(?:json)?|```$/g, "").trim()) as { alternatives?: unknown };
    if (!Array.isArray(json.alternatives)) return [];
    return json.alternatives
      .map((a) => a as Record<string, unknown>)
      .filter((a) => allowed.includes(String(a.track)))
      .map((a) => ({
        track: String(a.track),
        why: clean(a.why, 360).replace(/\b\d{1,3}\s?%/g, "many"),
        requirements: (Array.isArray(a.requirements) ? a.requirements : []).map((x) => clean(x, 120)).filter(Boolean).slice(0, 4),
        skills: (Array.isArray(a.skills) ? a.skills : []).map((x) => clean(x, 120)).filter(Boolean).slice(0, 4),
      }))
      .filter((a) => a.why);
  } catch {
    return [];
  }
}

export function aiConfigured(): boolean {
  return llmConfig() !== null;
}

export async function planBSuggestions(db: Db, input: { target: string; outcome: string; gpaBand: string; tier: string; interests: string[]; alternatives: string[] }): Promise<AiResult | null> {
  const cfg = llmConfig();
  if (!cfg || input.alternatives.length === 0) return null;
  const payload = { ...input, interests: [...input.interests].sort(), alternatives: [...input.alternatives].sort() };
  const key = "planb:" + createHash("sha256").update(JSON.stringify(payload)).digest("hex").slice(0, 32);
  const [hit] = await db.select().from(t.aiCache).where(eq(t.aiCache.key, key));
  if (hit) return hit.value as AiResult;
  try {
    const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", ...(cfg.apiKey ? { authorization: `Bearer ${cfg.apiKey}` } : {}) },
      body: JSON.stringify({
        model: cfg.model,
        temperature: 0.2,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: SYSTEM },
          { role: "user", content: `Profile: aimed for ${payload.target}; result: ${payload.outcome}; GPA band ${payload.gpaBand}; school group: ${payload.tier}; interests: ${payload.interests.join(", ") || "not given"}.\nPaths: ${payload.alternatives.join("; ")}` },
        ],
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      console.warn(`[ai] HTTP ${res.status}`);
      return null;
    }
    const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const alternatives = parseAi(body.choices?.[0]?.message?.content ?? "", payload.alternatives);
    if (!alternatives.length) return null;
    const result: AiResult = { model: cfg.model, alternatives };
    await db.insert(t.aiCache).values({ key, model: cfg.model, value: result }).onConflictDoNothing();
    return result;
  } catch (err) {
    console.warn("[ai] failed:", (err as Error).message);
    return null;
  }
}
