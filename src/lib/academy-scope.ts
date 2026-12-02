import { AsyncLocalStorage } from "node:async_hooks";
import { Prisma, type PrismaClient } from "@prisma/client";

/**
 * Academy scoping for the shared database.
 *
 * Football Skills Academy and Futsal Skills Academy live in one database. Every
 * model listed in ACADEMY_SCOPED_MODELS carries an `academyId`, and the query
 * extension below adds it to every read and stamps it on every write — so a
 * route handler written as `db.lead.findMany()` only ever sees the active
 * academy's leads, with no filter of its own to forget.
 *
 * Fail closed: a query on a scoped model with no academy in context throws
 * AcademyContextError rather than running unfiltered. Code that runs outside a
 * staff member's request (public forms, webhooks, cron, scripts) must say
 * which academy it is working for with runWithAcademy().
 *
 * Where the academy comes from, first match wins:
 *   1. runWithAcademy(id, fn) — explicit, for anything without a session
 *   2. the ACADEMY_COOKIE of the current request — the staff member's choice
 *   3. a parent's login: the academy of the child selected in the portal
 *   4. the default academy, when inside a request with no cookie yet
 *
 * The cookie is a preference, not a grant: permissions are resolved per
 * academy (getUserPermissions), so picking an academy you are not a member of
 * yields no permissions there, and every gated route refuses.
 */

/**
 * Models whose rows belong to one academy. Filled module by module (Futsal
 * plan, phase 2); keep in step with ACADEMY_TABLES in
 * scripts/academy-tables.ts, which gives each one its column on deploy, and
 * with ACADEMY_REFERENCES below (`npm run check:academy-scope` verifies both).
 */
export const ACADEMY_SCOPED_MODELS = new Set<Prisma.ModelName>([
  // Wave A — CRM
  "LeadStatus",
  "Lead",
  "LeadActivity",
  "LeadNote",
  "Meeting",
  // Wave B — academy, revenue, venues, summer camp
  "Station",
  "StationStaff",
  "Player",
  "SubscriptionPlan",
  "Subscription",
  "Payment",
  "PaymentProofFile",
  "LocationSchedule",
  "ScheduleSlot",
  "SummerCampSession",
  "SummerCampPlayer",
  "SummerCampDocument",
  "SummerCampPlan",
  // Wave C — finance and HR
  "ChargeCategory",
  "Charge",
  "StaffProfile",
  "Attendance",
  "LeaveRequest",
  "Payroll",
  // Wave D — orders, affiliates, tickets, logs, application data
  "Order",
  "OrderItem",
  "WebsiteOrder",
  "WebsiteOrderItem",
  "Affiliate",
  "AffiliateReferral",
  "AffiliateEarning",
  "AffiliateWithdrawal",
  "Ticket",
  "TicketComment",
  "ActivityLog",
  "ApplicationFile",
  "SurveyAnswer",
  // FIFA cards (request 08)
  "FifaEvaluation",
  "FifaTest",
]);

type ScopedModel = Prisma.ModelName;
export type AcademyReference = { field: string; relation: string; target: ScopedModel };

/**
 * Every foreign key from one academy-owned model to another. The extension
 * stamps a new row with the active academy, but a foreign key is just an id:
 * without this, a Futsal subscription could name a Football player. On every
 * write the referenced ids are checked to belong to the active academy, and
 * the write is refused otherwise. The build fails if a link between two
 * scoped models is missing here (scripts/check-academy-scope.ts).
 */
export const ACADEMY_REFERENCES: Partial<Record<ScopedModel, AcademyReference[]>> = {
  Lead: [
    { field: "statusId", relation: "status", target: "LeadStatus" },
    { field: "stationId", relation: "station", target: "Station" },
    { field: "selectedPlanId", relation: "selectedPlan", target: "SubscriptionPlan" },
  ],
  LeadActivity: [
    { field: "leadId", relation: "lead", target: "Lead" },
  ],
  LeadNote: [
    { field: "leadId", relation: "lead", target: "Lead" },
  ],
  Meeting: [
    { field: "leadId", relation: "lead", target: "Lead" },
    { field: "stationId", relation: "station", target: "Station" },
  ],
  StationStaff: [
    { field: "stationId", relation: "station", target: "Station" },
  ],
  Player: [
    { field: "stationId", relation: "station", target: "Station" },
  ],
  Subscription: [
    { field: "playerId", relation: "player", target: "Player" },
    { field: "planId", relation: "plan", target: "SubscriptionPlan" },
  ],
  Payment: [
    { field: "playerId", relation: "player", target: "Player" },
    { field: "subscriptionId", relation: "subscription", target: "Subscription" },
    { field: "planId", relation: "plan", target: "SubscriptionPlan" },
    { field: "stationId", relation: "station", target: "Station" },
  ],
  LocationSchedule: [
    { field: "stationId", relation: "station", target: "Station" },
  ],
  ScheduleSlot: [
    { field: "stationId", relation: "station", target: "Station" },
  ],
  SummerCampSession: [
    { field: "stationId", relation: "station", target: "Station" },
  ],
  SummerCampPlayer: [
    { field: "leadId", relation: "lead", target: "Lead" },
    { field: "sessionId", relation: "session", target: "SummerCampSession" },
    { field: "stationId", relation: "station", target: "Station" },
  ],
  SummerCampDocument: [
    { field: "playerId", relation: "player", target: "SummerCampPlayer" },
  ],
  SummerCampPlan: [
    { field: "stationId", relation: "station", target: "Station" },
  ],
  // Wave C — finance and HR
  ChargeCategory: [
    { field: "stationId", relation: "station", target: "Station" },
  ],
  Charge: [
    { field: "stationId", relation: "station", target: "Station" },
    { field: "categoryId", relation: "category", target: "ChargeCategory" },
    { field: "staffId", relation: "staff", target: "StaffProfile" },
  ],
  StaffProfile: [
    { field: "stationId", relation: "station", target: "Station" },
  ],
  Attendance: [
    { field: "staffId", relation: "staff", target: "StaffProfile" },
  ],
  LeaveRequest: [
    { field: "staffId", relation: "staff", target: "StaffProfile" },
  ],
  Payroll: [
    { field: "staffId", relation: "staff", target: "StaffProfile" },
    { field: "stationId", relation: "station", target: "Station" },
  ],
  // Wave D — orders, affiliates, tickets, logs, application data
  Order: [
    { field: "playerId", relation: "player", target: "Player" },
    { field: "stationId", relation: "station", target: "Station" },
  ],
  OrderItem: [
    { field: "orderId", relation: "order", target: "Order" },
  ],
  WebsiteOrder: [
    { field: "stationId", relation: "station", target: "Station" },
    { field: "leadId", relation: "lead", target: "Lead" },
  ],
  WebsiteOrderItem: [
    { field: "orderId", relation: "order", target: "WebsiteOrder" },
  ],
  Affiliate: [
    { field: "stationId", relation: "station", target: "Station" },
  ],
  AffiliateReferral: [
    { field: "affiliateId", relation: "affiliate", target: "Affiliate" },
    { field: "playerId", relation: "player", target: "Player" },
    { field: "stationId", relation: "station", target: "Station" },
  ],
  AffiliateEarning: [
    { field: "affiliateId", relation: "affiliate", target: "Affiliate" },
    { field: "referralId", relation: "referral", target: "AffiliateReferral" },
  ],
  AffiliateWithdrawal: [
    { field: "affiliateId", relation: "affiliate", target: "Affiliate" },
  ],
  TicketComment: [
    { field: "ticketId", relation: "ticket", target: "Ticket" },
  ],
  ApplicationFile: [
    { field: "leadId", relation: "lead", target: "Lead" },
    { field: "playerId", relation: "player", target: "Player" },
  ],
  SurveyAnswer: [
    { field: "leadId", relation: "lead", target: "Lead" },
  ],
  // FIFA cards (request 08)
  FifaEvaluation: [
    { field: "playerId", relation: "player", target: "Player" },
  ],
};

export const ACADEMY_COOKIE = "hx_academy";

export class AcademyContextError extends Error {
  constructor(model: string) {
    super(`No active academy for a query on ${model}. Wrap the work in runWithAcademy().`);
    this.name = "AcademyContextError";
  }
}

type ScopeContext = { academyId: string } | { unscoped: true };

// One store per process, not per module copy. Next bundles route handlers
// separately, while the database client (and the extension closure that reads
// this store) is shared through globalThis — so a module-level store set by
// one bundle's runWithAcademy was invisible to a client created by another.
const STORE_KEY = Symbol.for("hx.academy-scope.store");
const globalStore = globalThis as unknown as { [STORE_KEY]?: AsyncLocalStorage<ScopeContext> };
const store = (globalStore[STORE_KEY] ??= new AsyncLocalStorage<ScopeContext>());

/**
 * Runs `fn` with `academyId` as the active academy for every query inside it.
 *
 * Awaits inside the context on purpose: Prisma queries are lazy and only run
 * when awaited, so `runWithAcademy(id, () => db.x.findMany())` returning the
 * bare query would execute it after the context had already ended.
 */
export function runWithAcademy<T>(academyId: string, fn: () => T | Promise<T>): Promise<T> {
  return store.run({ academyId }, async () => await fn());
}

/**
 * Runs `fn` across every academy: scoped models are neither filtered nor
 * stamped inside it. For the few things that genuinely span academies — a
 * person's busy slots (one agent cannot be in two meetings, whichever academy
 * booked them), system jobs that walk every record. Creating a scoped record
 * in here fails (no academy to stamp), by design.
 */
export function withoutAcademyScope<T>(fn: () => T | Promise<T>): Promise<T> {
  return store.run({ unscoped: true }, async () => await fn());
}

// Academies change a handful of times in the life of the platform; a short
// cache spares a lookup on every scoped query.
const CACHE_MS = 60_000;
let cache: { at: number; bySlug: Map<string, string>; defaultId: string | null } | null = null;

/** Just what the resolver reads, so both the plain and the extended client fit. */
type AcademyReader = { academy: Pick<PrismaClient["academy"], "findMany"> };

async function academyIndex(base: AcademyReader) {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache;
  const rows = await base.academy.findMany({ where: { isActive: true }, orderBy: { sortOrder: "asc" }, select: { id: true, slug: true, isDefault: true } });
  cache = {
    at: Date.now(),
    bySlug: new Map(rows.map((r) => [r.slug, r.id])),
    defaultId: rows.find((r) => r.isDefault)?.id ?? rows[0]?.id ?? null,
  };
  return cache;
}

/** Forget cached academies — after creating, renaming or deactivating one. */
export function clearAcademyCache() {
  cache = null;
}

/**
 * The academy id for this point in the code, or null when there is none:
 * outside any request and outside runWithAcademy.
 */
export async function resolveAcademyId(base: AcademyReader): Promise<string | null> {
  const explicit = store.getStore();
  if (explicit && "academyId" in explicit) return explicit.academyId;

  let slug: string | undefined;
  try {
    const { cookies } = await import("next/headers");
    slug = (await cookies()).get(ACADEMY_COOKIE)?.value;
  } catch (error) {
    // Next signals "this render is dynamic" by throwing; that must reach Next.
    const { unstable_rethrow } = await import("next/navigation");
    unstable_rethrow(error);
    return null; // not inside a request (scripts, build steps)
  }
  const index = await academyIndex(base);
  const chosen = slug && index.bySlug.get(slug);
  if (chosen) return chosen;
  return (await activeChildAcademyId()) ?? index.defaultId;
}

// A player belongs to one academy for good, so its academy is cached.
const childAcademy = new Map<string, string>();

/**
 * For a parent's login, the academy of the child selected in the portal: a
 * family with one child in each academy sees each child's subscriptions,
 * payments and orders in that child's academy. Null for staff (no player in
 * the session) and outside a request.
 */
async function activeChildAcademyId(): Promise<string | null> {
  let session: { user?: { id?: string; isPlayer?: boolean; playerId?: string | null } } | null;
  try {
    const { auth } = await import("@/lib/auth");
    session = (await auth()) as typeof session;
  } catch (error) {
    const { unstable_rethrow } = await import("next/navigation");
    unstable_rethrow(error);
    return null;
  }
  const userId = session?.user?.id;
  if (!userId || !session?.user?.isPlayer) return null;

  const preferred = session.user.playerId ?? null;
  if (preferred && childAcademy.has(preferred)) return childAcademy.get(preferred)!;
  // Read across academies, on the app's own client: the lookup must not be
  // filtered by the academy it is trying to find.
  const { db } = await import("@/lib/db");
  const child = await withoutAcademyScope(async () =>
    (preferred ? await db.player.findFirst({ where: { id: preferred, userId }, select: { id: true, academyId: true } }) : null) ??
    (await db.player.findFirst({ where: { userId }, orderBy: { createdAt: "asc" }, select: { id: true, academyId: true } })),
  );
  if (!child) return null;
  childAcademy.set(child.id, child.academyId);
  return child.academyId;
}

/** The default academy's id, from the same cache. */
export async function defaultAcademyId(base: AcademyReader): Promise<string | null> {
  return (await academyIndex(base)).defaultId;
}

type AnyArgs = Record<string, unknown> & { where?: Record<string, unknown>; data?: unknown; create?: Record<string, unknown>; update?: unknown };

// Relation field → target model, from Prisma's runtime datamodel. Built once.
type RelationMap = Map<string, Map<string, string>>;
let relationMap: RelationMap | null = null;
function relations(): RelationMap {
  if (relationMap) return relationMap;
  const dm = (Prisma as unknown as { dmmf: { datamodel: { models: { name: string; fields: { name: string; kind: string; type: string }[] }[] } } }).dmmf;
  relationMap = new Map(
    dm.datamodel.models.map((m) => [m.name, new Map(m.fields.filter((f) => f.kind === "object").map((f) => [f.name, f.type]))]),
  );
  return relationMap;
}

/** True if `data` (a write on `model`) creates a scoped record somewhere inside it. */
function hasNestedScopedCreate(model: string, data: unknown): boolean {
  let found = false;
  walkNestedCreates(model, data, (target) => { if (ACADEMY_SCOPED_MODELS.has(target as ScopedModel)) found = true; });
  return found;
}

/**
 * Visits every record `data` creates through a relation — `create`,
 * `createMany.data`, `connectOrCreate[].create`, `upsert.create` — at any
 * depth, calling `visit(targetModel, row)` so the caller can stamp it.
 * Without this, `order.create({ data: { items: { create: [...] } } })` left
 * the items unstamped and the column's failing default rejected the order.
 */
function walkNestedCreates(model: string, data: unknown, visit: (target: string, row: Record<string, unknown>) => void) {
  if (!data || typeof data !== "object") return;
  const rows = Array.isArray(data) ? data : [data];
  const fields = relations().get(model);
  if (!fields) return;
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    for (const [key, value] of Object.entries(row as Record<string, unknown>)) {
      const target = fields.get(key);
      if (!target || !value || typeof value !== "object") continue;
      const v = value as Record<string, unknown>;
      const created: unknown[] = [];
      const push = (x: unknown) => { if (Array.isArray(x)) created.push(...x); else if (x) created.push(x); };
      push(v.create);
      push((v.createMany as { data?: unknown } | undefined)?.data);
      for (const c of Array.isArray(v.connectOrCreate) ? v.connectOrCreate : v.connectOrCreate ? [v.connectOrCreate] : []) push((c as { create?: unknown }).create);
      for (const u of Array.isArray(v.upsert) ? v.upsert : v.upsert ? [v.upsert] : []) push((u as { create?: unknown }).create);
      for (const c of created) {
        if (!c || typeof c !== "object") continue;
        visit(target, c as Record<string, unknown>);
        walkNestedCreates(target, c, visit);
      }
    }
  }
}

/** Stamps `academyId` on every scoped record created inside `data`. Mutates the rows. */
function stampNested(model: string, data: unknown, academyId: string) {
  walkNestedCreates(model, data, (target, row) => {
    if (ACADEMY_SCOPED_MODELS.has(target as ScopedModel)) {
      delete row.academy;
      row.academyId = academyId;
    }
  });
}

function stamp(data: unknown, academyId: string): unknown {
  if (Array.isArray(data)) return data.map((d) => stamp(d, academyId));
  if (data && typeof data === "object") return { ...(data as object), academyId };
  return data;
}

export class AcademyReferenceError extends Error {
  constructor(model: string, field: string) {
    super(`${model}.${field} names a record outside the active academy.`);
    this.name = "AcademyReferenceError";
  }
}

/** The ids a write's `data` points at through `ref`: the scalar, or `{ relation: { connect: { id } } }`. */
function referencedIds(data: unknown, ref: AcademyReference): string[] {
  const rows = Array.isArray(data) ? data : [data];
  const ids: string[] = [];
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const r = row as Record<string, unknown>;
    const scalar = r[ref.field];
    if (typeof scalar === "string") ids.push(scalar);
    else if (scalar && typeof scalar === "object" && typeof (scalar as { set?: unknown }).set === "string") ids.push((scalar as { set: string }).set);
    const connect = (r[ref.relation] as { connect?: { id?: unknown } } | undefined)?.connect;
    if (connect && typeof connect.id === "string") ids.push(connect.id);
  }
  return [...new Set(ids)];
}

type Counter = { count(args: { where: { id: { in: string[] }; academyId: { not: string } } }): Promise<number> };

/**
 * Refuses a write whose foreign keys name another academy's records.
 *
 * It asks "does any of these ids belong to a different academy?" rather than
 * "are they all in this one?": the check runs on the base client, outside any
 * interactive transaction, so a row created earlier in the same transaction
 * (a new station's location schedule) is not visible to it yet. Such a row
 * was stamped with this academy; an id that exists nowhere is rejected by the
 * database's own foreign key.
 */
async function assertReferencesInAcademy(base: unknown, model: ScopedModel, data: unknown, academyId: string) {
  for (const ref of ACADEMY_REFERENCES[model] ?? []) {
    const ids = referencedIds(data, ref);
    if (!ids.length) continue;
    const delegate = (base as Record<string, Counter>)[ref.target.charAt(0).toLowerCase() + ref.target.slice(1)];
    if ((await delegate.count({ where: { id: { in: ids }, academyId: { not: academyId } } })) > 0) {
      throw new AcademyReferenceError(model, ref.field);
    }
  }
}

function withoutAcademy(data: unknown): unknown {
  if (!data || typeof data !== "object" || Array.isArray(data)) return data;
  const rest = { ...(data as Record<string, unknown>) };
  delete rest.academyId;
  delete rest.academy;
  return rest;
}

/**
 * The query extension. Applies to top-level operations; a nested create of a
 * scoped model inside another model's write is not stamped, so scoped models
 * must be written directly (the phase-2 audit checks for nested writes).
 */
export function academyScopeExtension(base: PrismaClient) {
  return Prisma.defineExtension({
    name: "academy-scope",
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          if (store.getStore() && "unscoped" in store.getStore()!) return query(args);
          const isWrite = operation.startsWith("create") || operation.startsWith("update") || operation === "upsert";
          if (!ACADEMY_SCOPED_MODELS.has(model as Prisma.ModelName)) {
            // A shared model's write can still create scoped records inside it
            // (a user created together with a player). Those get the academy.
            const u = args as AnyArgs;
            if (!isWrite || !(hasNestedScopedCreate(model, u.data) || hasNestedScopedCreate(model, u.create) || hasNestedScopedCreate(model, u.update))) {
              return query(args);
            }
            const academyId = await resolveAcademyId(base);
            if (!academyId) throw new AcademyContextError(model);
            for (const part of [u.data, u.create, u.update]) stampNested(model, part, academyId);
            return query(args);
          }
          const academyId = await resolveAcademyId(base);
          if (!academyId) throw new AcademyContextError(model);
          const a = { ...(args as AnyArgs) };
          if (isWrite) for (const part of [a.data, a.create, a.update]) stampNested(model, part, academyId);
          // Foreign keys must stay inside the academy too (see ACADEMY_REFERENCES).
          if (operation === "upsert") {
            await assertReferencesInAcademy(base, model as ScopedModel, a.create, academyId);
            await assertReferencesInAcademy(base, model as ScopedModel, a.update, academyId);
          } else if (operation.startsWith("create") || operation.startsWith("update")) {
            await assertReferencesInAcademy(base, model as ScopedModel, a.data, academyId);
          }
          switch (operation) {
            case "create":
              a.data = stamp(a.data, academyId);
              break;
            case "createMany":
            case "createManyAndReturn":
              a.data = stamp(a.data, academyId);
              break;
            case "upsert":
              a.where = { ...a.where, academyId };
              a.create = stamp(a.create, academyId) as Record<string, unknown>;
              a.update = withoutAcademy(a.update);
              break;
            case "update":
            case "updateMany":
            case "updateManyAndReturn":
              // A record never moves between academies through an update.
              a.where = { ...a.where, academyId };
              a.data = withoutAcademy(a.data);
              break;
            default:
              // find*, count, aggregate, groupBy, update*, delete*. Prisma
              // accepts extra non-unique fields in a findUnique/update/delete
              // `where`, so a record of the other academy is simply not found.
              a.where = { ...a.where, academyId };
          }
          return query(a as typeof args);
        },
      },
    },
  });
}
