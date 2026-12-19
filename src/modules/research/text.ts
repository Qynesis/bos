/** Remarks and comments are plain text; line breaks count, "- " starts a bullet, **bold** is bold and addresses are links. */
export type TextBlock = { kind: "p" | "li"; text: string; /** An empty line came before it. */ gap: boolean };

export function textBlocks(text: string | null | undefined): TextBlock[] {
  const out: TextBlock[] = [];
  let gap = false;
  for (const raw of (text ?? "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) {
      gap = out.length > 0;
      continue;
    }
    const bullet = /^[-•*]\s+(.*)$/.exec(line);
    out.push(bullet ? { kind: "li", text: bullet[1], gap } : { kind: "p", text: line, gap });
    gap = false;
  }
  return out;
}

export type TextRunPart = { text: string; bold?: boolean; href?: string };

export function textRuns(line: string): TextRunPart[] {
  const out: TextRunPart[] = [];
  line.split(/\*\*(.+?)\*\*/g).forEach((chunk, i) => {
    const bold = i % 2 === 1;
    let at = 0;
    for (const m of chunk.matchAll(/https?:\/\/[^\s<>"]+/gi)) {
      // Punctuation at the end of a sentence isn't part of the address.
      const url = m[0].replace(/[.,;:!?)\]]+$/, "");
      if (m.index > at) out.push({ text: chunk.slice(at, m.index), bold });
      out.push({ text: url, bold, href: url });
      at = m.index + url.length;
    }
    if (at < chunk.length) out.push({ text: chunk.slice(at), bold });
  });
  return out;
}
