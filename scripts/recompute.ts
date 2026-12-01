// Recomputes every derived table from raw submissions (the job behind all public pages).
//   npm run recompute
// On Netlify the same job runs hourly from netlify/functions/recompute.mts.
import { getDb } from "../lib/db";
import { recompute } from "../lib/recompute";

getDb()
  .then((db) => recompute(db))
  .then(
    (stats) => {
      console.log("recompute:", stats);
      process.exit(0);
    },
    (err) => {
      console.error(err);
      process.exit(1);
    },
  );
