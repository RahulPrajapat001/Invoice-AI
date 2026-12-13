/**
 * All settings, read from environment variables (.env.local locally, Project Settings → Environment
 * Variables on Vercel). See .env.example for what each one means.
 *
 * Analogy: this is the switchboard. Every other file asks this one "which AI?", "which database?"
 * instead of hard-coding answers.
 */
export type Provider = "gemini" | "anthropic" | "openai" | "demo";

function bool(v: string | undefined, fallback = false) {
  if (v === undefined || v === "") return fallback;
  return ["1", "true", "yes", "on"].includes(v.toLowerCase());
}

export function config() {
  const e = process.env;
  const requested = (e.LLM_PROVIDER || "").toLowerCase() as Provider | "";
  // If no provider is chosen, use Gemini when a Gemini key exists, otherwise demo mode.
  const provider: Provider = requested || (e.GEMINI_API_KEY ? "gemini" : "demo");
  return {
    provider,
    geminiApiKey: e.GEMINI_API_KEY || "",
    geminiModel: e.GEMINI_MODEL || "gemini-3.8-flash",
    geminiBaseUrl: e.GEMINI_BASE_URL || "", // only for tests / proxies
    anthropicApiKey: e.ANTHROPIC_API_KEY || "",
    anthropicModel: e.ANTHROPIC_MODEL || "claude-sonnet-5-5",
    openaiApiKey: e.OPENAI_API_KEY || "",
    openaiModel: e.OPENAI_MODEL || "gpt-4.1-mini",

    databaseUrl: e.DATABASE_URL || "",
    localDbDir: e.LOCAL_DB_DIR || "./.data/pglite",

    maxUploadMb: Number(e.MAX_UPLOAD_MB || 4), // Vercel rejects request bodies over ~4.5 MB
    maxAttempts: 3,

    cronSecret: e.CRON_SECRET || "",

    emailEnabled: bool(e.EMAIL_ENABLED),
    imapHost: e.IMAP_HOST || "imap.gmail.com",
    imapPort: Number(e.IMAP_PORT || 993),
    imapUser: e.IMAP_USER || "",
    imapPassword: e.IMAP_PASSWORD || "",
    imapFolder: e.IMAP_FOLDER || "INBOX",

    summaryEnabled: bool(e.SUMMARY_ENABLED),
    smtpHost: e.SMTP_HOST || "smtp.gmail.com",
    smtpPort: Number(e.SMTP_PORT || 587),
    smtpUser: e.SMTP_USER || "",
    smtpPassword: e.SMTP_PASSWORD || "",
    summaryTo: e.SUMMARY_TO || "",
  };
}
