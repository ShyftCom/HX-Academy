import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { getActiveAcademyId } from "@/lib/academy";
import { requireBackOfficeResponse, requirePermissionResponse, PERMISSIONS } from "@/lib/permissions";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { denied } = await requireBackOfficeResponse();
  if (denied) return denied;
  const { id } = await params;

  // Relation counts run through Station/Programme, which the academy scope
  // does not cover, so they name the academy themselves.
  const inAcademy = { where: { academyId: (await getActiveAcademyId())! } };
  const station = await db.station.findUnique({
    where: { id },
    include: {
      stationStaff: { include: { user: { select: { id: true, name: true, email: true } } } },
      _count: { select: { players: true, leads: inAcademy, meetings: inAcademy } },
    },
  });
  if (!station) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(station);
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const denied = await requirePermissionResponse(PERMISSIONS.STATIONS_VIEW);
  if (denied) return denied;
  const { id } = await params;
  const body = await req.json();
  // Another academy's station is simply not found here (academy scope).
  if (!(await db.station.findUnique({ where: { id }, select: { id: true } }))) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const station = await db.station.update({
    where: { id },
    data: {
      name: body.name,
      nameFr: body.nameFr, nameAr: body.nameAr,
      wilaya: body.wilaya,
      wilayaCode: body.wilayaCode ? Number(body.wilayaCode) : undefined,
      address: body.address,
      phone: body.phone,
      email: body.email,
      whatsapp: body.whatsapp,
      logoUrl: body.logoUrl,
      status: body.status,
      // ---- Showcase Website: Venue marketing fields (additive) ----
      slug: body.slug !== undefined ? body.slug || null : undefined,
      heroImageUrl: body.heroImageUrl,
      galleryImages: body.galleryImages !== undefined ? JSON.stringify(body.galleryImages ?? []) : undefined,
      shortDescription: body.shortDescription, shortDescriptionFr: body.shortDescriptionFr, shortDescriptionAr: body.shortDescriptionAr,
      fullDescription: body.fullDescription, fullDescriptionFr: body.fullDescriptionFr, fullDescriptionAr: body.fullDescriptionAr,
      facilities: body.facilities !== undefined ? JSON.stringify(body.facilities ?? []) : undefined,
      facilitiesFr: body.facilitiesFr !== undefined ? JSON.stringify(body.facilitiesFr ?? []) : undefined,
      facilitiesAr: body.facilitiesAr !== undefined ? JSON.stringify(body.facilitiesAr ?? []) : undefined,
      pitchType: body.pitchType,
      changingRooms: body.changingRooms,
      parkingInfo: body.parkingInfo, parkingInfoFr: body.parkingInfoFr, parkingInfoAr: body.parkingInfoAr,
      transportInfo: body.transportInfo, transportInfoFr: body.transportInfoFr, transportInfoAr: body.transportInfoAr,
      accessibilityInfo: body.accessibilityInfo, accessibilityInfoFr: body.accessibilityInfoFr, accessibilityInfoAr: body.accessibilityInfoAr,
      googleMapsUrl: body.googleMapsUrl,
      latitude: body.latitude !== undefined ? (body.latitude === null ? null : Number(body.latitude)) : undefined,
      longitude: body.longitude !== undefined ? (body.longitude === null ? null : Number(body.longitude)) : undefined,
      displayOrder: body.displayOrder !== undefined ? Number(body.displayOrder) : undefined,
      isPubliclyListed: body.isPubliclyListed,
    },
  });
  return NextResponse.json(station);
}

export async function DELETE(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const denied = await requirePermissionResponse(PERMISSIONS.STATIONS_VIEW);
  if (denied) return denied;
  const { id } = await params;
  if (!(await db.station.findUnique({ where: { id }, select: { id: true } }))) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  await db.station.delete({ where: { id } });
  return NextResponse.json({ success: true });
}
