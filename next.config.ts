import type { NextConfig } from "next";

const config: NextConfig = {
  // PGlite ships WASM + data files that must not be bundled.
  serverExternalPackages: ["@electric-sql/pglite"],
  // Migrations are read from disk at startup; make sure they ship with every serverless function.
  outputFileTracingIncludes: { "/**": ["./drizzle/**"] },
};

export default config;
