import { computeStats } from "@/server/services/stats";
import { json, route } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = route(async () => json(await computeStats()));
