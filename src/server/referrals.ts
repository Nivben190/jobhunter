/** Referral Request draft (template; no AI quota spent). */
export function referralDraft(r: { contactName: string; company: string; jobTitle: string; jobUrl: string | null; userName: string }) {
  const first = r.contactName.split(" ")[0];
  return `Hi ${first},

I hope you're well! I saw that ${r.company} is hiring a ${r.jobTitle}${r.jobUrl ? ` (${r.jobUrl})` : ""} and I think it's a strong fit for my background.

Would you be open to referring me, or telling me a bit about the team? Happy to send my CV and a short summary to make it easy.

Thanks a lot,
${r.userName}`;
}
