// Contract for T104: email verification primitives (spec F1, §14, D-009). Workers must not edit this file.
import { describe, expect, it } from "vitest";
import {
  FREE_EMAIL_DOMAINS,
  SESSION_TTL_MS,
  TOKEN_TTL_MS,
  classifyEmail,
  createVerificationToken,
  hashToken,
  readSession,
  signSession,
  verificationWeight,
} from "../../lib/verify";

describe("classifyEmail", () => {
  it("recognizes university addresses", () => {
    expect(classifyEmail("eli@uchicago.edu")).toBe("edu");
    expect(classifyEmail("A@Student.Ox.AC.UK")).toBe("edu");
    expect(classifyEmail("x@unsw.edu.au")).toBe("edu");
  });
  it("separates personal from work addresses", () => {
    expect(classifyEmail("eli@gmail.com")).toBe("personal");
    expect(classifyEmail("  ELI@GMAIL.COM ")).toBe("personal");
    expect(classifyEmail("eli@evercore.com")).toBe("work");
  });
  it("rejects malformed addresses", () => {
    for (const bad of ["nope", "a@b", "@x.com", "a@@x.com", ""]) {
      expect(() => classifyEmail(bad)).toThrow();
    }
  });
  it("lists the common free providers", () => {
    for (const d of ["gmail.com", "outlook.com", "icloud.com", "yahoo.com", "proton.me"]) {
      expect(FREE_EMAIL_DOMAINS).toContain(d);
    }
  });
});

describe("verification tokens", () => {
  it("hashes with SHA-256", () => {
    expect(hashToken("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
  it("creates random url-safe tokens and stores only their hash", () => {
    const a = createVerificationToken();
    const b = createVerificationToken();
    expect(a.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a.tokenHash).toBe(hashToken(a.token));
    expect(a.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(a.token).not.toBe(b.token);
  });
  it("expires tokens after 30 minutes and sessions after 30 days", () => {
    expect(TOKEN_TTL_MS).toBe(30 * 60 * 1000);
    expect(SESSION_TTL_MS).toBe(30 * 24 * 60 * 60 * 1000);
  });
});

describe("signed sessions", () => {
  const uid = "6f1c2a9e-1b2c-4d3e-8f90-123456789abc";
  const s = signSession(uid, "secret", 1_000);

  it("round-trips", () => {
    expect(readSession(s, "secret", 2_000)).toBe(uid);
  });
  it("rejects a wrong secret", () => {
    expect(readSession(s, "other", 2_000)).toBeNull();
  });
  it("rejects an expired session", () => {
    expect(readSession(s, "secret", 1_000 + SESSION_TTL_MS + 1)).toBeNull();
  });
  it("rejects tampering and garbage without throwing", () => {
    const [, exp, sig] = s.split(".");
    expect(readSession(`someone-else.${exp}.${sig}`, "secret", 2_000)).toBeNull();
    expect(readSession("x.y", "secret", 2_000)).toBeNull();
    expect(readSession("", "secret", 2_000)).toBeNull();
  });
});

describe("verificationWeight (spec F1)", () => {
  it("counts verified edu and work emails fully", () => {
    expect(verificationWeight({ verifiedAt: new Date(), emailType: "edu" })).toBe(1);
    expect(verificationWeight({ verifiedAt: new Date(), emailType: "work" })).toBe(1);
  });
  it("down-weights personal or unverified emails to 0.25", () => {
    expect(verificationWeight({ verifiedAt: new Date(), emailType: "personal" })).toBe(0.25);
    expect(verificationWeight({ verifiedAt: null, emailType: "edu" })).toBe(0.25);
  });
});
