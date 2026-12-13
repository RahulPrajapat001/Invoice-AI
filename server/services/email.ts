/**
 * Email intake (IMAP) and daily summary (SMTP).
 * On Vercel these run from scheduled jobs (vercel.json "crons") or the "Check email now" button.
 * For Gmail: turn on 2-step verification, create an App password, use it as IMAP_PASSWORD / SMTP_PASSWORD.
 */
import { config } from "../config";
import { rupees } from "./format";
import { isPdf } from "./pdf";
import { computeStats } from "./stats";
import { saveUpload } from "./invoices";

export async function pollInbox(): Promise<{ queued: number }> {
  const c = config();
  if (!c.imapUser || !c.imapPassword) throw new Error("IMAP_USER and IMAP_PASSWORD are not set");
  const { ImapFlow } = await import("imapflow");
  const { simpleParser } = await import("mailparser");
  const client = new ImapFlow({ host: c.imapHost, port: c.imapPort, secure: true, auth: { user: c.imapUser, pass: c.imapPassword }, logger: false });
  let queued = 0;
  await client.connect();
  const lock = await client.getMailboxLock(c.imapFolder);
  try {
    const uids = (await client.search({ seen: false }, { uid: true })) || [];
    for (const uid of uids.slice(0, 20)) {
      const msg = await client.fetchOne(String(uid), { source: true }, { uid: true });
      if (!msg || !msg.source) continue;
      const mail = await simpleParser(msg.source);
      for (const att of mail.attachments ?? []) {
        const data = new Uint8Array(att.content);
        if (!isPdf(data) || data.length > c.maxUploadMb * 1024 * 1024 * 3) continue;
        await saveUpload(data, att.filename || "invoice.pdf", "email");
        queued++;
      }
      await client.messageFlagsAdd(String(uid), ["\\Seen"], { uid: true });
    }
  } finally {
    lock.release();
    await client.logout();
  }
  return { queued };
}

export function summaryText(s: Awaited<ReturnType<typeof computeStats>>) {
  const b = s.by_status;
  return [
    `Invoices received today: ${s.today}`,
    `Approved (all time): ${b.approved ?? 0}`,
    `Need review: ${b.needs_review ?? 0}`,
    `Failed: ${b.failed ?? 0}`,
    `Approved amount: ${rupees(s.amount_approved)} (GST ${rupees(s.gst_approved)})`,
  ].join("\n");
}

export async function sendSummary(): Promise<string> {
  const c = config();
  if (!c.smtpUser || !c.smtpPassword || !c.summaryTo) throw new Error("SMTP_USER, SMTP_PASSWORD and SUMMARY_TO must be set");
  const text = summaryText(await computeStats());
  const nodemailer = (await import("nodemailer")).default;
  const transport = nodemailer.createTransport({ host: c.smtpHost, port: c.smtpPort, secure: c.smtpPort === 465, auth: { user: c.smtpUser, pass: c.smtpPassword } });
  await transport.sendMail({ from: c.smtpUser, to: c.summaryTo, subject: "Daily invoice summary", text });
  return text;
}
