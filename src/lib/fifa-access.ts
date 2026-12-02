import { db } from "@/lib/db";
import { getAccessibleStationIds } from "@/lib/permissions";

/**
 * Which players a user may see and evaluate in the FIFA module: those at the
 * stations they are assigned to (station_staff) — a coach evaluates their own
 * groups — or every player for holders of schedule:manage_all and Super Admin.
 * A player with no station is reachable only by the latter. Returns a Prisma
 * `where` fragment for players.
 */
export async function fifaPlayerFilter(userId: string): Promise<Record<string, unknown>> {
  const stations = await getAccessibleStationIds(userId);
  return stations === "all" ? {} : { stationId: { in: stations } };
}

/** The player, if this user may see them in the FIFA module (else null — answer 404). */
export async function findFifaPlayer(userId: string, playerId: string) {
  return db.player.findFirst({
    where: { id: playerId, ...(await fifaPlayerFilter(userId)) },
    select: { id: true, fullName: true, photo: true, category: true, position: true, station: { select: { id: true, name: true } } },
  });
}
