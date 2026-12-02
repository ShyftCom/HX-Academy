import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { requirePermissionResponse, PERMISSIONS } from "@/lib/permissions";
import { findFifaPlayer } from "@/lib/fifa-access";

/** One player's card and full evaluation history, newest first. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requirePermissionResponse(PERMISSIONS.FIFA_VIEW);
  if (denied) return denied;
  const session = (await auth())!;
  const { id } = await params;

  const player = await findFifaPlayer(session.user!.id!, id);
  if (!player) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const evaluations = await db.fifaEvaluation.findMany({
    where: { playerId: id },
    orderBy: { evaluatedAt: "desc" },
    select: { id: true, position: true, category: true, scores: true, overall: true, notes: true, evaluatedByName: true, evaluatedAt: true },
  });
  return NextResponse.json({ player, evaluations });
}
