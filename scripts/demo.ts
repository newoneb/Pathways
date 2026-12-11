// The demo cohort from the command line (D-074). Uses the local database, or DATABASE_URL=… for another.
//   npm run demo -- load [--per-school=200]   all 50 universities (10 to 500 each), then demo mode on
//   npm run demo -- on | off                  put demo data in the numbers, or take it out
//   npm run demo -- delete                    remove every made-up person, then demo mode off
//   npm run demo -- status
// In local development made-up people always count (lib/env.ts); the switch matters on the live site.
import { getDb } from "../lib/db";
import { DEMO_PER_SCHOOL, DEMO_SCHOOLS, countDemo, deleteDemoBatch, loadDemoSchool } from "../lib/demo-cohort";
import { recompute } from "../lib/recompute";
import { DEMO_MODE, getSetting, setSetting } from "../lib/settings";

async function main() {
  const [cmd = "status", ...rest] = process.argv.slice(2);
  const per = Math.min(DEMO_PER_SCHOOL, Math.max(10, Number(rest.find((a) => a.startsWith("--per-school="))?.split("=")[1] ?? 200)));
  const db = await getDb();
  if (cmd === "load") {
    let total = 0;
    for (let i = 0; i < DEMO_SCHOOLS.length; i++) {
      const n = await loadDemoSchool(db, i, { perSchool: per });
      total += n;
      console.log(`${String(i + 1).padStart(2)} / ${DEMO_SCHOOLS.length}  ${DEMO_SCHOOLS[i].name}: ${n ? `${n} people` : "not in this database's school list, skipped"}`);
    }
    await setSetting(db, DEMO_MODE, "on");
    console.log(`Loaded ${total.toLocaleString()} made-up people. Demo mode on; rebuilding the numbers…`, await recompute(db));
  } else if (cmd === "on" || cmd === "off") {
    await setSetting(db, DEMO_MODE, cmd);
    console.log(`Demo mode ${cmd}; rebuilding the numbers…`, await recompute(db));
  } else if (cmd === "delete") {
    let deleted = 0;
    for (let n = await deleteDemoBatch(db); n > 0; n = await deleteDemoBatch(db)) deleted += n;
    await setSetting(db, DEMO_MODE, "off");
    console.log(`Deleted ${deleted.toLocaleString()} made-up people. Demo mode off; rebuilding the numbers…`, await recompute(db));
  } else {
    console.log({ madeUpPeople: await countDemo(db), demoMode: (await getSetting(db, DEMO_MODE)) ?? "off" });
  }
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err);
    process.exit(1);
  },
);
