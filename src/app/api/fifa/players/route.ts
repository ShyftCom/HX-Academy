import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { requirePermissionResponse, PERMISSIONS } from "@/lib/permissions";
import { fifaPlayerFilter } from "@/lib/fifa-access";

/**
 * The players this coach can evaluate, each with their latest card. Its own
 * route rather than /api/players: a coach holds the FIFA permissions only, not
 * players:view, and sees name, category, position and station — nothing of
 * the family, payments or medical notes.
 */
export async function GET(req: NextRequest) {
  const denied = await requirePermissionResponse(PERMISSIONS.FIFA_VIEW);
  if (denied) return denied;
  const session = (await auth())!;

  const q = req.nextUrl.searchParams.get("q")?.trim() ?? "";
  const stationId = req.nextUrl.searchParams.get("stationId") ?? "";
  const players = await db.player.findMany({
    where: {
      status: "active",
      ...(await fifaPlayerFilter(session.user!.id!)),
      ...(stationId ? { AND: [{ stationId }] } : {}),
      ...(q ? { fullName: { contains: q, mode: "insensitive" as const } } : {}),
    },
    orderBy: { fullName: "asc" },
    take: 500,
    select: {
      id: true,
      fullName: true,
      photo: true,
      category: true,
      position: true,
      station: { select: { id: true, name: true } },
      fifaEvaluations: { orderBy: { evaluatedAt: "desc" }, take: 1, select: { overall: true, position: true, evaluatedAt: true } },
      _count: { select: { fifaEvaluations: true } },
    },
  });

  return NextResponse.json(
    players.map(({ fifaEvaluations, _count, ...p }) => ({ ...p, latest: fifaEvaluations[0] ?? null, evaluations: _count.fifaEvaluations })),
  );
}
