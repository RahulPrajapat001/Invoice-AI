import { config } from "@/server/config";
import { getDb } from "@/server/db";
import { json, route } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Which AI and database are active (shown in the sidebar). */
export const GET = route(async () => {
  const c = config();
  const db = await getDb();
  const model = c.provider === "gemini" ? c.geminiModel : c.provider === "anthropic" ? c.anthropicModel : c.provider === "openai" ? c.openaiModel : null;
  return json({ ok: true, provider: c.provider, model, database: db.kind === "postgres" ? "postgres" : "local" });
});
