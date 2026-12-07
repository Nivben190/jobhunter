import { and, desc, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getDb, schema } from "@/db";
import { Bell, MobileTabs, Sidebar } from "@/components/shell";
import { requireUser } from "@/server/auth";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const db = await getDb();
  const items = await db.select().from(schema.notifications).where(eq(schema.notifications.userId, user.id)).orderBy(desc(schema.notifications.createdAt)).limit(20);

  async function markRead() {
    "use server";
    const u = await requireUser();
    const d = await getDb();
    await d.update(schema.notifications).set({ readAt: new Date() }).where(and(eq(schema.notifications.userId, u.id), isNull(schema.notifications.readAt)));
    revalidatePath("/", "layout");
  }

  return (
    <div className="min-h-full">
      <Sidebar userName={user.name} paused={user.huntPaused} />
      <div className="md:pl-60">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-end gap-2 border-b border-zinc-200 bg-zinc-50/80 px-4 backdrop-blur md:px-8 dark:border-zinc-800 dark:bg-zinc-950/80">
          <span className="mr-auto font-semibold md:hidden">Job Hunt</span>
          <Bell
            unread={items.filter((n) => !n.readAt).length}
            markRead={markRead}
            items={items.map((n) => ({ id: n.id, title: n.title, body: n.body, url: n.url, createdAt: n.createdAt.toISOString(), read: !!n.readAt }))}
          />
        </header>
        <main className="mx-auto max-w-6xl px-4 pb-24 pt-6 md:px-8 md:pb-12">{children}</main>
      </div>
      <MobileTabs />
    </div>
  );
}
