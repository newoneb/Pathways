// Opening watcher (D-068): reading public job-board feeds and deciding what belongs on the board.
import { describe, expect, it } from "vitest";
import { candidateTokens, earlyCareer, feedUrl, listTrack, outsideUs, parseFeed, parseListings, sameEmployer, summerOf, trackOfPosting } from "../../lib/watch";

describe("job-board feeds", () => {
  it("reads Greenhouse, Lever, Ashby, SmartRecruiters and Workable into one shape", () => {
    const gh = parseFeed("greenhouse", "point72", {
      jobs: [{ id: 8876354002, title: "2028 Point72 Academy Investment Analyst Summer Internship Program - US", absolute_url: "https://boards.greenhouse.io/point72/jobs/8876354002", location: { name: "New York" }, first_published: "2026-10-19T12:01:48-04:00", updated_at: "2026-10-22T12:15:32-04:00", application_deadline: "2027-01-15" }],
    });
    expect(gh).toEqual([{ id: "8876354002", title: "2028 Point72 Academy Investment Analyst Summer Internship Program - US", url: "https://boards.greenhouse.io/point72/jobs/8876354002", location: "New York", published: "2026-10-19", deadline: "2027-01-15" }]);
    const lever = parseFeed("lever", "palantir", [{ id: "6ed7", text: "Software Engineer, Intern", hostedUrl: "https://jobs.lever.co/palantir/6ed7", createdAt: 1786469891368, categories: { location: "New York, NY", commitment: "Internship" }, country: "US" }]);
    expect(lever[0]).toMatchObject({ id: "6ed7", title: "Software Engineer, Intern", url: "https://jobs.lever.co/palantir/6ed7", location: "New York, NY, US" });
    expect(lever[0].published).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const ashby = parseFeed("ashby", "ramp", { jobs: [{ id: "34", title: " Finance Intern ", jobUrl: "https://jobs.ashbyhq.com/ramp/34", location: "New York, NY (HQ)", publishedAt: "2026-04-07T17:12:35.753+00:00", isListed: true }, { id: "35", title: "Hidden", isListed: false }] });
    expect(ashby).toEqual([{ id: "34", title: "Finance Intern", url: "https://jobs.ashbyhq.com/ramp/34", location: "New York, NY (HQ)", published: "2026-04-07", deadline: null }]);
    const sr = parseFeed("smartrecruiters", "AbbVie", { content: [{ id: "7438", name: "2027 Summer Intern - Finance", releasedDate: "2026-09-01T00:00:00Z", location: { city: "North Chicago", country: "us" } }] });
    expect(sr[0].url).toBe("https://jobs.smartrecruiters.com/AbbVie/7438");
    const wk = parseFeed("workable", "acme", { jobs: [{ shortcode: "AB12", title: "Marketing Intern", url: "https://apply.workable.com/j/AB12", published_on: "2026-11-02", city: "Chicago", country: "United States" }] });
    expect(wk[0]).toMatchObject({ id: "AB12", published: "2026-11-02", location: "Chicago, United States" });
    expect(parseFeed("greenhouse", "x", null)).toEqual([]);
    expect(feedUrl("lever", "jane street")).toBe("https://api.lever.co/v0/postings/jane%20street?mode=json");
  });
});

describe("what goes on the board", () => {
  it("keeps internships and summer programs, not experienced hires, events or off-cycle terms", () => {
    for (const t of ["Software Engineering Intern", "2027 Summer Internship - Investment Services", "Investment Banking Summer Analyst", "Product Manager Intern", "Quantitative Trader Internship (Summer 2027)", "Co-op, Mechanical Engineering"]) expect(earlyCareer(t), t).toBe(true);
    for (const t of ["Senior Software Engineer", "Academy Senior Recruiter", "Point72 Academy Coffee Chats — Class of 2029 (US)", "Fall 2027 Software Intern", "Investment Analyst Program for Experienced Professionals", "Internship Program Manager"]) expect(earlyCareer(t), t).toBe(false);
  });

  it("sets aside roles clearly outside the U.S.", () => {
    expect(outsideUs("2027 Point72 Academy Investment Analyst Summer Internship Program - Hong Kong", "Hong Kong")).toBe(true);
    expect(outsideUs("2028 Summer Trading Internship - London", "New York")).toBe(true);
    expect(outsideUs("Summer Analyst", "London, UK")).toBe(true);
    expect(outsideUs("Summer Analyst", "New York")).toBe(false);
    expect(outsideUs("Summer Analyst", "New York; London")).toBe(false);
    expect(outsideUs("Summer Analyst - US", "")).toBe(false);
  });

  it("files a posting under the summer in its title, or the next summer", () => {
    expect(summerOf("2028 Point72 Academy Investment Analyst Summer Internship Program - US", "2026-12-03")).toBe(2028);
    expect(summerOf("Software Engineering Intern", "2026-12-03")).toBe(2027);
    expect(summerOf("Software Engineering Intern", "2027-03-01")).toBe(2027);
    expect(summerOf("2025 Summer Analyst", "2026-12-03")).toBeNull();
  });

  it("picks a career path from the title, else from the kind of employer", () => {
    expect(trackOfPosting("Summer Analyst - Real Estate Development", "real_estate")).toBe("real-estate-development");
    expect(trackOfPosting("Summer Analyst", "bank")).toBe("investment-banking");
    expect(trackOfPosting("Summer Associate", "law")).toBe("big-law");
    expect(trackOfPosting("Intern", "corp")).toBeNull();
  });

  // Real titles from the community list that a loose word match had filed wrongly.
  it("does not read a career path out of part of another word", () => {
    const cases: [string, string | null][] = [
      ["Agent Evaluation & Evolution Machine Learning Engineer Intern", "machine-learning-ai"],
      ["Quantum Computing Software Engineer Intern", "big-tech-swe"],
      ["Software Quality Assurance Intern", "big-tech-swe"],
      ["Intellectual Property Intern", "big-law"],
      ["AI Residency Program", "machine-learning-ai"],
      ["Software Engineering Residency", "big-tech-swe"],
      ["Data Architect Intern", null],
      ["Hardware Development Engineer Intern", "electrical-engineering"],
      ["Manufacturing Engineer Intern - Summer 2027", "industrial-manufacturing-engineering"],
      ["Quantitative Researcher Intern", "quant-research"],
      ["Valuation Intern", "transaction-advisory"],
      ["Internal Medicine Residency", "residency"],
      ["Assurance Intern", "accounting-audit"],
      ["Software Engineering Intern - Software Tools and Assurance", "big-tech-swe"],
      ["Market Research Intern", "marketing"],
      ["Operations Research Intern", "data-science"],
      ["Product Intern - Physical Trading Cards", null],
      ["Sales & Trading Summer Analyst", "sales-trading"],
      ["Summer Internship Program - Systematic Trading Technology Software Engineer", "big-tech-swe"],
    ];
    for (const [title, track] of cases) expect(trackOfPosting(title, null), title).toBe(track);
  });

  it("lets the list's own field decide when a title only says research", () => {
    expect(listTrack("Research Intern - Robotics", "AI/ML/Data")).toBe("machine-learning-ai");
    expect(listTrack("PhD Research Intern - Circuits", "Hardware")).toBe("electrical-engineering");
    expect(listTrack("Research Intern", "")).toBe("academic-research");
    expect(listTrack("Hardware Intern", "Hardware")).toBe("electrical-engineering");
    expect(listTrack("Software Engineer Intern", "AI/ML/Data")).toBe("big-tech-swe");
    expect(listTrack("Systematic Trading Intern", "Quant")).toBe("quant-trading");
  });
});

describe("finding employers' boards", () => {
  it("tries the name joined, hyphenated and its first word", () => {
    expect(candidateTokens("Jane Street")).toEqual(["janestreet", "jane-street", "jane"]);
    expect(candidateTokens("The Brattle Group")).toEqual(["brattle", "brattlegroup"]);
  });

  it("accepts a board only when its name is the employer's", () => {
    expect(sameEmployer("Point72", "Point72")).toBe(true);
    expect(sameEmployer("Jane Street Capital", "Jane Street")).toBe(true);
    expect(sameEmployer("The Brattle Group, Inc.", "The Brattle Group")).toBe(true);
    expect(sameEmployer("Two Sigma", "TPG", ["Texas Pacific Group"])).toBe(false);
    expect(sameEmployer("Citadel Credit Union", "Citadel")).toBe(false);
    expect(sameEmployer("Goldman Sachs & Co. LLC", "GS", ["Goldman Sachs"])).toBe(true);
  });
});

describe("the community internship list", () => {
  it("keeps U.S. listings for the summers on the board", () => {
    const rows = parseListings(
      [
        { id: "a", company_name: "Jane Street", title: "Trading Intern", terms: ["Summer 2027"], locations: ["New York, NY"], active: true },
        { id: "b", company_name: "Jane Street", title: "Trading Intern", terms: ["Summer 2027"], locations: ["London, UK"], active: true },
        { id: "c", company_name: "Acme", title: "SWE Intern", terms: ["Fall 2026"], locations: ["Remote in USA"], active: true },
        { id: "d", company_name: "Acme", title: "SWE Intern", terms: ["Summer 2028"], locations: ["Toronto, ON", "Chicago, IL"], active: false },
        { id: "e", company_name: "Hidden", title: "Intern", terms: ["Summer 2027"], locations: [], is_visible: false },
      ],
      [2027, 2028],
    );
    expect(rows.map((r) => [r.id, r.summer])).toEqual([
      ["a", 2027],
      ["d", 2028],
    ]);
  });
});
