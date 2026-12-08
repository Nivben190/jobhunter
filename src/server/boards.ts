import { and, eq, inArray, isNull } from "drizzle-orm";
import type { Db } from "@/db";
import { schema } from "@/db";
import type { BoardKind } from "@/db/schema";
import { upsertJob } from "./tracking";

/**
 * Public careers-board readers for Watched Companies (official, unauthenticated feeds).
 * Greenhouse: boards-api.greenhouse.io · Lever: api.lever.co · Ashby: api.ashbyhq.com · Comeet: comeet.co careers API ·
 * Workable: apply.workable.com widget API · SmartRecruiters: api.smartrecruiters.com postings · Recruitee: <slug>.recruitee.com/api/offers.
 */

export type Board = BoardKind;
export const BOARD_LABEL: Record<Board, string> = {
  greenhouse: "Greenhouse", lever: "Lever", ashby: "Ashby", comeet: "Comeet", workable: "Workable", smartrecruiters: "SmartRecruiters", recruitee: "Recruitee",
};
export type BoardJob = { externalId: string; title: string; location: string | null; url: string; description: string | null; postedAt: Date | null };

const strip = (html: string | null | undefined) =>
  html ? html.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/<\/(p|li|h\d|div|br)>/gi, "\n").replace(/<[^>]+>/g, " ").replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim() : null;

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: { accept: "application/json", "user-agent": "job-hunt-tracker/1.0" } });
  if (!res.ok) throw new Error(`${res.status} from ${new URL(url).host}`);
  return res.json() as Promise<T>;
}

export async function fetchBoard(board: Board, token: string): Promise<BoardJob[]> {
  switch (board) {
    case "greenhouse": {
      const d = await getJson<{ jobs: { id: number; title: string; absolute_url: string; location?: { name?: string }; content?: string; updated_at?: string; first_published?: string }[] }>(
        `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(token)}/jobs?content=true`);
      return d.jobs.map((j) => ({ externalId: String(j.id), title: j.title, location: j.location?.name ?? null, url: j.absolute_url,
        description: strip(j.content), postedAt: j.first_published ? new Date(j.first_published) : j.updated_at ? new Date(j.updated_at) : null }));
    }
    case "lever": {
      const d = await getJson<{ id: string; text: string; hostedUrl: string; categories?: { location?: string }; descriptionPlain?: string; createdAt?: number }[]>(
        `https://api.lever.co/v0/postings/${encodeURIComponent(token)}?mode=json`);
      return d.map((j) => ({ externalId: j.id, title: j.text, location: j.categories?.location ?? null, url: j.hostedUrl,
        description: j.descriptionPlain ?? null, postedAt: j.createdAt ? new Date(j.createdAt) : null }));
    }
    case "ashby": {
      const d = await getJson<{ jobs: { id: string; title: string; location?: string; jobUrl: string; descriptionPlain?: string; publishedAt?: string; isListed?: boolean }[] }>(
        `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(token)}`);
      return d.jobs.filter((j) => j.isListed !== false).map((j) => ({ externalId: j.id, title: j.title, location: j.location ?? null, url: j.jobUrl,
        description: j.descriptionPlain ?? null, postedAt: j.publishedAt ? new Date(j.publishedAt) : null }));
    }
    case "comeet": {
      const [uid, tok] = token.split(":");
      const d = await getJson<{ uid: string; name: string; location?: { name?: string; city?: string }; url_comeet_hosted_page?: string; url_active_page?: string; time_updated?: string; details?: { name: string; value: string }[] }[]>(
        `https://www.comeet.co/careers-api/2.0/company/${encodeURIComponent(uid)}/positions?token=${encodeURIComponent(tok)}&details=true`);
      return d.map((j) => ({ externalId: j.uid, title: j.name, location: j.location?.name ?? j.location?.city ?? null,
        url: j.url_active_page || j.url_comeet_hosted_page || "", description: strip(j.details?.map((x) => `${x.name}\n${x.value}`).join("\n")),
        postedAt: j.time_updated ? new Date(j.time_updated) : null }));
    }
    case "workable": {
      const d = await getJson<{ jobs: { title: string; shortcode: string; url?: string; application_url?: string; city?: string; state?: string; country?: string; telecommuting?: boolean; published_on?: string; created_at?: string; description?: string }[] }>(
        `https://apply.workable.com/api/v1/widget/accounts/${encodeURIComponent(token)}?details=true`);
      return d.jobs.map((j) => ({ externalId: j.shortcode, title: j.title,
        location: [j.city, j.country].filter(Boolean).join(", ") || (j.telecommuting ? "Remote" : null),
        url: j.url || `https://apply.workable.com/${token}/j/${j.shortcode}/`, description: strip(j.description),
        postedAt: dateOrNull(j.published_on ?? j.created_at) }));
    }
    case "smartrecruiters": {
      const out: BoardJob[] = [];
      for (let offset = 0; offset < 1000; offset += 100) {
        const d = await getJson<{ totalFound: number; content: { id: string; name: string; releasedDate?: string; location?: { fullLocation?: string; city?: string; country?: string; remote?: boolean } }[] }>(
          `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(token)}/postings?limit=100&offset=${offset}`);
        out.push(...d.content.map((j) => ({ externalId: j.id, title: j.name,
          location: j.location?.fullLocation ?? ([j.location?.city, j.location?.country?.toUpperCase()].filter(Boolean).join(", ") || null),
          url: `https://jobs.smartrecruiters.com/${token}/${j.id}`, description: null, postedAt: dateOrNull(j.releasedDate) })));
        if (offset + 100 >= d.totalFound) break;
      }
      return out;
    }
    case "recruitee": {
      const d = await getJson<{ offers: { id: number; title: string; careers_url: string; location?: string; description?: string; requirements?: string; published_at?: string; status?: string; remote?: boolean }[] }>(
        `https://${encodeURIComponent(token)}.recruitee.com/api/offers/`);
      return d.offers.filter((j) => !j.status || j.status === "published").map((j) => ({ externalId: String(j.id), title: j.title,
        location: j.location || (j.remote ? "Remote" : null), url: j.careers_url,
        description: strip([j.description, j.requirements].filter(Boolean).join("\n")), postedAt: dateOrNull(j.published_at?.replace(" UTC", "Z").replace(" ", "T")) }));
    }
  }
}

function dateOrNull(s: string | null | undefined) {
  const d = s ? new Date(s) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
}

/** Recognise a careers URL (or a bare slug + board) and return the board identity. */
export async function detectBoard(input: string): Promise<{ board: Board; token: string } | null> {
  const s = input.trim();
  let u: URL | null = null;
  try { u = new URL(s.startsWith("http") ? s : `https://${s}`); } catch { /* not a URL */ }
  if (u) {
    const seg = u.pathname.split("/").filter(Boolean);
    if (/greenhouse\.io$/.test(u.hostname)) {
      const t = u.searchParams.get("for") ?? (seg[0] === "embed" ? u.searchParams.get("for") : seg[0]);
      if (t) return { board: "greenhouse", token: t };
    }
    if (/lever\.co$/.test(u.hostname) && seg[0]) return { board: "lever", token: seg[0] };
    if (/ashbyhq\.com$/.test(u.hostname) && seg[0]) return { board: "ashby", token: seg[0] };
    if (u.hostname === "apply.workable.com" && seg[0]) return { board: "workable", token: seg[0] };
    if (/^[a-z0-9-]+\.workable\.com$/.test(u.hostname) && !u.hostname.startsWith("www.") && !u.hostname.startsWith("apply.")) return { board: "workable", token: u.hostname.split(".")[0] };
    if (/(jobs|careers)\.smartrecruiters\.com$/.test(u.hostname) && seg[0]) return { board: "smartrecruiters", token: seg[0] };
    if (/\.recruitee\.com$/.test(u.hostname)) return { board: "recruitee", token: u.hostname.split(".")[0] };
    // Any other page: fetch it and look for an embedded board.
    try {
      const html = await (await fetch(u.toString(), { headers: { "user-agent": "Mozilla/5.0 job-hunt-tracker" } })).text();
      const gh = html.match(/boards(?:-api)?\.greenhouse\.io\/(?:embed\/job_board(?:\/js)?\?for=|v1\/boards\/)?([a-z0-9_-]+)/i);
      if (gh && gh[1] !== "embed") return { board: "greenhouse", token: gh[1] };
      const lv = html.match(/jobs\.lever\.co\/([a-z0-9_-]+)/i);
      if (lv) return { board: "lever", token: lv[1] };
      const ab = html.match(/jobs\.ashbyhq\.com\/([a-z0-9_.-]+)/i);
      if (ab) return { board: "ashby", token: ab[1] };
      const wk = html.match(/apply\.workable\.com\/([a-z0-9_-]+)/i);
      if (wk && wk[1] !== "api") return { board: "workable", token: wk[1] };
      const sr = html.match(/(?:jobs|careers)\.smartrecruiters\.com\/([A-Za-z0-9_-]+)/);
      if (sr) return { board: "smartrecruiters", token: sr[1] };
      const rc = html.match(/([a-z0-9-]+)\.recruitee\.com/i);
      if (rc && rc[1] !== "www" && rc[1] !== "app") return { board: "recruitee", token: rc[1] };
      const cmUid = html.match(/company[-_]?uid["'\s:=]+["']?([0-9A-F]{2}\.[0-9A-F]{3,})/i) ?? html.match(/comeet\.(?:co|com)\/jobs\/[^/]+\/([0-9A-F]{2}\.[0-9A-F]{3,})/i);
      const cmTok = html.match(/token["'\s:=]+["']?([0-9A-F]{16,})/i);
      if (cmUid && cmTok) return { board: "comeet", token: `${cmUid[1]}:${cmTok[1]}` };
    } catch { /* unreachable page */ }
  }
  return null;
}

/** Try the obvious slugs for a company name (used for auto-suggest). */
export async function guessBoard(companyName: string): Promise<{ board: Board; token: string } | null> {
  const slug = companyName.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!slug) return null;
  const bySlug = (board: Board) => (board === "smartrecruiters" ? companyName.replace(/[^A-Za-z0-9]/g, "") : slug);
  for (const board of ["greenhouse", "lever", "ashby", "recruitee", "workable", "smartrecruiters"] as const) {
    try {
      const jobs = await fetchBoard(board, bySlug(board));
      if (jobs.length) return { board, token: bySlug(board) };
    } catch { /* not on this board */ }
  }
  return null;
}

export async function syncWatchedCompany(db: Db, userId: string, watchedId: string): Promise<{ newJobIds: string[]; closed?: number; error?: string }> {
  const [w] = await db.select().from(schema.watchedCompanies).where(and(eq(schema.watchedCompanies.id, watchedId), eq(schema.watchedCompanies.userId, userId)));
  if (!w) return { newJobIds: [] };
  const [company] = await db.select().from(schema.companies).where(eq(schema.companies.id, w.companyId));
  try {
    const list = await fetchBoard(w.board, w.boardToken);
    const newJobIds: string[] = [];
    for (const j of list) {
      const { job, created } = await upsertJob(db, userId, {
        companyName: company.name, title: j.title, location: j.location, url: j.url, description: j.description,
        postedAt: j.postedAt, source: w.board, externalId: j.externalId, closed: false,
      });
      // On the very first sync everything is "new"; only count jobs posted in the last 3 days as fresh.
      if (created && (w.lastCheckedAt || (j.postedAt && Date.now() - j.postedAt.getTime() < 3 * 86400_000))) newJobIds.push(job.id);
    }
    // A job that vanished from the company's own board is no longer accepting applications.
    const live = new Set(list.map((j) => j.externalId));
    const known = await db.select({ jobId: schema.jobSources.jobId, externalId: schema.jobSources.externalId })
      .from(schema.jobSources).innerJoin(schema.jobs, eq(schema.jobs.id, schema.jobSources.jobId))
      .where(and(eq(schema.jobs.userId, userId), eq(schema.jobs.companyId, w.companyId), eq(schema.jobSources.source, w.board), isNull(schema.jobs.closedAt)));
    const gone = known.filter((k) => k.externalId && !live.has(k.externalId)).map((k) => k.jobId);
    if (gone.length && list.length) await db.update(schema.jobs).set({ closedAt: new Date() }).where(inArray(schema.jobs.id, gone));
    await db.update(schema.watchedCompanies).set({ lastCheckedAt: new Date(), lastError: null }).where(eq(schema.watchedCompanies.id, w.id));
    return { newJobIds, closed: gone.length };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    await db.update(schema.watchedCompanies).set({ lastCheckedAt: new Date(), lastError: error }).where(eq(schema.watchedCompanies.id, w.id));
    return { newJobIds: [], error };
  }
}
