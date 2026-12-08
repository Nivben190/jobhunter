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

class RetiredModel extends Error {}

/** Models get retired; pick the newest available Flash / Flash-Lite from Google's own list (cached per process). */
let modelCache: { flash: string; lite: string; at: number } | null = null;

export async function availableModels(apiKey: string, refresh = false) {
  if (modelCache && !refresh && Date.now() - modelCache.at < 6 * 3600_000) return modelCache;
  const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", { headers: { "x-goog-api-key": apiKey } });
  if (!res.ok) throw new AiUnavailable(`Gemini models ${res.status}`, true);
  const { models = [] } = (await res.json()) as { models?: { name: string; supportedGenerationMethods?: string[] }[] };
  const names = models
    .filter((m) => m.supportedGenerationMethods?.includes("generateContent"))
    .map((m) => m.name.replace(/^models\//, ""))
    .filter((n) => /^gemini-\d+(\.\d+)?-flash(-lite)?$/.test(n)); // stable names only (no -preview/-exp/dated)
  const version = (n: string) => Number(n.match(/^gemini-(\d+(?:\.\d+)?)/)?.[1] ?? 0);
  const newest = (lite: boolean) => names.filter((n) => n.endsWith("-lite") === lite).sort((a, b) => version(b) - version(a))[0];
  const flash = newest(false);
  const lite = newest(true) ?? flash;
  if (!flash) throw new AiUnavailable("No Gemini Flash model available for this key", false);
  modelCache = { flash, lite, at: Date.now() };
  return modelCache;
}

class GeminiProvider implements AiProvider {
  constructor(private apiKey: string) {}

  /** Overloaded (503) / rate-limited (429): back off briefly, then try the other Flash model before giving up. */
  async generate(req: AiRequest, retried = false): Promise<string> {
    const configured = req.fast ? process.env.GEMINI_MODEL_FAST : process.env.GEMINI_MODEL;
    const auto = configured ? null : await availableModels(this.apiKey, retried);
    const primary = configured || (req.fast ? auto!.lite : auto!.flash);
    const fallback = auto ? (req.fast ? auto.flash : auto.lite) : null;
    // Alternate models with growing pauses (2s, 4s, 6s): a 503 spike usually passes within seconds, and the two models rarely spike together.
    const other = fallback && fallback !== primary ? fallback : primary;
    const attempts = [primary, other, primary, other];
    let last: AiUnavailable | null = null;
    for (let i = 0; i < attempts.length; i++) {
      if (i > 0) await new Promise((r) => setTimeout(r, 2000 * i));
      try {
        return await this.call(attempts[i], req);
      } catch (e) {
        if (e instanceof RetiredModel && !configured && !retried) return this.generate(req, true);
        if (!(e instanceof AiUnavailable) || !e.retryable) throw e;
        last = e;
      }
    }
    throw last!;
  }

  private async call(model: string, req: AiRequest): Promise<string> {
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
    if (res.status === 404) throw new RetiredModel(`Gemini model ${model} not available`);
    const detail = async () => { try { return ((await res.json()) as { error?: { message?: string } }).error?.message?.slice(0, 200) ?? ""; } catch { return ""; } };
    if (res.status === 429 || res.status >= 500) throw new AiUnavailable(`Gemini ${res.status} (${model}): ${await detail()}`, true);
    if (!res.ok) throw new AiUnavailable(`Gemini ${res.status} (${model}): ${await detail()}`, false);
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
