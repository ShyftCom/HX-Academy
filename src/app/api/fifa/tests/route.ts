import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermissionResponse, PERMISSIONS } from "@/lib/permissions";
import { getActiveAcademyId } from "@/lib/academy";
import { attributesFor, DEFAULT_TEST_NAMES, FIFA_POSITIONS, type FifaPosition } from "@/lib/fifa";

type TestInfo = { name: string; protocol: string | null; isDefault: boolean };

/** Every position's twelve tests: the academy's own names where set, else the defaults. */
export async function GET() {
  const denied = await requirePermissionResponse(PERMISSIONS.FIFA_VIEW);
  if (denied) return denied;
  const rows = await db.fifaTest.findMany();
  const result: Record<string, Record<string, [TestInfo, TestInfo]>> = {};
  for (const position of FIFA_POSITIONS) {
    result[position] = {};
    for (const code of attributesFor(position)) {
      const pick = (slot: 1 | 2): TestInfo => {
        const row = rows.find((r) => r.position === position && r.attribute === code && r.slot === slot);
        return row ? { name: row.name, protocol: row.protocol, isDefault: false } : { name: DEFAULT_TEST_NAMES[code][slot - 1], protocol: null, isDefault: true };
      };
      result[position][code] = [pick(1), pick(2)];
    }
  }
  return NextResponse.json(result);
}

/** Saves test names/protocols: [{ position, attribute, slot, name, protocol }]. An empty name restores the default. */
export async function PUT(req: Request) {
  const denied = await requirePermissionResponse(PERMISSIONS.FIFA_MANAGE);
  if (denied) return denied;
  const academyId = (await getActiveAcademyId())!;
  const body = await req.json().catch(() => null);
  if (!Array.isArray(body)) return NextResponse.json({ error: "Expected a list of tests" }, { status: 400 });

  for (const t of body) {
    const position = t?.position as FifaPosition;
    const slot = Number(t?.slot);
    if (!FIFA_POSITIONS.includes(position) || !attributesFor(position).includes(t?.attribute) || (slot !== 1 && slot !== 2)) {
      return NextResponse.json({ error: "Invalid test" }, { status: 400 });
    }
  }
  for (const t of body) {
    const key = { academyId, position: t.position, attribute: t.attribute, slot: Number(t.slot) };
    const name = typeof t.name === "string" ? t.name.trim().slice(0, 120) : "";
    if (!name) {
      await db.fifaTest.deleteMany({ where: { position: key.position, attribute: key.attribute, slot: key.slot } });
      continue;
    }
    const protocol = typeof t.protocol === "string" && t.protocol.trim() ? t.protocol.trim().slice(0, 2000) : null;
    await db.fifaTest.upsert({
      where: { academyId_position_attribute_slot: key },
      update: { name, protocol },
      create: { position: key.position, attribute: key.attribute, slot: key.slot, name, protocol },
    });
  }
  return NextResponse.json({ success: true });
}
