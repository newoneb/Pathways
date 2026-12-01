// LLM suggestion parsing (§15) and share-card payloads (F6).
import { describe, expect, it } from "vitest";
import { parseSuggestion } from "../../lib/llm";
import { decodeShare, encodeShare } from "../../lib/share";

describe("LLM suggestions (§15)", () => {
  it("accepts only ids from the candidate list", () => {
    expect(parseSuggestion('{"id": 7, "confidence": 0.93}', [7, 8])).toEqual({ id: 7, confidence: 0.93 });
    expect(parseSuggestion('{"id": 99, "confidence": 0.99}', [7, 8])).toEqual({ id: null, confidence: 0 });
    expect(parseSuggestion("not json", [7])).toEqual({ id: null, confidence: 0 });
    expect(parseSuggestion('```json\n{"id": 8, "confidence": 2}\n```', [8])).toEqual({ id: 8, confidence: 0 });
  });
});

describe("share cards (F6)", () => {
  it("round-trips up to three aggregate items and rejects tampering", () => {
    const token = encodeShare([
      { label: "Private equity associate", pct: 35 },
      { label: "Corporate development associate", pct: 20 },
      { label: "MBA student", pct: 10 },
      { label: "dropped", pct: 5 },
    ]);
    expect(decodeShare(token)).toEqual([
      { label: "Private equity associate", pct: 35 },
      { label: "Corporate development associate", pct: 20 },
      { label: "MBA student", pct: 10 },
    ]);
    const [data] = token.split(".");
    expect(decodeShare(`${data}.AAAAAAAAAAAAAAAAAAAAAA`)).toBeNull();
    expect(decodeShare(undefined)).toBeNull();
  });
});
