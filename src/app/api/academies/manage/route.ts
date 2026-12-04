import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermissionResponse, PERMISSIONS } from "@/lib/permissions";
import { copyAcademySetup } from "@/lib/academy";
import { clearAcademyCache, withoutAcademyScope } from "@/lib/academy-scope";

const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,28}[a-z0-9])?$/;

/** Every academy, with a few counts so the page shows what each holds. */
export async function GET() {
  const denied = await requirePermissionResponse(PERMISSIONS.ACADEMIES_MANAGE);
  if (denied) return denied;
  const academies = await db.academy.findMany({
    orderBy: { sortOrder: "asc" },
    select: { id: true, slug: true, name: true, isDefault: true, isActive: true, createdAt: true, _count: { select: { members: true } } },
  });
  // Counts across academies on purpose: this page is about every academy.
  const counts = await withoutAcademyScope(() =>
    Promise.all(academies.map(async (a) => ({
      players: await db.player.count({ where: { academyId: a.id } }),
      leads: await db.lead.count({ where: { academyId: a.id } }),
    }))),
  );
  return NextResponse.json(academies.map((a, i) => ({ ...a, members: a._count.members, ...counts[i] })));
}

/**
 * Creates an academy — this is how Futsal Skills Academy is launched. Its data
 * starts empty; its configuration is copied from `copyFrom` (normally
 * Football) unless that is left out. Staff get access through HR / Users while
 * working in the new academy; Super Admins reach it at once.
 */
export async function POST(req: Request) {
  const denied = await requirePermissionResponse(PERMISSIONS.ACADEMIES_MANAGE);
  if (denied) return denied;
  const body = await req.json().catch(() => ({}));
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const slug = typeof body.slug === "string" ? body.slug.trim().toLowerCase() : "";
  if (name.length < 2 || name.length > 80) return NextResponse.json({ error: "Name is required", code: "invalid_name" }, { status: 400 });
  if (!SLUG.test(slug)) return NextResponse.json({ error: "Invalid identifier", code: "invalid_slug" }, { status: 400 });
  if (await db.academy.findUnique({ where: { slug } })) return NextResponse.json({ error: "Identifier already used", code: "slug_taken" }, { status: 400 });

  const source = typeof body.copyFrom === "string" && body.copyFrom
    ? await db.academy.findUnique({ where: { slug: body.copyFrom }, select: { id: true } })
    : null;
  if (body.copyFrom && !source) return NextResponse.json({ error: "Unknown academy to copy from", code: "invalid_source" }, { status: 400 });

  const last = await db.academy.findFirst({ orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
  const academy = await db.academy.create({ data: { name, slug, sortOrder: (last?.sortOrder ?? 0) + 1 } });
  try {
    const copied = source ? await copyAcademySetup(source.id, academy.id) : null;
    clearAcademyCache();
    return NextResponse.json({ academy, copied }, { status: 201 });
  } catch (error) {
    // Undo a half-made academy rather than leave it without its setup.
    await withoutAcademyScope(async () => {
      await db.fifaTest.deleteMany({ where: { academyId: academy.id } });
      await db.subscriptionPlan.deleteMany({ where: { academyId: academy.id } });
      await db.chargeCategory.deleteMany({ where: { academyId: academy.id } });
      await db.leadStatus.deleteMany({ where: { academyId: academy.id } });
    });
    await db.academy.delete({ where: { id: academy.id } });
    clearAcademyCache();
    console.error(error);
    return NextResponse.json({ error: "Could not create the academy" }, { status: 500 });
  }
}
