import { config } from "@/server/config";
import { BadRequest } from "@/server/services/invoices";
import { pollInbox } from "@/server/services/email";
import { json, route } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const maxDuration = 60;

/** "Check email now": read unread emails and queue their PDF attachments. */
export const POST = route(async () => {
  if (!config().emailEnabled) throw new BadRequest("Email intake is off. Set EMAIL_ENABLED=true and the IMAP_* settings.");
  return json(await pollInbox());
});
