// Launch-play tags (D-072). A link with ?via=<tag> (a club invite, a QR sticker, a Reddit answer, a shared
// report) leaves a first-party cookie holding only that tag for 30 days. A path added in that time stores the
// tag (profiles.via), so /admin/milestones can count which play brought each contributor. The first tag wins,
// and a visit from one of our own pages never tags anyone. Nothing else about the visit is kept.
// Pure module: safe in client components.

export const VIA_COOKIE = "exits_via";
export const VIA_MAX_AGE_S = 30 * 24 * 60 * 60;

/** A tag as stored: lowercase letters, digits and hyphens, at most 24 characters. Anything else is ignored. */
export function cleanVia(raw: string | null | undefined): string | null {
  const v = (raw ?? "").trim().toLowerCase();
  return /^[a-z0-9-]{1,24}$/.test(v) ? v : null;
}

/** Adds ?via=<tag> (or &via=<tag>) to a link. */
export function withVia(url: string, tag: string): string {
  return `${url}${url.includes("?") ? "&" : "?"}via=${tag}`;
}

/** Tags the site adds to its own links, and the outreach tags in the launch plan, as the milestones page names them. Other tags show as typed. */
export const PLAYS: Record<string, string> = {
  club: "Club invite links",
  school: "School and class invite links",
  invite: "Personal invite links",
  report: "Shared Plan B reports",
  wrapped: "Recruiting Wrapped cards",
  twins: "Shared career-twins reports",
  compare: "Shared comparisons",
  share: "Share cards after adding a path",
  reddit: "Reddit answers",
  wso: "Wall Street Oasis answers",
  qr: "QR stickers",
  press: "Press",
  tiktok: "TikTok",
  instagram: "Instagram",
  linkedin: "LinkedIn",
};

/** Tags the site adds by itself; the rest are for links you post by hand. */
export const AUTO_TAGS = ["club", "school", "invite", "report", "wrapped", "twins", "compare", "share"] as const;

/**
 * Runs once per full page load, before anything else on the page. Keeps the first tag a visitor arrives with,
 * unless the visit came from one of our own pages (opening your own share link never tags you).
 */
export const VIA_SCRIPT = `(function(){try{var m=/[?&]via=([a-z0-9-]{1,24})(?:&|$)/i.exec(location.search);if(!m||document.cookie.indexOf("${VIA_COOKIE}=")>-1)return;if(document.referrer&&new URL(document.referrer).origin===location.origin)return;document.cookie="${VIA_COOKIE}="+m[1].toLowerCase()+"; Max-Age=${VIA_MAX_AGE_S}; Path=/; SameSite=Lax"+(location.protocol==="https:"?"; Secure":"")}catch(e){}})();`;
