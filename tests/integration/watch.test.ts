// D-066 to D-069: the opening watcher, the wider set of industries, O*NET and CMS, and club names.
import { and, eq, like } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import * as t from "../../db/schema";
import { matchRole, retypeAutoOrgs } from "../../lib/auto-match";
import { board } from "../../lib/board";
import { careerDirectory } from "../../lib/careers";
import { clubKey, createClub, searchClubs } from "../../lib/clubs";
import type { Db } from "../../lib/db";
import { loadOccupations, onetVersion, parseOnetOccupations, parseOnetTitles, roleFromOccupation, titleKey } from "../../lib/occupations";
import type { Fetcher } from "../../lib/official";
import { cmsCsvUrl, parseCmsHospitals } from "../../lib/official";
import { seedDevSchools, seedTaxonomy } from "../../lib/seed";
import { discoverBoards, savePostings, seedJobSources, syncBoards, syncList, syncSource } from "../../lib/watch";
import { freshDb } from "../helpers/db";

const TODAY = "2026-12-03";
let db: Db;
const orgId = async (slug: string) => (await db.select({ id: t.orgs.id }).from(t.orgs).where(eq(t.orgs.slug, slug)))[0].id;
/** A fetcher that answers from a table of URLs; anything else is a 404. */
const fake =
  (routes: Record<string, unknown>): Fetcher =>
  async (url) => {
    const hit = Object.entries(routes).find(([k]) => url.startsWith(k));
    if (!hit) return new Response("not found", { status: 404 });
    return new Response(typeof hit[1] === "string" ? hit[1] : JSON.stringify(hit[1]), { status: 200 });
  };

beforeEach(async () => {
  db = (await freshDb()).db as unknown as Db;
  await seedTaxonomy(db);
  await seedDevSchools(db);
});

describe("employers' job boards (D-068)", () => {
  it("adds internships from a board, skips other jobs, and closes what's taken down", async () => {
    const janeStreet = await orgId("jane-street");
    const [src] = await db.insert(t.jobSources).values({ orgId: janeStreet, kind: "greenhouse", token: "janestreet" }).returning();
    const jobs = (titles: string[]) => ({ jobs: titles.map((title, i) => ({ id: i + 1, title, absolute_url: `https://boards.greenhouse.io/janestreet/jobs/${i + 1}`, location: { name: "New York" }, first_published: "2026-09-01T00:00:00Z" })) });
    const meta = { "https://boards-api.greenhouse.io/v1/boards/janestreet": { name: "Jane Street" } };
    await syncSource(db, fake({ "https://boards-api.greenhouse.io/v1/boards/janestreet/jobs": jobs(["Quantitative Trader Intern", "Software Engineer", "2028 Summer Trading Internship - London"]), ...meta }), src, TODAY);
    let posted = await db.select().from(t.postings).where(eq(t.postings.orgId, janeStreet));
    expect(posted.map((p) => [p.title, p.status, p.cycleYear])).toEqual([["Quantitative Trader Intern", "open", 2027]]);
    const [check] = await db.select().from(t.jobSources).where(eq(t.jobSources.id, src.id));
    expect(check.lastStatus).toBe("ok: 1 internships of 3 jobs");

    // Next hour the posting is gone from the feed: closed, and it shows as closed on the board.
    await syncSource(db, fake({ "https://boards-api.greenhouse.io/v1/boards/janestreet/jobs": jobs([]) }), { ...src, lastCheckedAt: new Date() }, TODAY);
    posted = await db.select().from(t.postings).where(eq(t.postings.orgId, janeStreet));
    expect(posted.map((p) => p.status)).toEqual(["closed"]);
  });

  it("turns off a board whose name belongs to someone else", async () => {
    const [src] = await db.insert(t.jobSources).values({ orgId: await orgId("jane-street"), kind: "greenhouse", token: "jane" }).returning();
    await syncSource(db, fake({ "https://boards-api.greenhouse.io/v1/boards/jane": { name: "Jane's Pet Supplies" } }), src, TODAY);
    const [after] = await db.select().from(t.jobSources).where(eq(t.jobSources.id, src.id));
    expect(after.enabled).toBe(false);
    expect(after.lastStatus).toContain("Jane's Pet Supplies");
  });

  it("records a board that can't be reached and moves on, with a one-line summary", async () => {
    const [down] = await db.insert(t.jobSources).values({ orgId: await orgId("jane-street"), kind: "lever", token: "down" }).returning();
    await db.insert(t.jobSources).values({ orgId: await orgId("evercore"), kind: "lever", token: "up" });
    const fetcher: Fetcher = async (url) => {
      if (url.includes("/down")) throw new Error("fetch failed");
      return new Response(JSON.stringify([{ id: "a1", text: "Summer Analyst Intern", hostedUrl: "https://jobs.lever.co/up/a1", categories: { location: "New York, NY" }, createdAt: 1790000000000 }]), { status: 200 });
    };
    const summary = await syncBoards(db, fetcher, 5000, TODAY);
    expect(summary).toBe("2 of 2 boards read: +1 new, 0 closed; 1 not read (lever:down failed)");
    const [after] = await db.select().from(t.jobSources).where(eq(t.jobSources.id, down.id));
    expect(after.lastStatus).toBe("failed: fetch failed");
    expect(after.lastCheckedAt).not.toBeNull();
  });

  it("finds a board by trying the employer's name and checking the board's own name", async () => {
    const found = await discoverBoards(db, fake({ "https://boards-api.greenhouse.io/v1/boards/janestreet": { name: "Jane Street" } }), 5000, 60_000);
    expect(found).toContain("Jane Street → greenhouse:janestreet");
    const rows = await db.select().from(t.jobSources).where(eq(t.jobSources.token, "janestreet"));
    expect(rows).toHaveLength(1);
    // Already tried this month: not tried again.
    expect(await discoverBoards(db, fake({}), 5000, 60_000)).toEqual([]);
  });

  it("seeds known boards by employer name", async () => {
    expect(await seedJobSources(db, [["Jane Street", "greenhouse", "janestreet"], ["Nobody Inc", "lever", "nobody"], ["Evercore", "workday", "x"]])).toBe(1);
    expect(await seedJobSources(db, [["Jane Street", "greenhouse", "janestreet"]])).toBe(0);
  });
});

describe("the community internship list (D-068)", () => {
  it("matches employers by name or alias, adds unknown ones out of search, and fills the board", async () => {
    const listing = (id: string, company: string, title: string, extra: Record<string, unknown> = {}) => ({ id, company_name: company, title, url: `https://example.com/${id}`, active: true, is_visible: true, terms: ["Summer 2027"], locations: ["New York, NY"], date_posted: 1790000000, category: "Software", ...extra });
    const list = [listing("1", "Jane Street", "Software Engineer Intern"), listing("2", "Tiny Robotics Co", "Hardware Intern", { category: "Hardware" }), listing("3", "Jane Street", "Old Intern", { active: false }), listing("4", "Goldman Sachs", "2028 Summer Analyst - Investment Banking", { terms: ["Summer 2028"] }), listing("5", "Regional Airport Authority", "Software Intern"), listing("6", "Goldman Sachs", "2028 Software Engineering Summer Analyst", { terms: ["Summer 2028"] })];
    const fetcher = fake({ "https://raw.githubusercontent.com/SimplifyJobs/Summer2027-Internships/": list });
    expect(await syncList(db, fetcher, TODAY)).toContain("5 open, +5 new");
    const tiny = (await db.select().from(t.orgs).where(eq(t.orgs.name, "Tiny Robotics Co")))[0];
    expect(tiny.source).toBe("auto");
    expect(tiny.type).toBe("tech");
    // A software internship doesn't make the employer a tech company.
    expect((await db.select().from(t.orgs).where(eq(t.orgs.name, "Regional Airport Authority")))[0].type).toBe("corp");
    const gs = await db.select({ title: t.postings.title, cycle: t.postings.cycleYear, track: t.tracks.slug }).from(t.postings).innerJoin(t.tracks, eq(t.tracks.id, t.postings.trackId)).where(eq(t.postings.orgId, await orgId("goldman-sachs")));
    expect(gs.map((g) => [g.title, g.cycle, g.track]).sort()).toEqual([["2028 Software Engineering Summer Analyst", 2028, "big-tech-swe"], ["2028 Summer Analyst - Investment Banking", 2028, "investment-banking"]]);

    // The board for summer 2027 lists them; a search also finds firms with nothing posted.
    const rows = await board(db, 2027, { today: TODAY });
    expect(rows.map((r) => r.org.name).sort()).toEqual(["Jane Street", "Regional Airport Authority", "Tiny Robotics Co"]);
    const evercore = await board(db, 2027, { q: "evercore", today: TODAY });
    expect(evercore.map((r) => [r.org.name, r.postings.length])).toEqual([["Evercore", 0]]);
    const banking = await board(db, 2028, { field: "banking", today: TODAY });
    expect(banking.map((r) => r.org.name)).toEqual(["Goldman Sachs"]);
    // A bank's software internship isn't shown under Banking.
    expect(banking[0].postings.map((p) => p.title)).toEqual(["2028 Summer Analyst - Investment Banking"]);

    // A listing marked inactive later closes the posting.
    await syncList(db, fake({ "https://raw.githubusercontent.com/SimplifyJobs/Summer2027-Internships/": [listing("1", "Jane Street", "Software Engineer Intern", { active: false }), ...list.slice(1)] }), TODAY);
    const [js] = await db.select().from(t.postings).where(eq(t.postings.externalId, "list:1"));
    expect(js.status).toBe("closed");
  });

  it("re-opens a posting that comes back", async () => {
    const org = await orgId("evercore");
    const item = { externalId: "list:x", orgId: org, title: "Summer Analyst", url: null, open: true, opensOn: TODAY, deadline: null, cycle: 2027, track: "investment-banking" };
    await savePostings(db, "list:", [item]);
    await savePostings(db, "list:", [], new Date(Date.now() + 1000));
    expect((await db.select().from(t.postings).where(like(t.postings.externalId, "list:%")))[0].status).toBe("closed");
    const r = await savePostings(db, "list:", [item], new Date(Date.now() + 2000));
    expect(r.reopened).toBe(1);
    // Better rules re-file postings already on the board.
    await savePostings(db, "list:", [{ ...item, track: "restructuring-advisory" }], new Date(Date.now() + 3000));
    const [p] = await db.select({ track: t.tracks.slug }).from(t.postings).innerJoin(t.tracks, eq(t.tracks.id, t.postings.trackId)).where(eq(t.postings.externalId, "list:x"));
    expect(p.track).toBe("restructuring-advisory");
  });

  it("shows a role posted once per city as one line", async () => {
    const org = await orgId("lazard");
    const item = (id: string) => ({ externalId: `list:city-${id}`, orgId: org, title: "Financial Advisory Summer Analyst", url: `https://example.com/${id}`, open: true, opensOn: TODAY, deadline: null, cycle: 2027, track: "investment-banking" });
    await savePostings(db, "list:city-", [item("ny"), item("chi"), { ...item("sf"), title: "Financial  advisory summer analyst " }]);
    const [row] = await board(db, 2027, { q: "lazard", today: TODAY });
    expect(row.postings.map((p) => p.title)).toEqual(["Financial Advisory Summer Analyst"]);
  });
});

describe("industries beyond finance (D-066)", () => {
  it("has employer types, career paths and roles across industries", async () => {
    const types = Object.fromEntries((await db.select({ slug: t.orgs.slug, type: t.orgs.type }).from(t.orgs).where(and())).map((o) => [o.slug, o.type]));
    expect(types["cornerstone-research"]).toBe("econ");
    expect(types["kirkland-and-ellis"]).toBe("law");
    expect(types["deloitte"]).toBe("accounting");
    expect(types["google"]).toBe("tech");
    expect(types["real-estate-unlisted"]).toBe("real_estate");
    const dir = await careerDirectory(db);
    const names = dir.map((s) => s.name);
    expect(names).toEqual(expect.arrayContaining(["Finance", "Real estate", "Medicine and health care", "Law", "Consulting, accounting and advisory"]));
    const health = dir.find((s) => s.id === "health")!.paths.map((p) => p.name);
    expect(health).toEqual(expect.arrayContaining(["Nursing", "Residency", "Public Health", "Med School"]));
    expect(dir.reduce((n, s) => n + s.paths.length, 0)).toBeGreaterThanOrEqual(90);
  });

  it("matches typed titles in new fields, and guesses the kind of new employers", async () => {
    const roleSlug = async (title: string, org: string | null) => {
      const type = org ? (await db.select({ type: t.orgs.type }).from(t.orgs).where(eq(t.orgs.slug, org)))[0].type : null;
      const r = await matchRole(db, title, type);
      return r.id ? (await db.select({ slug: t.roles.slug }).from(t.roles).where(eq(t.roles.id, r.id)))[0].slug : null;
    };
    expect(await roleSlug("Analyst", "cornerstone-research")).toBe("economic-consulting-analyst");
    expect(await roleSlug("Summer Associate", "kirkland-and-ellis")).toBe("associate-attorney");
    expect(await roleSlug("Registered Nurse", null)).toBe("registered-nurse");
    expect(await roleSlug("Real Estate Development Associate", null)).toBe("real-estate-development-associate");
    await db.insert(t.orgs).values([
      { name: "Lakeshore Realty", slug: "lakeshore-realty", type: "corp", source: "auto" },
      { name: "Mystery Corp", slug: "mystery-corp", type: "corp", source: "auto" },
      { name: "Admin Picked Realty", slug: "admin-picked-realty", type: "bank", source: "auto" },
    ]);
    expect(await retypeAutoOrgs(db)).toBe(1);
    const after = Object.fromEntries((await db.select({ slug: t.orgs.slug, type: t.orgs.type }).from(t.orgs).where(eq(t.orgs.source, "auto"))).map((o) => [o.slug, o.type]));
    expect(after).toMatchObject({ "lakeshore-realty": "real_estate", "mystery-corp": "corp", "admin-picked-realty": "bank" });
  });
});

describe("O*NET occupations (D-067)", () => {
  const OCC = `"O*NET-SOC Code","Title","Description"\n"19-3051.00","Urban and Regional Planners","Develop plans..."\n"35-2014.00","Cooks, Restaurant","Prepare food, with ""quotes"", too."\n"13-2051.00","Financial and Investment Analysts","Conduct analyses"`;
  const TITLES = `O*NET-SOC Code,Title,Job Title,Short Title,Source(s)\n19-3051.00,Urban and Regional Planners,City Planner,,"04, 07"\n19-3051.00,Urban and Regional Planners,Urban Planner,,08\n35-2014.00,"Cooks, Restaurant",Line Cook,,08\n13-2051.00,Financial and Investment Analysts,Securities Analyst,,08`;

  it("reads the CSVs, finds the newest version, and keys titles", () => {
    expect(parseOnetOccupations(OCC)).toEqual([
      { soc: "19-3051.00", title: "Urban and Regional Planners" },
      { soc: "35-2014.00", title: "Cooks, Restaurant" },
      { soc: "13-2051.00", title: "Financial and Investment Analysts" },
    ]);
    expect(parseOnetTitles(TITLES)).toContainEqual({ soc: "35-2014.00", title: "Line Cook" });
    expect(onetVersion('<a href="/dl_files/database/db_30_2_csv/x">old</a> <a href="/dl_files/database/db_31_0_excel.zip">new</a>')).toBe("31_0");
    expect(titleKey("Registered Nurse (RN) – Café")).toBe("registered nurse rn cafe");
  });

  it("files a title no rule knows under its occupation, reusing our role when it's the only one", async () => {
    await loadOccupations(db, parseOnetOccupations(OCC), parseOnetTitles(TITLES));
    const name = async (id: number | null) => (id ? (await db.select({ name: t.roles.name, family: t.roles.family }).from(t.roles).where(eq(t.roles.id, id)))[0] : null);
    expect(await name(await roleFromOccupation(db, "City planner"))).toEqual({ name: "Urban Planner", family: "urban planner" });
    expect(await name(await roleFromOccupation(db, "Line Cook"))).toEqual({ name: "Line Cook", family: "cooks, restaurant" });
    // Several of our roles share this occupation code, so a new role is filed under the occupation.
    expect(await name(await roleFromOccupation(db, "Securities Analyst"))).toEqual({ name: "Securities Analyst", family: "financial and investment analysts" });
    expect(await roleFromOccupation(db, "Wizard")).toBeNull();
    // matchRole falls back to it.
    const r = await matchRole(db, "Line Cook", null);
    expect(await name(r.id)).toEqual({ name: "Line Cook", family: "cooks, restaurant" });
  });
});

describe("CMS hospitals (D-067)", () => {
  it("finds the CSV in the catalog entry and reads hospitals", () => {
    expect(cmsCsvUrl({ distribution: [{ data: { downloadURL: "https://data.cms.gov/x/Hospital_General_Information.csv" } }] })).toBe("https://data.cms.gov/x/Hospital_General_Information.csv");
    expect(cmsCsvUrl({ distribution: [] })).toBeNull();
    const rows = parseCmsHospitals('﻿"Facility ID","Facility Name","Address","City/Town","State"\n"140088","UNIVERSITY OF CHICAGO MEDICAL CENTER","5841 S MARYLAND","CHICAGO","IL"\n"","NO ID","x","y","z"');
    expect(rows).toEqual([{ id: "140088", name: "UNIVERSITY OF CHICAGO MEDICAL CENTER", city: "CHICAGO", state: "IL" }]);
  });
});

describe("club names (D-069)", () => {
  it("treats spellings of one club at one school as the same club", async () => {
    expect(clubKey("TAMID Group at UChicago")).toBe(clubKey("Tamid"));
    expect(clubKey("Investment Banking Club")).toBe("investment banking");
    const [u] = await db.insert(t.users).values({ email: "lead@uchicago.edu", emailType: "edu", verifiedAt: new Date() }).returning({ id: t.users.id });
    const school = (await db.select({ id: t.schools.id }).from(t.schools).where(eq(t.schools.slug, "university-of-chicago")))[0].id;
    expect((await createClub(db, u.id, "TAMID Group", school)).ok).toBe(true);
    const again = await createClub(db, u.id, "Tamid", school);
    expect(again.ok).toBe(false);
    expect(!again.ok && again.existing).toBeTruthy();
    expect((await createClub(db, u.id, "Tamid", null)).ok).toBe(true); // no school: a different page
    expect((await searchClubs(db, "tam", school)).map((c) => c.schoolId)).toEqual([school, null]);
  });
});
