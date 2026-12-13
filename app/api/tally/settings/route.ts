import { getSettings, saveSettings } from "@/server/services/tally";
import { json, readJson, route } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = route(async () => json(await getSettings()));
export const PUT = route(async (req) => json(await saveSettings(await readJson(req))));
