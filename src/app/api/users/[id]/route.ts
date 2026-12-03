import { NextRequest, NextResponse } from "next/server";
import { auth, hashPassword } from "@/lib/auth";
import { db } from "@/lib/db";
import { belongsToOtherAcademies, setMembershipInActiveAcademy } from "@/lib/academy";
import { canAssignRole, canManageHolderOf, requirePermissionResponse, PERMISSIONS } from "@/lib/permissions";

/** 403 unless the caller may act on this account's current role (see canManageHolderOf). */
async function guardTarget(callerId: string, targetId: string): Promise<NextResponse | null> {
  const target = await db.user.findUnique({ where: { id: targetId }, select: { roleId: true } });
  if (!target) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!(await canManageHolderOf(callerId, target.roleId))) {
    return NextResponse.json({ error: "You cannot manage this account", code: "forbidden" }, { status: 403 });
  }
  return null;
}

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  // Any back-office account by id.
  const denied = await requirePermissionResponse(PERMISSIONS.USERS_VIEW);
  if (denied) return denied;
  const { id } = await params;
  const user = await db.user.findUnique({
    where: { id },
    include: { role: true },
    omit: { password: true },
  } as any);
  if (!user) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(user);
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  // Sets roleId and, when present, a new password — so this was both a
  // self-promotion path to Super Admin and a way to reset any colleague's
  // password, on a bare session.
  const denied = await requirePermissionResponse(PERMISSIONS.USERS_EDIT);
  if (denied) return denied;

  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const blocked = await guardTarget(session.user.id, id);
  if (blocked) return blocked;
  try {
    const body = await req.json();
    if (body.roleId && !(await canAssignRole(session.user.id, body.roleId))) {
      return NextResponse.json({ error: "You cannot assign this role", code: "forbidden" }, { status: 403 });
    }
    const updateData: Record<string, unknown> = { name: body.name, roleId: body.roleId ?? null, isActive: body.isActive };
    // Someone who also works in another academy keeps their account-wide role;
    // the role set here becomes their role in this academy only.
    if (await belongsToOtherAcademies(id)) delete updateData.roleId;
    if (body.password) updateData.password = await hashPassword(body.password);

    const user = await db.user.update({
      where: { id },
      data: updateData,
      include: { role: true },
    });
    // The role set here is the role in the academy being worked in.
    await setMembershipInActiveAcademy(user.id, body.roleId ?? null);
    const { password: _, ...safeUser } = user as any;
    return NextResponse.json(safeUser);
  } catch { return NextResponse.json({ error: "Update failed" }, { status: 500 }); }
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requirePermissionResponse(PERMISSIONS.USERS_EDIT);
  if (denied) return denied;

  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const blocked = await guardTarget(session.user.id, id);
  if (blocked) return blocked;
  try {
    const body = await req.json();
    const user = await db.user.update({ where: { id }, data: { isActive: body.isActive } });
    return NextResponse.json({ id: user.id, isActive: user.isActive });
  } catch { return NextResponse.json({ error: "Update failed" }, { status: 500 }); }
}

export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requirePermissionResponse(PERMISSIONS.USERS_DELETE);
  if (denied) return denied;

  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  if (id === session.user.id) return NextResponse.json({ error: "Cannot delete yourself" }, { status: 400 });
  const blocked = await guardTarget(session.user.id, id);
  if (blocked) return blocked;
  try {
    await db.user.delete({ where: { id } });
    return NextResponse.json({ message: "Deleted" });
  } catch (error: any) {
    // A staff profile can reference this user (userId is ON DELETE RESTRICT
    // on StaffProfile), so it can't be removed outright. Deactivate instead —
    // isActive: false already blocks sign-in (src/lib/auth.ts).
    if (error?.code === "P2003") {
      await db.user.update({ where: { id }, data: { isActive: false } });
      return NextResponse.json({ message: "Deactivated" });
    }
    return NextResponse.json({ error: "Delete failed" }, { status: 500 });
  }
}
