import { NextResponse } from "next/server";
import { listPublicAcademies } from "@/lib/academy";

/**
 * The academies a visitor can choose between on the public forms ("Football
 * ou Futsal ?"). The forms only ask when there is more than one.
 */
export async function GET() {
  return NextResponse.json(await listPublicAcademies(), { headers: { "Cache-Control": "public, max-age=60" } });
}
