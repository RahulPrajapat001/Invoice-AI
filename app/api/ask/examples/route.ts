import { examples } from "@/server/services/ask";
import { json, route } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = route(async () => json({ examples: await examples() }));
