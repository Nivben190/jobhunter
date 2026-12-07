/** Outgoing email (verification, invites, resets, Morning Digest). Resend free tier; console fallback for local dev. */
export async function sendEmail(to: string, subject: string, html: string): Promise<void> {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    console.log(`\n[email] To: ${to}\n[email] Subject: ${subject}\n[email] ${html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()}\n`);
    return;
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ from: process.env.EMAIL_FROM || "Job Hunt <onboarding@resend.dev>", to, subject, html }),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`);
}

export const appUrl = (path = "") => `${process.env.APP_URL || "http://localhost:3000"}${path}`;

export function emailLayout(title: string, body: string): string {
  return `<div style="font-family:system-ui,sans-serif;max-width:560px;margin:auto;padding:24px;color:#18181b">
<h2 style="margin:0 0 16px">${title}</h2>${body}
<p style="color:#71717a;font-size:12px;margin-top:32px">Job Hunt · personal job-search tracker</p></div>`;
}

export const button = (href: string, label: string) =>
  `<a href="${href}" style="display:inline-block;background:#4f46e5;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">${label}</a>`;
