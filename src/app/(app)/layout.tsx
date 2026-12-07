import { and, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { CommandPalette } from "@/components/command";
import { LiveProvider } from "@/components/live";
import { MobileTabs, Sidebar, TopBar } from "@/components/shell";
import { requireUser } from "@/server/auth";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const db = await getDb();
  const [unread, review] = await Promise.all([
    db.select({ id: schema.notifications.id }).from(schema.notifications).where(and(eq(schema.notifications.userId, user.id), isNull(schema.notifications.readAt))),
    db.select({ id: schema.signals.id }).from(schema.signals).where(and(eq(schema.signals.userId, user.id), eq(schema.signals.status, "needs_review"))),
  ]);

  return (
    <LiveProvider initial={{ unread: unread.length, needsReview: review.length }}>
      <div className="app-bg min-h-full">
        <Sidebar userName={user.name} userEmail={user.email} paused={user.huntPaused} />
        <div className="md:pl-64">
          <TopBar userName={user.name} />
          <main className="mx-auto max-w-7xl px-4 pb-28 pt-6 md:px-8 md:pb-14 md:pt-8">{children}</main>
        </div>
        <MobileTabs />
        <CommandPalette />
      </div>
    </LiveProvider>
  );
}
