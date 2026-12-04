// Spec §20 definition of done, end to end: search a firm → privacy-safe exits → give-to-get →
// submit in one flow → verify → unlock; and submit → recompute → page update.
import { expect, test, type APIRequestContext } from "@playwright/test";

const ALLOWED_BANDS = new Set(["5–9", "10–19", "20–49", "50+"]);

async function apiSubmit(request: APIRequestContext, n: number, trackId: number, schoolId: number) {
  const res = await request.post("/api/submit", {
    headers: { "x-forwarded-for": `10.0.0.${n}` }, // separate rate-limit buckets per simulated person
    data: {
      email: `vc-${n}-${Date.now()}@stateu.edu`,
      attest13: true,
      attestAdultOrEnrolled: true,
      schoolId,
      gradYear: 2024,
      degreeLevel: "bachelors",
      majorCip2: "52",
      gpaBand: "3.4-3.69",
      interests: ["investing"],
      positions: [{ orgName: "Investment firm (unlisted)", roleName: "Asset Management Analyst", startYear: 2024 }],
      attempts: [{ trackId, cycleYear: 2023, stageReached: "final_round", outcome: "no_offer", nextPositionIndex: 0 }],
    },
  });
  expect(res.ok()).toBeTruthy();
  const body = await res.json();
  expect(body.devLink).toBeTruthy();
  // Opening the link (as an email scanner does) changes nothing; the button's POST signs in (D-051).
  const opened = await request.get(body.devLink);
  expect(opened.ok()).toBeTruthy();
  const token = new URL(body.devLink).searchParams.get("token") ?? "";
  const verify = await request.post("/api/auth/verify", { form: { token }, maxRedirects: 0 });
  expect(verify.status()).toBe(303);
  expect(verify.headers().location).toContain("/account?verified=1");
}

test("a visitor searches a firm, sees privacy-safe exits, and hits the give-to-get wall", async ({ page }) => {
  await page.goto("/");
  // The homepage leads with real information and the compare box (D-061).
  await expect(page.getByText("Compare yourself: find your career twins")).toBeVisible();
  await page.getByRole("combobox", { name: /search a firm/i }).fill("Everc");
  await page.getByRole("option", { name: /Evercore/ }).first().click();
  await expect(page).toHaveURL(/\/exits\/evercore$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Where people go after Evercore/);
  await expect(page.getByText(/Add your path \(under 3 minutes\) to unlock/)).toBeVisible();
  // Every count on the page is a band of at least 5 (spec §14.1, C2).
  const text = await page.locator("main").innerText();
  for (const m of text.matchAll(/(\d+–\d+|\d+\+) people/g)) expect(ALLOWED_BANDS.has(m[1])).toBe(true);
});

test("a visitor submits a path in one flow, verifies, and unlocks full views", async ({ page }) => {
  const started = Date.now();
  await page.goto("/submit");
  await page.getByLabel("Email").fill(`e2e-${Date.now()}@uchicago.edu`);
  await page.getByRole("combobox", { name: "School" }).fill("University of Chi");
  await page.getByRole("option", { name: /University of Chicago/ }).first().click();
  await page.getByRole("button", { name: "Continue" }).click();

  await page.getByText("3.7–3.89").click();
  await page.getByRole("button", { name: "deals" }).click();
  await page.getByRole("button", { name: "Continue" }).click();

  await page.getByRole("combobox", { name: "Organization" }).fill("Goldman");
  await page.getByRole("option", { name: /Goldman Sachs/ }).first().click();
  await page.getByRole("combobox", { name: "Role" }).fill("Investment Banking Ana");
  await page.getByRole("option", { name: /Investment Banking Analyst/ }).first().click();
  await page.getByRole("button", { name: "Continue" }).click();

  await page.getByLabel("I tried for").fill("IB");
  await expect(page.getByText("Filed under Investment Banking")).toBeVisible();
  await page.getByLabel("How it turned out").selectOption({ label: "Got an offer and took it" });
  await page.getByLabel("What I did next").selectOption({ index: 1 });
  await page.getByRole("button", { name: "Continue" }).click();

  await page.getByLabel("I am at least 13 years old.").check();
  await page.getByLabel("I am 18 or older, or currently enrolled in college.").check();
  await page.getByRole("button", { name: "Submit my path" }).click();
  await expect(page.getByTestId("submit-done")).toBeVisible();
  expect(Date.now() - started).toBeLessThan(180_000); // spec F1: under 3 minutes

  // Full views are unlocked: no wall on a Plan B page.
  await page.goto("/plan-b/investment-banking");
  await expect(page.getByText(/to unlock the full breakdown/)).toHaveCount(0);
});

test("submissions update public pages only after recompute, and only above k", async ({ page, request }) => {
  const tracks = await (await request.get("/api/search?q=Venture%20Capital&kinds=track")).json();
  const vc = tracks.hits.find((h: { label: string }) => h.label === "Venture Capital");
  const schools = await (await request.get("/api/search?q=Ohio%20State&kinds=school")).json();
  const school = schools.hits[0];

  await page.goto("/plan-b/venture-capital");
  await expect(page.getByText(/Not enough data yet/).first()).toBeVisible();

  for (let n = 1; n <= 4; n++) await apiSubmit(request, n, vc.id, school.id);
  await request.post("/api/recompute", { headers: { "x-recompute-token": "e2e-token" } });
  await page.reload();
  await expect(page.getByText(/Not enough data yet/).first()).toBeVisible(); // 4 people: still hidden

  await apiSubmit(request, 5, vc.id, school.id);
  await page.reload();
  await expect(page.getByText(/Not enough data yet/).first()).toBeVisible(); // not until the recompute runs

  const recompute = await request.post("/api/recompute", { headers: { "x-recompute-token": "e2e-token" } });
  expect(recompute.ok()).toBeTruthy();
  await page.reload();
  await expect(page.getByText("Asset Management Analyst")).toBeVisible();
  const sitemap = await (await request.get("/sitemap.xml")).text();
  expect(sitemap).toContain("/plan-b/venture-capital");
});

test("the share card renders as an Open Graph image and the link previews", async ({ page, request }) => {
  await page.goto("/match?school=1&major=45&gpa=3.7-3.89&interests=deals&year=2024&track=investment-banking");
  await page.getByRole("link", { name: /Share/ }).click();
  await expect(page.getByRole("heading", { name: "People with my profile end up in:" })).toBeVisible();
  const ogImage = await page.locator('meta[property="og:image"]').getAttribute("content");
  expect(ogImage).toContain("/api/og?d=");
  const img = await request.get(ogImage!);
  expect(img.headers()["content-type"]).toBe("image/png");
  expect((await img.body()).length).toBeGreaterThan(10_000);
});

test("the verification link marks the submission verified", async ({ page, request }) => {
  const res = await request.post("/api/submit", {
    headers: { "x-forwarded-for": "10.0.1.1" },
    data: {
      email: `verify-${Date.now()}@uchicago.edu`, attest13: true, attestAdultOrEnrolled: true, schoolId: 1, gradYear: 2025, degreeLevel: "bachelors",
      majorCip2: "45", gpaBand: "3.9+", interests: [], positions: [{ orgName: "Evercore", roleName: "Investment Banking Analyst", startYear: 2025 }], attempts: [],
    },
  });
  const { devLink } = await res.json();
  // An email scanner opens the link first (it may follow the old /api/auth/verify form too); the link must survive it.
  const legacy = devLink.replace("/verify?", "/api/auth/verify?");
  expect((await request.get(legacy)).ok()).toBeTruthy();
  expect((await request.get(devLink)).ok()).toBeTruthy();
  await page.goto(devLink);
  await page.getByRole("button", { name: "Sign in to Aheadways" }).click();
  await expect(page.getByTestId("verified-banner")).toBeVisible();
  await expect(page.getByText("1 (1 verified)")).toBeVisible();
});

test("a signed-in person fixes and removes parts of their own path", async ({ page, request }) => {
  const tracks = await (await request.get("/api/search?q=Investment%20Banking&kinds=track")).json();
  const trackId = tracks.hits?.[0]?.id ?? tracks[0]?.id;
  const res = await request.post("/api/submit", {
    headers: { "x-forwarded-for": "10.0.1.2" },
    data: {
      email: `edit-${Date.now()}@uchicago.edu`, attest13: true, attestAdultOrEnrolled: true, schoolId: 1, gradYear: 2025, degreeLevel: "bachelors",
      majorCip2: "45", gpaBand: "3.9+", interests: [], positions: [{ orgName: "Evercore", roleName: "Investment Banking Analyst", startYear: 2025 }],
      attempts: trackId ? [{ trackId, cycleYear: 2024, stageReached: "final_round", outcome: "no_offer" }] : [],
    },
  });
  const { devLink } = await res.json();
  await page.goto(devLink);
  await page.getByRole("button", { name: "Sign in to Aheadways" }).click();
  await page.getByRole("link", { name: "Edit or add to my path" }).click();
  await expect(page).toHaveURL(/\/account\/path/);

  // Fix a year.
  const job = page.getByTestId("path-job").first();
  await job.getByRole("spinbutton", { name: /Start year/ }).fill("2024");
  await job.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();
  await expect(page.getByTestId("path-job").first().getByRole("spinbutton", { name: /Start year/ })).toHaveValue("2024");

  // A contradictory answer is explained, not saved.
  if (trackId) {
    const attempt = page.getByTestId("path-attempt").first();
    await attempt.getByRole("combobox", { name: /Result/ }).selectOption("offer_accepted");
    await attempt.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "If you got an offer" })).toBeVisible();
  }

  // Remove the job.
  await page.getByTestId("path-job").first().getByRole("button", { name: "Remove" }).click();
  await expect(page.getByTestId("path-job")).toHaveCount(0);
  await expect(page.getByText("No jobs yet.")).toBeVisible();

  // Clubs (D-070): a new club by name starts its page; removing it and picking it from the list joins that page again.
  const club = `Maroon Test Society ${Date.now()}`;
  const picker = page.getByTestId("club-picker");
  await picker.getByRole("combobox", { name: "Add a club" }).fill(club);
  await page.getByRole("option", { name: new RegExp(`Add .${club}. as a new club`) }).click();
  await picker.getByRole("button", { name: "Add" }).click();
  await expect(page.getByTestId("path-club").getByRole("link", { name: club })).toBeVisible();
  await page.getByTestId("path-club").getByRole("button", { name: `Remove ${club}` }).click();
  await expect(page.getByTestId("path-club")).toHaveCount(0);
  await picker.getByRole("combobox", { name: "Add a club" }).fill(club.slice(0, 18));
  await page.getByRole("option", { name: new RegExp(club) }).click();
  await picker.getByRole("button", { name: "Add" }).click();
  await expect(page.getByTestId("path-club")).toHaveCount(1);
  await page.goto("/account");
  await expect(page.locator("#clubs").getByRole("link", { name: club })).toBeVisible();
});

test("typing fast never shows results for an older, shorter query", async ({ page }) => {
  // The first keystrokes hit a cold server: their answers ("Uni…" schools) arrive after the full name's.
  const full = "University of Chicago";
  await page.route(/\/api\/search\?/, async (route) => {
    const q = new URL(route.request().url()).searchParams.get("q") ?? "";
    if (q === "Uni") await new Promise((r) => setTimeout(r, 6000));
    await route.continue();
  });
  await page.goto("/submit");
  const school = page.getByRole("combobox", { name: "School" });
  await school.pressSequentially(full, { delay: 200 }); // slower than the debounce, like real typing
  await expect(page.getByRole("option").first()).toHaveText(/University of Chicago/);
  await page.waitForTimeout(3500); // the stale "Uni" answer lands now and must be ignored
  await expect(page.getByRole("option").first()).toHaveText(/University of Chicago/);
});

test("a signed-in student tracks applications in one tap and shares a Wrapped card", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(`tracker-${Date.now()}@uchicago.edu`);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await page.getByRole("link", { name: "Dev sign-in link" }).click();
  await page.getByRole("button", { name: "Sign in to Aheadways" }).click();
  await expect(page).toHaveURL(/\/account/);
  await page.goto("/tracker");

  // Thirty-second background, then the board.
  await page.getByRole("combobox", { name: "School" }).fill("University of Chi");
  await page.getByRole("option", { name: /University of Chicago/ }).first().click();
  await page.getByRole("combobox", { name: "Major" }).fill("economics");
  await expect(page.getByText("Filed under Social Sciences")).toBeVisible();
  await page.getByLabel(/18 or older/).check();
  await page.getByRole("button", { name: "Save and start tracking" }).click();

  await page.getByRole("combobox", { name: "Firm" }).first().fill("Everc");
  await page.getByRole("option", { name: /Evercore/ }).first().click();
  await page.getByRole("combobox", { name: "Goal", exact: true }).fill("investment banking");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByText("Investment Banking · Applied")).toBeVisible();
  await page.getByRole("button", { name: "→ First round" }).click();
  await expect(page.getByText("Investment Banking · First round")).toBeVisible();

  await page.goto("/wrapped");
  await page.getByRole("button", { name: "Create my share link" }).click();
  const link = page.getByRole("link", { name: "Share on LinkedIn" });
  await expect(link).toBeVisible();
  const url = await page.getByLabel("Invite link").inputValue();
  await page.goto(new URL(url).pathname);
  await expect(page.getByRole("heading", { name: "Recruiting, wrapped." })).toBeVisible();
});

test("Career Twins, comparisons, campus census and the satisfaction index render with labeled data", async ({ page }) => {
  await page.goto("/twins?major=45&gpa=3.4-3.69&track=1&sm=any&gm=near");
  await expect(page.getByRole("heading", { name: "Where they were, one, three and five years out" })).toBeVisible();
  await expect(page.getByText("Observed data").first()).toBeVisible();
  await page.goto("/compare?c=org:evercore,type:consulting&goal=private-equity");
  await expect(page.getByRole("heading", { name: "Side by side" })).toBeVisible();
  await page.goto("/schools/university-of-chicago");
  await expect(page.getByRole("heading", { name: "What students go for" })).toBeVisible();
  await page.goto("/satisfaction?by=industry");
  await expect(page.getByRole("heading", { name: "The index" })).toBeVisible();
  await page.goto("/plan-b?track=1&outcome=no_offer&gpa=3.4-3.69");
  await expect(page.getByRole("heading", { name: /Where people like you went after/ })).toBeVisible();
});

test("a student tracks a firm from the live board, turns on alerts, and starts a club page", async ({ page }) => {
  await page.goto("/live");
  const row = page.getByTestId("board-row").filter({ hasText: "Evercore" });
  await expect(row.getByText(/Open · closes/)).toBeVisible();
  // Tracking needs an account: the button sends you to sign in, then back to the board.
  await row.getByRole("button", { name: "Track Evercore" }).click();
  await expect(page).toHaveURL(/\/login\?next=%2Flive|\/login\?next=\/live/);
  await expect(page.getByText(/track firms and get an email/i)).toBeVisible();
  await page.getByLabel("Email").fill(`board-${Date.now()}@uchicago.edu`);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await page.getByRole("link", { name: "Dev sign-in link" }).click();
  await page.getByRole("button", { name: "Sign in to Aheadways" }).click();
  await expect(page).toHaveURL(/\/live/);

  const again = page.getByTestId("board-row").filter({ hasText: "Evercore" });
  await again.getByRole("button", { name: "Track Evercore" }).click();
  await expect(page.getByTestId("board-row").filter({ hasText: "Evercore" }).getByRole("button", { name: "Tracking Evercore" })).toBeDisabled();
  await page.getByTestId("board-row").filter({ hasText: "Evercore" }).getByRole("button", { name: "Email me about Evercore" }).click();
  await expect(page.getByTestId("board-row").filter({ hasText: "Evercore" }).getByRole("button", { name: "Stop alerts for Evercore" })).toBeVisible();

  // It's in their applications, and the alert is listed on their account.
  await page.goto("/tracker");
  await expect(page.getByText("Evercore").first()).toBeVisible();
  await page.goto("/account");
  await expect(page.locator("#alerts").getByRole("link", { name: "Evercore" })).toBeVisible();

  // A club page, with an invite link for members.
  const clubName = `Test Investment Club ${Date.now()}`;
  await page.goto("/clubs/new");
  await page.getByLabel("Club name").fill(clubName);
  await page.getByRole("button", { name: "Create the page" }).click();
  await expect(page.getByRole("status")).toContainText("Your page is live");
  await expect(page.getByText(/Fewer than five members/)).toBeVisible();
  const invite = await page.locator("input[readonly]").first().inputValue();
  expect(invite).toMatch(/\/c\/[a-z0-9]{8}\?via=club$/); // tagged for the milestones page (D-072)

  // Typing the same club again offers the existing page instead of a second one (D-069).
  await page.goto("/clubs/new");
  await page.getByLabel("Club name").fill(clubName.slice(0, 18));
  await page.getByRole("option", { name: new RegExp(clubName) }).click();
  await expect(page.getByTestId("club-exists")).toContainText("already has a page");
  await expect(page.getByRole("button", { name: "Create the page" })).toHaveCount(0);
});

test("the board finds any firm, and the careers page shows every industry", async ({ page }) => {
  // A firm with nothing posted still comes up in a search, ready to follow (D-068).
  await page.goto("/live?q=Lazard");
  const row = page.getByTestId("board-row").filter({ hasText: "Lazard" });
  await expect(row.getByText(/No opening found yet/)).toBeVisible();
  await expect(row.getByRole("button", { name: "Email me about Lazard" })).toBeVisible();

  await page.goto("/careers");
  for (const sector of ["Real estate", "Medicine and health care", "Law", "Consulting, accounting and advisory", "Media, arts and sports"]) {
    await expect(page.getByRole("heading", { name: sector, level: 2 })).toBeVisible();
  }
  await expect(page.getByRole("link", { name: "Economic Consulting" })).toBeVisible();
});

test("a Plan B report is shareable as an image, and the decision question takes an answer", async ({ page, request }) => {
  await page.goto("/reports/all/investment-banking");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("What happened when Plan A didn't work?");
  const rows = page.getByTestId("report-rows").getByRole("listitem");
  expect(await rows.count()).toBeGreaterThan(0);
  // Rare destinations are named as groups, never one "combined" bucket (D-062).
  await expect(page.getByTestId("report-rows")).not.toContainText(/combined/i);
  const img = await request.get("/api/reports/all/investment-banking?size=wide");
  expect(img.status()).toBe(200);
  expect(img.headers()["content-type"]).toContain("image/png");
  const story = await request.get("/api/reports/all/investment-banking?size=story&download=1");
  expect(story.headers()["content-disposition"]).toContain("attachment");

  // A school without enough of its own paths says so and shows similar schools instead.
  await page.goto("/reports/university-of-chicago/investment-banking");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  await page.getByRole("button", { name: "Yes, it changed my plans" }).click();
  await page.getByLabel(/What will you do differently/).fill("Applying to corporate development roles as well");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText(/Thank you/)).toBeVisible();
});

test("a tagged link leaves only its tag, and the first tag stays (D-072)", async ({ page, context }) => {
  await page.goto("/plan-b?via=qr");
  const tag = async () => (await context.cookies()).find((c) => c.name === "exits_via")?.value;
  expect(await tag()).toBe("qr");
  await page.goto("/?via=reddit");
  expect(await tag()).toBe("qr");
});

test("the code from the sign-in email signs in the tab you asked from (D-073)", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(`code-${Date.now()}@uchicago.edu`);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  const code = (await page.getByTestId("dev-code").textContent())!.trim();
  await page.getByTestId("code-input").fill(code);
  await page.getByRole("button", { name: "Sign in here" }).click();
  await page.waitForURL("**/account**");
  await expect(page.locator("header").getByRole("link", { name: "Account" })).toBeVisible();
});

test("the tab you started in notices when the email link signs you in elsewhere (D-073)", async ({ page, context }) => {
  await page.goto("/explore");
  await expect(page.locator("header").getByRole("link", { name: "Sign in" })).toBeVisible();
  const res = await context.request.post("/api/auth/start", { data: { email: `tabs-${Date.now()}@uchicago.edu` } });
  const { devLink } = await res.json();
  const other = await context.newPage();
  await other.goto(devLink);
  await other.getByRole("button", { name: "Sign in to Aheadways" }).click();
  await other.waitForURL("**/account**");
  // No reload in the first tab: the header updates on its own.
  await expect(page.locator("header").getByRole("link", { name: "Account" })).toBeVisible();
  // And asking to sign in again just carries on.
  await page.goto("/login");
  await expect(page).toHaveURL(/\/account$/);
});
