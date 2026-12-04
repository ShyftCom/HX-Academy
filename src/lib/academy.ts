import { db } from "@/lib/db";
import { defaultAcademyId, resolveAcademyId, runWithAcademy, withoutAcademyScope } from "@/lib/academy-scope";

export { ACADEMY_COOKIE, runWithAcademy, withoutAcademyScope } from "@/lib/academy-scope";

export type AcademySummary = { id: string; slug: string; name: string };

const reader = db as unknown as Parameters<typeof resolveAcademyId>[0];

/**
 * The academy this request works in: runWithAcademy, else the staff member's
 * cookie, else the default academy. Outside any request (scripts) it is the
 * default academy too — never null while one academy exists.
 */
export async function getActiveAcademyId(): Promise<string | null> {
  return (await resolveAcademyId(reader)) ?? (await defaultAcademyId(reader));
}

/**
 * The academies a login may work in. Super Admin reaches every active academy;
 * everyone else, the ones they hold a membership in. Player logins have none.
 */
export async function listAccessibleAcademies(userId: string): Promise<AcademySummary[]> {
  const user = await db.user.findUnique({ where: { id: userId }, select: { isActive: true, role: { select: { name: true } } } });
  if (!user?.isActive) return [];
  const select = { id: true, slug: true, name: true } as const;
  if (user.role?.name === "Super Admin") {
    return db.academy.findMany({ where: { isActive: true }, orderBy: { sortOrder: "asc" }, select });
  }
  return db.academy.findMany({ where: { isActive: true, members: { some: { userId } } }, orderBy: { sortOrder: "asc" }, select });
}

/**
 * When the academy choice expires: the next midnight in Algeria (UTC+1, no
 * daylight saving), so a staff member working in both academies is asked
 * again at the start of each day, as the spec asks.
 */
export function academyChoiceExpiry(now = new Date()): Date {
  const ALGIERS_OFFSET_MS = 60 * 60 * 1000;
  const local = new Date(now.getTime() + ALGIERS_OFFSET_MS);
  const nextLocalMidnight = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + 1);
  return new Date(nextLocalMidnight - ALGIERS_OFFSET_MS);
}

/**
 * Gives `userId` `roleId` in the active academy, or removes their membership
 * there when `roleId` is null. Every screen that sets a staff member's role
 * calls this alongside writing User.roleId, which still decides Super Admin
 * and the Player portal.
 */
export async function setMembershipInActiveAcademy(userId: string, roleId: string | null) {
  const academyId = await getActiveAcademyId();
  if (!academyId) return;
  const role = roleId ? await db.role.findUnique({ where: { id: roleId }, select: { name: true } }) : null;
  if (!roleId || role?.name === "Player") {
    await db.userAcademy.deleteMany({ where: { userId, academyId } });
    return;
  }
  await db.userAcademy.upsert({
    where: { userId_academyId: { userId, academyId } },
    update: { roleId },
    create: { userId, academyId, roleId },
  });
}

/**
 * Who gets "new payment / order / registration" notifications: active Super
 * Admins, and active Admins of the academy the work belongs to (the active
 * one). A Futsal payment does not notify an admin who only works in Football.
 */
export async function academyAdminIds(): Promise<string[]> {
  const academyId = await getActiveAcademyId();
  const users = await db.user.findMany({
    where: {
      isActive: true,
      OR: [
        { role: { name: "Super Admin" } },
        ...(academyId ? [{ academyMemberships: { some: { academyId, role: { name: { in: ["Admin", "Super Admin"] } } } } }] : []),
      ],
    },
    select: { id: true },
  });
  return users.map((u) => u.id);
}

/**
 * True when the user also works in an academy other than the active one.
 * Their account-wide role (User.roleId) must then not be rewritten from here:
 * it would change how their other academy treats the account.
 */
export async function belongsToOtherAcademies(userId: string): Promise<boolean> {
  const academyId = await getActiveAcademyId();
  return (await db.userAcademy.count({ where: { userId, academyId: { not: academyId ?? undefined } } })) > 0;
}

/**
 * A `user` select fragment that brings the role held in the active academy,
 * plus `withAcademyRole` to turn it into `user.role` — so staff screens show
 * someone's role here, not their account-wide one. Super Admin shows as such.
 */
export async function academyRoleSelect() {
  const academyId = await getActiveAcademyId();
  return { academyMemberships: { where: { academyId: academyId ?? undefined }, select: { role: { select: { id: true, name: true } } } } } as const;
}

export function withAcademyRole<U extends { role?: { id: string; name: string } | null; academyMemberships?: { role: { id: string; name: string } }[] }>(user: U) {
  const { academyMemberships, ...rest } = user;
  const role = user.role?.name === "Super Admin" ? user.role : (academyMemberships?.[0]?.role ?? null);
  return { ...rest, role };
}

/**
 * Academies as the public site offers them: slug and name, in order. An
 * academy appears once it has at least one publicly listed venue — the apply
 * and squad forms require one, so a new academy (Futsal on launch day) stays
 * internal until its first venue is published. The default academy is always
 * offered.
 */
export async function listPublicAcademies(): Promise<{ slug: string; name: string }[]> {
  const academies = await db.academy.findMany({
    where: { isActive: true },
    orderBy: { sortOrder: "asc" },
    select: { id: true, slug: true, name: true, isDefault: true },
  });
  // Venues of every academy at once; this is a public listing, not academy data.
  const withVenues = new Set(
    (await withoutAcademyScope(() => db.station.findMany({ where: { status: "active", isPubliclyListed: true }, select: { academyId: true }, distinct: ["academyId"] })))
      .map((s) => s.academyId),
  );
  return academies.filter((a) => a.isDefault || withVenues.has(a.id)).map(({ slug, name }) => ({ slug, name }));
}

/**
 * Runs a public request's work in the academy the visitor chose ("Football ou
 * Futsal ?"), given by slug. A missing, unknown or inactive slug falls back to
 * the default academy, so a page cached before the choice existed still works.
 */
export async function runInPublicAcademy<T>(slug: unknown, fn: () => Promise<T>): Promise<T> {
  const academy = typeof slug === "string" && slug
    ? await db.academy.findFirst({ where: { slug, isActive: true }, select: { id: true } })
    : null;
  const id = academy?.id ?? (await getActiveAcademyId());
  return id ? runWithAcademy(id, fn) : fn();
}

/** A station id the visitor sent, if it belongs to the academy being worked in; else null. */
export async function stationInAcademy(stationId: unknown): Promise<string | null> {
  if (typeof stationId !== "string" || !stationId) return null;
  return (await db.station.findUnique({ where: { id: stationId }, select: { id: true } }))?.id ?? null;
}

/**
 * Copies an academy's configuration — never its data — into a new academy:
 * pipeline stages, charge categories (the academy-wide ones; venue-specific
 * ones belong to venues the new academy does not have), subscription plans and
 * FIFA test names. The new academy starts working the same way and adjusts
 * from there. Returns how many of each were copied.
 */
export async function copyAcademySetup(fromId: string, toId: string) {
  const [statuses, categories, plans, tests] = await runWithAcademy(fromId, () =>
    Promise.all([
      db.leadStatus.findMany({ orderBy: { order: "asc" } }),
      db.chargeCategory.findMany({ where: { stationId: null } }),
      db.subscriptionPlan.findMany(),
      db.fifaTest.findMany(),
    ]),
  );
  await runWithAcademy(toId, async () => {
    if (statuses.length) await db.leadStatus.createMany({ data: statuses.map(({ name, color, order, isDefault, isTerminal }) => ({ name, color, order, isDefault, isTerminal })) });
    if (categories.length) await db.chargeCategory.createMany({ data: categories.map(({ name, color, isGlobal }) => ({ name, color, isGlobal })) });
    if (plans.length) {
      await db.subscriptionPlan.createMany({
        data: plans.map(({ name, nameFr, nameAr, description, descriptionFr, descriptionAr, duration, durationType, price, color, isActive }) => ({
          name, nameFr, nameAr, description, descriptionFr, descriptionAr, duration, durationType, price, color, isActive,
        })),
      });
    }
    if (tests.length) await db.fifaTest.createMany({ data: tests.map(({ position, attribute, slot, name, protocol }) => ({ position, attribute, slot, name, protocol })) });
  });
  return { stages: statuses.length, chargeCategories: categories.length, plans: plans.length, fifaTests: tests.length };
}
