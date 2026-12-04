import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermissionResponse, PERMISSIONS } from "@/lib/permissions";
import { clearAcademyCache } from "@/lib/academy-scope";

/** Renames an academy. Its identifier (slug) stays: it is stored in staff's academy cookie. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requirePermissionResponse(PERMISSIONS.ACADEMIES_MANAGE);
  if (denied) return denied;
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (name.length < 2 || name.length > 80) return NextResponse.json({ error: "Name is required", code: "invalid_name" }, { status: 400 });
  if (!(await db.academy.findUnique({ where: { id }, select: { id: true } }))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const academy = await db.academy.update({ where: { id }, data: { name } });
  clearAcademyCache();
  return NextResponse.json(academy);
}
