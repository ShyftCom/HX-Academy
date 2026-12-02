import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { requirePermissionResponse, PERMISSIONS } from "@/lib/permissions";
import { logActivity } from "@/lib/activity";

/** Removes an evaluation entered by mistake. History is otherwise never edited. */
export async function DELETE(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requirePermissionResponse(PERMISSIONS.FIFA_MANAGE);
  if (denied) return denied;
  const session = (await auth())!;
  const { id } = await params;
  const evaluation = await db.fifaEvaluation.findUnique({ where: { id }, select: { id: true, player: { select: { fullName: true } } } });
  if (!evaluation) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await db.fifaEvaluation.delete({ where: { id } });
  await logActivity({ userId: session.user!.id!, action: "delete", module: "fifa", description: `Deleted a FIFA evaluation of ${evaluation.player.fullName}` });
  return NextResponse.json({ success: true });
}
