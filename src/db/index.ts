import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import path from "node:path";
import * as schema from "./schema";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

const MIGRATIONS = path.join(process.cwd(), "drizzle");

async function connect(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const { Pool } = await import("@neondatabase/serverless");
    const { drizzle } = await import("drizzle-orm/neon-serverless");
    const { migrate } = await import("drizzle-orm/neon-serverless/migrator");
    const db = drizzle({ client: new Pool({ connectionString: url }), schema });
    await migrate(db, { migrationsFolder: MIGRATIONS });
    return db as unknown as Db;
  }
  // Zero-setup local database: embedded Postgres persisted under .data/
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  const dataDir = process.env.PGLITE_DIR ?? path.join(process.cwd(), ".data", "pglite");
  if (dataDir !== "memory") (await import("node:fs")).mkdirSync(path.dirname(dataDir), { recursive: true });
  const db = drizzle({ client: new PGlite(dataDir === "memory" ? undefined : dataDir), schema });
  await migrate(db, { migrationsFolder: MIGRATIONS });
  return db as unknown as Db;
}

const g = globalThis as unknown as { __db?: Promise<Db> };

/** Process-wide database handle; migrations run once on first use. */
export function getDb(): Promise<Db> {
  g.__db ??= connect().catch((e) => {
    g.__db = undefined; // let the next request retry
    throw e;
  });
  return g.__db;
}

export { schema };
