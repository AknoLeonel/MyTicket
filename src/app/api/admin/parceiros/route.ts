import { z } from "zod";
import { getAdminSessionFromRequest } from "@/lib/auth";
import { getStore } from "@/lib/db";
import { onlyDigits } from "@/lib/format";
import { DEFAULT_QUOTA, MAX_QUOTA, partnerAccessToken } from "@/lib/partners";

const NO_STORE = { "Cache-Control": "no-store" };
const str = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));

const CreateSchema = z.object({
  kind: z.enum(["revendedor", "patrocinador"]),
  name: z
    .preprocess((v) => str(v).trim().replace(/\s+/g, " "), z.string())
    .pipe(z.string().min(2, { error: "Informe o nome." }).max(120, { error: "Nome muito longo." })),
  phone: z.preprocess(
    (v) => onlyDigits(str(v)),
    z.string().refine((v) => v === "" || /^\d{10,11}$/.test(v), { error: "WhatsApp inválido. Use DDD + número." }),
  ),
  quota: z.preprocess(
    (v) => (v === "" || v == null ? undefined : v),
    z.coerce.number().int().min(1, { error: "Mínimo 1." }).max(MAX_QUOTA, { error: `Máximo ${MAX_QUOTA}.` }).optional(),
  ),
});

/** POST /api/admin/parceiros {kind, name, phone?, quota?} → 201 {id} */
export async function POST(req: Request) {
  if (!getAdminSessionFromRequest(req)) return Response.json({ error: "unauthorized" }, { status: 401 });
  const parsed = CreateSchema.safeParse((await req.json().catch(() => null)) ?? {});
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const issue of parsed.error.issues) fields[String(issue.path[0] ?? "form")] ??= issue.message;
    return Response.json({ error: "validation", fields }, { status: 400, headers: NO_STORE });
  }
  const { kind, name, phone, quota } = parsed.data;
  const partner = await getStore().createPartner({
    kind,
    name,
    phone,
    quota: quota ?? DEFAULT_QUOTA[kind],
    accessToken: partnerAccessToken(),
  });
  return Response.json({ id: partner.id }, { status: 201, headers: NO_STORE });
}
