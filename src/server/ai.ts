import { sql } from "drizzle-orm";
import { getDb, schema } from "@/db";

/**
 * The AI boundary (ADR 0002). Everything AI goes through `ai()`, so switching
 * from Gemini's free tier to a paid provider is a change in this file only.
 */

/** OpenAPI-subset schema as accepted by Gemini's responseSchema. */
export type JsonSchema =
  | { type: "STRING"; enum?: string[]; nullable?: boolean; description?: string }
  | { type: "INTEGER" | "NUMBER" | "BOOLEAN"; nullable?: boolean; description?: string }
  | { type: "ARRAY"; items: JsonSchema; description?: string }
  | { type: "OBJECT"; properties: Record<string, JsonSchema>; required?: string[]; description?: string };

export type AiRequest = { system: string; prompt: string; schema?: JsonSchema; fast?: boolean };

export interface AiProvider {
  /** Returns the model's text (JSON text when `schema` is given). */
  generate(req: AiRequest): Promise<string>;
}

export class AiUnavailable extends Error {
  constructor(message: string, readonly retryable: boolean) { super(message); }
}

class GeminiProvider implements AiProvider {
  constructor(private apiKey: string) {}

  async generate(req: AiRequest): Promise<string> {
    const model = req.fast ? process.env.GEMINI_MODEL_FAST || "gemini-2.5-flash-lite" : process.env.GEMINI_MODEL || "gemini-2.5-flash";
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": this.apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: req.system }] },
        contents: [{ role: "user", parts: [{ text: req.prompt }] }],
        generationConfig: {
          temperature: 0.1,
          ...(req.schema ? { responseMimeType: "application/json", responseSchema: req.schema } : {}),
        },
      }),
    });
    if (res.status === 429 || res.status >= 500) throw new AiUnavailable(`Gemini ${res.status}`, true);
    if (!res.ok) throw new AiUnavailable(`Gemini ${res.status}: ${(await res.text()).slice(0, 300)}`, false);
    const json = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
    const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
    if (!text) throw new AiUnavailable("Gemini returned no content", true);
    return text;
  }
}

let override: AiProvider | null = null;
/** Tests inject a fake provider here. */
export function setAiProvider(p: AiProvider | null) { override = p; }

export function aiConfigured(): boolean {
  return !!override || !!process.env.GEMINI_API_KEY;
}

/** Counts requests per UTC day and refuses once AI_DAILY_LIMIT is reached (free-tier guard). */
async function takeQuota(): Promise<void> {
  const db = await getDb();
  const day = new Date().toISOString().slice(0, 10);
  const limit = Number(process.env.AI_DAILY_LIMIT || 900);
  const [row] = await db
    .insert(schema.aiUsage)
    .values({ day, requests: 1 })
    .onConflictDoUpdate({ target: schema.aiUsage.day, set: { requests: sql`${schema.aiUsage.requests} + 1` } })
    .returning();
  if (row.requests > limit) throw new AiUnavailable("Daily AI quota reached; will continue tomorrow", true);
}

export async function aiQuotaToday(): Promise<{ used: number; limit: number }> {
  const db = await getDb();
  const day = new Date().toISOString().slice(0, 10);
  const rows = await db.select().from(schema.aiUsage).where(sql`${schema.aiUsage.day} = ${day}`);
  return { used: rows[0]?.requests ?? 0, limit: Number(process.env.AI_DAILY_LIMIT || 900) };
}

export async function ai(req: AiRequest): Promise<string> {
  if (override) return override.generate(req);
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new AiUnavailable("GEMINI_API_KEY is not set", false);
  await takeQuota();
  return new GeminiProvider(key).generate(req);
}

export async function aiJson<T>(req: AiRequest & { schema: JsonSchema }, parse: (v: unknown) => T): Promise<T> {
  const text = await ai(req);
  const cleaned = text.trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
  return parse(JSON.parse(cleaned));
}
