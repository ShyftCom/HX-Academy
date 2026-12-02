#!/usr/bin/env tsx
/**
 * Give academy-owned tables their required `academyId` before `prisma db push`.
 *
 * Futsal plan, phase 2: every table that holds one academy's data gets an
 * `academyId` (see ACADEMY_SCOPED_MODELS in src/lib/academy-scope.ts). The
 * column is required, and `prisma db push` refuses to add a required column
 * to a populated table — the same trap apply-schedule-migration.ts documents.
 * So, per table, this script adds the column nullable, fills every existing
 * row with the default academy (Football — everything that exists today is
 * Football's), and tightens it to NOT NULL. `db push` then only adds the
 * foreign key and index, which it can do on its own.
 *
 * Idempotent and safe on every deploy: a table already migrated has nothing
 * NULL left and is skipped; a table or the academies table that does not exist
 * yet (a fresh database) is skipped, and `db push` creates it with the column.
 * Everything runs in one transaction.
 *
 *   npm run db:migrate:academy
 */
import { Client } from "pg";
import dotenv from "dotenv";
import { ACADEMY_TABLES } from "./academy-tables";

dotenv.config();


/** Mirrors isLocalPostgresUrl() in src/lib/db.ts; inlined so this runs before the schema is in sync. */
function isLocalPostgresUrl(url: string): boolean {
  return /^postgres(ql)?:\/\/[^/@]*@?(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(url);
}

const ident = (name: string) => `"${name.replace(/"/g, '""')}"`;

function buildSql(): string {
  const perTable = ACADEMY_TABLES.map((t) => `
  IF to_regclass(${`'public.${t}'`}) IS NOT NULL THEN
    ALTER TABLE ${ident(t)} ADD COLUMN IF NOT EXISTS "academyId" TEXT;
    UPDATE ${ident(t)} SET "academyId" = default_id WHERE "academyId" IS NULL;
    ALTER TABLE ${ident(t)} ALTER COLUMN "academyId" SET NOT NULL;
  END IF;`).join("\n");

  return `
DO $$
DECLARE default_id TEXT;
BEGIN
  -- No academies table yet: a fresh database. db push creates everything.
  IF to_regclass('public.academies') IS NULL THEN RETURN; END IF;

  SELECT id INTO default_id FROM academies WHERE "isDefault" ORDER BY "sortOrder" LIMIT 1;
  IF default_id IS NULL THEN
    -- The seed has not run yet on this database; create the academy it would
    -- create (same slug and name), so existing rows have somewhere to belong.
    INSERT INTO academies (id, slug, name, "isDefault", "isActive", "sortOrder", "createdAt", "updatedAt")
    VALUES ('academy_football', 'football', 'Football Skills Academy', true, true, 0, now(), now())
    ON CONFLICT (slug) DO UPDATE SET "isDefault" = true
    RETURNING id INTO default_id;
  END IF;
${perTable}

  -- Wave C: a staff profile is per academy, not per user. db push refuses to
  -- add a unique index to a populated table without --accept-data-loss, so
  -- it is created here (one profile per user so far: no duplicates possible)
  -- under the name Prisma expects, and the old per-user index is dropped.
  IF to_regclass('public.staff_profiles') IS NOT NULL THEN
    CREATE UNIQUE INDEX IF NOT EXISTS "staff_profiles_academyId_userId_key" ON "staff_profiles" ("academyId", "userId");
    DROP INDEX IF EXISTS "staff_profiles_userId_key";
  END IF;
  -- Wave D: likewise, one affiliate account per user per academy.
  IF to_regclass('public.affiliates') IS NOT NULL THEN
    CREATE UNIQUE INDEX IF NOT EXISTS "affiliates_academyId_userId_key" ON "affiliates" ("academyId", "userId");
    DROP INDEX IF EXISTS "affiliates_userId_key";
  END IF;
END $$;`;
}

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    console.error("❌ DATABASE_URL is not set — cannot apply the academy migration.");
    process.exit(1);
  }
  const client = new Client({
    connectionString,
    ...(isLocalPostgresUrl(connectionString) ? {} : { ssl: { rejectUnauthorized: false } }),
  });
  await client.connect();
  try {
    // A DO block runs atomically: a failure leaves no table half-migrated.
    await client.query(buildSql());
    console.log(`✅ Academy migration applied to ${ACADEMY_TABLES.length} table(s) (idempotent)`);
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error("❌ Academy migration failed:", error);
  process.exit(1);
});
