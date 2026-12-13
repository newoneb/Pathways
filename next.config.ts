import type { NextConfig } from "next";

const onNetlify = process.env.NETLIFY === "true";

const nextConfig: NextConfig = {
  // Database drivers stay outside the server bundle (PGlite ships WASM; pg has optional native bits).
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  poweredByHeader: false,
  // Baked in at build time so the server knows it is a Netlify deploy (lib/env.ts onNetlify), and which
  // deploy it is: the hourly recompute rebuilds once after each deploy even if no data changed (D-075).
  env: { EXITS_ON_NETLIFY: onNetlify ? "1" : "", EXITS_BUILD: process.env.COMMIT_REF ?? process.env.DEPLOY_ID ?? "" },
  // Production uses Postgres; keep the 27 MB local database engine out of the deployed functions.
  outputFileTracingExcludes: onNetlify ? { "*": ["node_modules/@electric-sql/pglite/**", ".next/node_modules/@electric-sql/**"] } : undefined,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), interest-cohort=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
