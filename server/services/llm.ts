/**
 * One place that talks to the AI providers and returns JSON in a given shape.
 *
 *   Gemini  : responseMimeType "application/json" + responseJsonSchema   (free key from aistudio.google.com)
 *   Claude  : a forced tool call whose input_schema is our schema
 *   OpenAI  : response_format json_schema
 *
 * Input "parts" can be text or a PDF (for scanned invoices); each provider gets them in its own format.
 */
import { config } from "../config";

export class LLMUnavailable extends Error {}
export class LLMRateLimited extends Error {}

export type Part = { text: string } | { pdf: Uint8Array };

const b64 = (u: Uint8Array) => Buffer.from(u).toString("base64");

export function providerName(): string {
  return config().provider;
}

function friendly(e: any, provider: string): Error {
  const status = e?.status ?? e?.code ?? e?.error?.code;
  const msg = String(e?.message ?? e);
  if (status === 429 || /RESOURCE_EXHAUSTED|rate limit|quota/i.test(msg)) {
    return new LLMRateLimited(
      provider === "gemini"
        ? "Gemini rate limit reached (the free tier allows only a few requests per minute and per day). Bahi will retry; or wait a minute and press Re-read."
        : `${provider} rate limit reached. Bahi will retry shortly.`,
    );
  }
  if (status === 401 || status === 403 || /API key not valid|invalid x-api-key|Incorrect API key|PERMISSION_DENIED/i.test(msg)) {
    return new LLMUnavailable(`${provider} rejected the API key. Check it in your environment variables.`);
  }
  return e instanceof Error ? e : new Error(msg);
}

export async function completeJson(opts: {
  system: string;
  parts: Part[];
  schema: Record<string, unknown>;
  name?: string;
  maxTokens?: number;
}): Promise<unknown> {
  const c = config();
  const { system, parts, schema, name = "answer", maxTokens = 4096 } = opts;

  if (c.provider === "gemini") {
    if (!c.geminiApiKey) throw new LLMUnavailable("GEMINI_API_KEY is not set");
    const { GoogleGenAI } = await import("@google/genai");
    const ai = new GoogleGenAI({ apiKey: c.geminiApiKey, ...(c.geminiBaseUrl ? { httpOptions: { baseUrl: c.geminiBaseUrl } } : {}) });
    try {
      const res = await ai.models.generateContent({
        model: c.geminiModel,
        contents: [{
          role: "user",
          parts: parts.map((p) => ("text" in p ? { text: p.text } : { inlineData: { mimeType: "application/pdf", data: b64(p.pdf) } })),
        }],
        config: {
          systemInstruction: system,
          responseMimeType: "application/json",
          responseJsonSchema: schema,
          temperature: 0,
          maxOutputTokens: maxTokens,
        },
      });
      const text = res.text ?? "";
      if (!text) throw new Error("Gemini returned an empty answer (it may have been blocked or cut off)");
      return JSON.parse(text);
    } catch (e) {
      throw friendly(e, "gemini");
    }
  }

  if (c.provider === "anthropic") {
    if (!c.anthropicApiKey) throw new LLMUnavailable("ANTHROPIC_API_KEY is not set");
    const Anthropic = (await import("@anthropic-ai/sdk")).default;
    const client = new Anthropic({ apiKey: c.anthropicApiKey });
    try {
      const msg: any = await client.messages.create({
        model: c.anthropicModel,
        max_tokens: maxTokens,
        system,
        tools: [{ name, description: "Return the answer.", input_schema: schema as any }],
        tool_choice: { type: "tool", name },
        messages: [{
          role: "user",
          content: parts.map((p) =>
            "text" in p ? { type: "text", text: p.text } : { type: "document", source: { type: "base64", media_type: "application/pdf", data: b64(p.pdf) } },
          ) as any,
        }],
      });
      const block = msg.content.find((b: any) => b.type === "tool_use");
      if (!block) throw new Error("Claude did not return an answer");
      return block.input;
    } catch (e) {
      throw friendly(e, "anthropic");
    }
  }

  if (c.provider === "openai") {
    if (!c.openaiApiKey) throw new LLMUnavailable("OPENAI_API_KEY is not set");
    const OpenAI = (await import("openai")).default;
    const client = new OpenAI({ apiKey: c.openaiApiKey });
    try {
      const res: any = await client.chat.completions.create({
        model: c.openaiModel,
        messages: [
          { role: "system", content: system },
          {
            role: "user",
            content: parts.map((p) =>
              "text" in p ? { type: "text", text: p.text } : { type: "file", file: { filename: "invoice.pdf", file_data: `data:application/pdf;base64,${b64(p.pdf)}` } },
            ) as any,
          },
        ],
        response_format: { type: "json_schema", json_schema: { name, schema, strict: false } } as any,
      });
      return JSON.parse(res.choices[0].message.content || "{}");
    } catch (e) {
      throw friendly(e, "openai");
    }
  }

  throw new LLMUnavailable("Demo mode: no AI provider configured");
}
