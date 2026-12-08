import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import {
  ApplyKitBody, applyKitForPage, searchPages, ConnectionsBody, extensionUser, JobDetailBody, jobsMissingDetails, syncJobDetail, JobsBody, pairExtension, PortalBody, syncConnections, syncJobs, syncPortal, TrackBody, trackJob, unauthorized,
} from "@/server/extension";

export const maxDuration = 120;

export async function POST(req: NextRequest, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params;
  const json = await req.json().catch(() => ({}));

  if (action === "pair") {
    const p = z.object({ code: z.string().min(4), label: z.string().default("Chrome") }).safeParse(json);
    if (!p.success) return NextResponse.json({ error: "Bad request" }, { status: 400 });
    const token = await pairExtension(p.data.code, p.data.label);
    return token ? NextResponse.json({ token }) : NextResponse.json({ error: "Code is invalid or expired" }, { status: 400 });
  }

  const auth = await extensionUser(req);
  if (!auth) return unauthorized();

  try {
    if (action === "ping") return NextResponse.json({ ok: true });
    if (action === "missing-details") return NextResponse.json(await jobsMissingDetails(auth.db, auth.userId));
    if (action === "track") return NextResponse.json(await trackJob(auth.db, auth.userId, TrackBody.parse(json)));
    if (action === "portal") return NextResponse.json(await syncPortal(auth.db, auth.userId, PortalBody.parse(json)));
    if (action === "job-detail") return NextResponse.json(await syncJobDetail(auth.db, auth.userId, JobDetailBody.parse(json)));
    if (action === "jobs") return NextResponse.json(await syncJobs(auth.db, auth.userId, JobsBody.parse(json), { score: true }));
    if (action === "apply-kit") return NextResponse.json(await applyKitForPage(auth.db, auth.userId, ApplyKitBody.parse(json)));
    if (action === "search-pages") return NextResponse.json(await searchPages(auth.db, auth.userId));
    if (action === "connections") return NextResponse.json(await syncConnections(auth.db, auth.userId, ConnectionsBody.parse(json)));
  } catch (e) {
    if (e instanceof z.ZodError) return NextResponse.json({ error: e.issues[0]?.message ?? "Invalid data" }, { status: 400 });
    throw e;
  }
  return NextResponse.json({ error: "Unknown action" }, { status: 404 });
}
