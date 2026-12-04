import { connection } from "next/server";
import { getStore } from "@/lib/db";

/** GET /api/availability → Availability (sempre ao vivo, sem cache). */
export async function GET() {
  await connection(); // marca a rota como dinâmica (Cache Components)
  try {
    const availability = await getStore().getAvailability();
    return Response.json(availability, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[api/availability]", err instanceof Error ? err.message : err);
    return Response.json({ error: "internal" }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
