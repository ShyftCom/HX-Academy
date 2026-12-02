import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { requirePermissionResponse, PERMISSIONS } from "@/lib/permissions";
import { findFifaPlayer } from "@/lib/fifa-access";
import { computeEvaluation, FIFA_POSITIONS, type FifaPosition } from "@/lib/fifa";
import { logActivity } from "@/lib/activity";

/**
 * Records an evaluation. The six characteristics and the overall are computed
 * here from the twelve tests, never taken from the browser, and the category
 * is copied from the player's record as it stands today.
 */
export async function POST(req: Request) {
  const denied = await requirePermissionResponse(PERMISSIONS.FIFA_EVALUATE);
  if (denied) return denied;
  const session = (await auth())!;
  const userId = session.user!.id!;

  const body = await req.json().catch(() => ({}));
  const position = body.position as FifaPosition;
  if (!FIFA_POSITIONS.includes(position)) return NextResponse.json({ error: "Invalid position", code: "invalid_position" }, { status: 400 });

  const player = typeof body.playerId === "string" ? await findFifaPlayer(userId, body.playerId) : null;
  if (!player) return NextResponse.json({ error: "Player not found" }, { status: 404 });

  const computed = computeEvaluation(position, body.tests ?? {});
  if ("error" in computed) return NextResponse.json({ error: computed.error, attribute: computed.attribute, code: "invalid_tests" }, { status: 400 });

  const evaluation = await db.fifaEvaluation.create({
    data: {
      playerId: player.id,
      position,
      category: player.category,
      scores: computed.scores as unknown as object,
      overall: computed.overall,
      notes: typeof body.notes === "string" && body.notes.trim() ? body.notes.trim() : null,
      evaluatedById: userId,
      evaluatedByName: session.user?.name ?? "—",
    },
  });
  await logActivity({ userId, action: "create", module: "fifa", description: `FIFA evaluation for ${player.fullName}: ${Math.round(computed.overall)}` });
  return NextResponse.json(evaluation, { status: 201 });
}
