/** Small helpers shared by all API routes: JSON replies and error -> HTTP status mapping. */
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AskError } from "./services/ask";
import { TwoBError } from "./services/gstr2b";
import { BadRequest, Conflict, NotFound } from "./services/invoices";
import { LLMRateLimited, LLMUnavailable } from "./services/llm";

export const json = (data: unknown, status = 200) => NextResponse.json(data, { status });

export function errorResponse(e: unknown) {
  const detail = e instanceof ZodError ? e.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") : (e as any)?.message ?? String(e);
  let status = 500;
  if (e instanceof NotFound) status = 404;
  else if (e instanceof Conflict) status = 409;
  else if (e instanceof BadRequest || e instanceof AskError || e instanceof TwoBError || e instanceof ZodError || e instanceof LLMUnavailable) status = 400;
  else if (e instanceof LLMRateLimited) status = 429;
  if (status === 500) console.error(e);
  return json({ detail }, status);
}

type Ctx = { params: Record<string, string> };

/** Wrap a route handler so thrown errors become proper JSON error replies. */
export function route(fn: (req: Request, ctx: Ctx) => Promise<Response>) {
  return async (req: Request, ctx: Ctx) => {
    try {
      return await fn(req, ctx);
    } catch (e) {
      return errorResponse(e);
    }
  };
}

export function idParam(ctx: Ctx): number {
  const id = Number(ctx.params.id);
  if (!Number.isInteger(id) || id <= 0) throw new BadRequest("Bad id");
  return id;
}

export async function readJson<T = any>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new BadRequest("Request body must be JSON");
  }
}
