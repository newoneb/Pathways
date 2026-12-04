// D-072: launch-play tags. The cleaning rules, link tagging, and the first-touch cookie script run against a
// fake browser.
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { VIA_COOKIE, VIA_SCRIPT, cleanVia, withVia } from "../../lib/via";

/** Loads a page with the script and returns the cookie it set, or null. */
function visit(url: string, opts: { referrer?: string; cookie?: string } = {}): string | null {
  const u = new URL(url);
  let set: string | null = null;
  const document = {
    get cookie() {
      return opts.cookie ?? "";
    },
    set cookie(v: string) {
      set = v;
    },
    referrer: opts.referrer ?? "",
  };
  runInNewContext(VIA_SCRIPT, { location: { search: u.search, origin: u.origin, protocol: u.protocol }, document, URL });
  return set;
}

describe("launch-play tags (D-072)", () => {
  it("keeps short lowercase tags and ignores anything else", () => {
    expect(cleanVia(" QR ")).toBe("qr");
    expect(cleanVia("tamid-uchicago")).toBe("tamid-uchicago");
    expect(cleanVia("a b")).toBeNull();
    expect(cleanVia("x".repeat(25))).toBeNull();
    expect(cleanVia("<script>")).toBeNull();
    expect(cleanVia(undefined)).toBeNull();
  });

  it("adds the tag to links with and without a query", () => {
    expect(withVia("https://x.test/w/abc", "wrapped")).toBe("https://x.test/w/abc?via=wrapped");
    expect(withVia("/share?d=xyz", "share")).toBe("/share?d=xyz&via=share");
  });

  it("sets a 30-day cookie holding only the tag when someone arrives from outside", () => {
    const c = visit("https://aheadways.test/plan-b?via=QR", { referrer: "https://www.reddit.com/r/FinancialCareers" });
    expect(c).toBe(`${VIA_COOKIE}=qr; Max-Age=2592000; Path=/; SameSite=Lax; Secure`);
    expect(visit("http://localhost:3000/?via=club")).toBe(`${VIA_COOKIE}=club; Max-Age=2592000; Path=/; SameSite=Lax`);
  });

  it("keeps the first tag, never tags a visit from our own pages, and ignores bad tags", () => {
    expect(visit("https://aheadways.test/?via=reddit", { cookie: `${VIA_COOKIE}=qr` })).toBeNull();
    expect(visit("https://aheadways.test/share?d=1&via=share", { referrer: "https://aheadways.test/twins" })).toBeNull();
    expect(visit("https://aheadways.test/?via=<b>")).toBeNull();
    expect(visit("https://aheadways.test/?vias=qr")).toBeNull();
  });
});
