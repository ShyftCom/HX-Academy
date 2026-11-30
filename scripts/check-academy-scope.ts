#!/usr/bin/env tsx
/**
 * Build-time check that the academy scoping is complete. Runs in the build
 * after `prisma db push` and stops the deploy if any of these drift:
 *
 *  1. Every model in ACADEMY_SCOPED_MODELS has an `academyId` column, and its
 *     table is in ACADEMY_TABLES (so a deploy can backfill it).
 *  2. Every relation from one scoped model to another — a foreign key whose
 *     value could name the other academy's record — is listed in
 *     ACADEMY_REFERENCES, where the scoped client checks it on every write.
 *
 * A new academy-owned model, or a new link between two of them, cannot reach
 * production unguarded: this fails first and says what to add.
 *
 *   npm run check:academy-scope
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { ACADEMY_REFERENCES, ACADEMY_SCOPED_MODELS } from "../src/lib/academy-scope";
import { ACADEMY_TABLES } from "./academy-tables";

const schema = readFileSync(path.join(__dirname, "..", "prisma", "schema.prisma"), "utf-8");

type Rel = { relation: string; target: string; fields: string[] };
const models = new Map<string, { table: string; fields: Set<string>; relations: Rel[] }>();
for (const [, name, body] of schema.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)) {
  const table = /@@map\("([^"]+)"\)/.exec(body)?.[1] ?? name;
  const fields = new Set<string>();
  const relations: Rel[] = [];
  for (const line of body.split("\n")) {
    const m = /^\s*(\w+)\s+(\w+)/.exec(line);
    if (!m || line.trim().startsWith("//") || line.trim().startsWith("@@")) continue;
    fields.add(m[1]);
    const rel = /@relation\(([^)]*)\)/.exec(line);
    const from = rel && /fields:\s*\[([^\]]+)\]/.exec(rel[1]);
    if (from) relations.push({ relation: m[1], target: m[2], fields: from[1].split(",").map((f) => f.trim()) });
  }
  models.set(name, { table, fields, relations });
}

const problems: string[] = [];
for (const name of ACADEMY_SCOPED_MODELS) {
  const model = models.get(name);
  if (!model) { problems.push(`${name}: not in schema.prisma`); continue; }
  if (!model.fields.has("academyId")) problems.push(`${name}: no academyId field`);
  if (!ACADEMY_TABLES.includes(model.table)) problems.push(`${name}: table "${model.table}" missing from ACADEMY_TABLES`);
  for (const rel of model.relations) {
    if (rel.target === "Academy" || !ACADEMY_SCOPED_MODELS.has(rel.target as never)) continue;
    const listed = (ACADEMY_REFERENCES[name as keyof typeof ACADEMY_REFERENCES] ?? []).some(
      (r) => r.field === rel.fields[0] && r.relation === rel.relation && r.target === rel.target,
    );
    if (!listed) problems.push(`${name}.${rel.fields[0]} → ${rel.target}: add { field: "${rel.fields[0]}", relation: "${rel.relation}", target: "${rel.target}" } to ACADEMY_REFERENCES.${name}`);
  }
}

if (problems.length) {
  console.error("❌ Academy scoping is incomplete:");
  for (const p of problems) console.error(`   - ${p}`);
  process.exit(1);
}
console.log(`✅ Academy scoping complete: ${ACADEMY_SCOPED_MODELS.size} models, every cross-model reference guarded`);
