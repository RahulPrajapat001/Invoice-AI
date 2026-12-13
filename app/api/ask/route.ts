import { ask } from "@/server/services/ask";
import { json, readJson, route } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const maxDuration = 60;

export const POST = route(async (req) => {
  const body = await readJson<{ question?: string }>(req);
  return json(await ask(body.question ?? ""));
});
