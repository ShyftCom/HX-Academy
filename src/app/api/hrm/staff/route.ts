import { NextResponse } from "next/server";
import { auth, hashPassword } from "@/lib/auth";
import { db } from "@/lib/db";
import { academyRoleSelect, setMembershipInActiveAcademy, withAcademyRole } from "@/lib/academy";
import { canAssignRole, canManageHolderOf, requirePermissionResponse, PERMISSIONS } from "@/lib/permissions";

export async function GET(req: Request) {
  const denied = await requirePermissionResponse(PERMISSIONS.HRM_VIEW);
  if (denied) return denied;

  const { searchParams } = new URL(req.url);
  const stationId = searchParams.get("stationId");

  const staff = await db.staffProfile.findMany({
    where: { ...(stationId ? { stationId } : {}) },
    include: {
      // The role shown is the one held in this academy.
      user: { select: { id: true, name: true, email: true, isActive: true, role: { select: { id: true, name: true } }, ...(await academyRoleSelect()) } },
      station: { select: { name: true } },
    },
    orderBy: { fullName: "asc" },
  });
  return NextResponse.json(staff.map((s) => ({ ...s, user: withAcademyRole(s.user) })));
}

/**
 * Creates the staff member together with their login. The staff member is a
 * new person, not an existing account picked from a list — the old form listed
 * every user, players' parents included, and tied the staff profile to one of
 * them. The role chosen here decides which sidebar modules they can open.
 *
 * An email that already has a staff login — someone already working for the
 * other academy — is added to this academy instead: a staff profile and a
 * membership here with the chosen role. Their password and their access in the
 * other academy are left as they are. A parent's login never becomes staff.
 */
export async function POST(req: Request) {
  const denied = await requirePermissionResponse(PERMISSIONS.HRM_MANAGE);
  if (denied) return denied;
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const { stationId, phone, nationalId, hireDate, baseSalary, salaryType, bankAccount } = body;
  const fullName = String(body.fullName ?? "").trim();
  const email = String(body.email ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");
  const roleId = body.roleId ? String(body.roleId) : "";

  if (!fullName || !email || !roleId) return NextResponse.json({ error: "Full name, email and role are required" }, { status: 400 });
  if (!(await canAssignRole(session.user.id, roleId))) {
    return NextResponse.json({ error: "You cannot assign a role with more access than your own" }, { status: 403 });
  }
  const role = await db.role.findUnique({ where: { id: roleId }, select: { name: true } });

  const existing = await db.user.findUnique({
    where: { email },
    select: { id: true, roleId: true, role: { select: { name: true } }, _count: { select: { players: true } } },
  });
  if (existing) {
    if (existing._count.players > 0 || existing.role?.name === "Player") {
      return NextResponse.json({ error: "This email belongs to a parent's account", code: "parent_account" }, { status: 400 });
    }
    // This academy's profiles only (academy scope): one per person per academy.
    if (await db.staffProfile.findFirst({ where: { userId: existing.id }, select: { id: true } })) {
      return NextResponse.json({ error: "This person is already staff in this academy", code: "already_staff" }, { status: 400 });
    }
    // Giving someone else's account access here is managing that account.
    if (!(await canManageHolderOf(session.user.id, existing.roleId))) {
      return NextResponse.json({ error: "You cannot manage this account", code: "forbidden" }, { status: 403 });
    }
    const profile = await db.$transaction(async (tx) => {
      if (stationId) await tx.stationStaff.create({ data: { stationId, userId: existing.id, role: role?.name ?? null } });
      return tx.staffProfile.create({
        data: {
          userId: existing.id,
          stationId: stationId ?? null,
          fullName,
          role: role?.name ?? null,
          phone: phone || null,
          nationalId: nationalId || null,
          hireDate: hireDate ? new Date(hireDate) : null,
          baseSalary: baseSalary ? Number(baseSalary) : null,
          salaryType: salaryType ?? "monthly",
          bankAccount: bankAccount || null,
        },
      });
    });
    // Membership here only; User.roleId (their role elsewhere) is not touched.
    await setMembershipInActiveAcademy(existing.id, roleId);
    return NextResponse.json({ ...profile, linkedExistingAccount: true }, { status: 201 });
  }

  if (password.length < 8) return NextResponse.json({ error: "Password must be at least 8 characters" }, { status: 400 });
  const hashed = await hashPassword(password);

  const profile = await db.$transaction(async (tx) => {
    const user = await tx.user.create({ data: { name: fullName, email, password: hashed, roleId, isActive: true } });
    // station_staff is what location-scoped permissions authorise against.
    if (stationId) await tx.stationStaff.create({ data: { stationId, userId: user.id, role: role?.name ?? null } });
    return tx.staffProfile.create({
      data: {
        userId: user.id,
        stationId: stationId ?? null,
        fullName,
        role: role?.name ?? null,
        phone: phone || null,
        nationalId: nationalId || null,
        hireDate: hireDate ? new Date(hireDate) : null,
        baseSalary: baseSalary ? Number(baseSalary) : null,
        salaryType: salaryType ?? "monthly",
        bankAccount: bankAccount || null,
      },
    });
  });
  await setMembershipInActiveAcademy(profile.userId, roleId);
  return NextResponse.json(profile, { status: 201 });
}
