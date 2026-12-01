// OpenAI-compatible LLM client (spec §11, §15). Used ONLY to suggest taxonomy matches.
// It never writes to the database and never produces statistics users see.
import { llmConfig } from "./env";

export type LlmSuggest = (input: { kind: string; raw: string; candidates: { id: number; label: string }[] }) => Promise<{ id: number | null; confidence: number }>;

const SYSTEM = `You map a user-typed name to one entry of a fixed list. Reply with strict JSON only:
{"id": <number from the list, or null if none fits>, "confidence": <0 to 1>}.
Never invent ids. Use null when unsure.`;

/** Default suggester: POST {LLM_BASE_URL}/chat/completions. Returns null when no LLM is configured. */
export function defaultLlm(): LlmSuggest | null {
  const cfg = llmConfig();
  if (!cfg) return null;
  return async ({ kind, raw, candidates }) => {
    const list = candidates.map((c) => `${c.id}: ${c.label}`).join("\n");
    const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", ...(cfg.apiKey ? { authorization: `Bearer ${cfg.apiKey}` } : {}) },
      body: JSON.stringify({
        model: cfg.model,
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: SYSTEM },
          { role: "user", content: `Kind: ${kind}\nUser typed: ${JSON.stringify(raw.slice(0, 120))}\nList:\n${list}` },
        ],
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`LLM HTTP ${res.status}`);
    const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    return parseSuggestion(body.choices?.[0]?.message?.content ?? "", candidates.map((c) => c.id));
  };
}

/** Strict parsing: anything malformed, or an id outside the candidate list, becomes "no match". */
export function parseSuggestion(content: string, allowedIds: number[]): { id: number | null; confidence: number } {
  try {
    const json = JSON.parse(content.replace(/^```(?:json)?|```$/g, "").trim()) as { id?: unknown; confidence?: unknown };
    const id = typeof json.id === "number" && allowedIds.includes(json.id) ? json.id : null;
    const confidence = typeof json.confidence === "number" && json.confidence >= 0 && json.confidence <= 1 ? json.confidence : 0;
    return { id, confidence: id === null ? 0 : confidence };
  } catch {
    return { id: null, confidence: 0 };
  }
}
