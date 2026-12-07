/** Tiny, safe Markdown renderer for AI output (headings, bullets, bold). No HTML passthrough. */
export function Markdown({ text }: { text: string }) {
  const lines = text.split("\n");
  const out: React.ReactNode[] = [];
  let list: string[] = [];
  const flush = () => {
    if (list.length) out.push(<ul key={out.length} className="my-1 list-disc space-y-0.5 pl-5">{list.map((l, i) => <li key={i}>{inline(l)}</li>)}</ul>);
    list = [];
  };
  for (const raw of lines) {
    const l = raw.trimEnd();
    const bullet = l.match(/^\s*(?:[-*]|\d+\.)\s+(.*)/);
    if (bullet) { list.push(bullet[1]); continue; }
    flush();
    const h = l.match(/^(#{1,4})\s+(.*)/);
    if (h) out.push(<h4 key={out.length} className="mt-3 font-semibold">{inline(h[2])}</h4>);
    else if (l.trim()) out.push(<p key={out.length} className="my-1">{inline(l)}</p>);
  }
  flush();
  return <div className="text-sm leading-relaxed">{out}</div>;
}

function inline(s: string): React.ReactNode[] {
  return s.split(/(\*\*[^*]+\*\*)/g).map((part, i) => (part.startsWith("**") && part.endsWith("**") ? <b key={i}>{part.slice(2, -2)}</b> : part));
}
