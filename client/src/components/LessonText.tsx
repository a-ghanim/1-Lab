import type { ReactNode } from "react";

// Renders the small Markdown subset the lesson generator writes: subheadings (`## Title` or a
// line that is entirely `**Title**`), bulleted and numbered lists, **bold**, *italic* and `code`.
// Everything is rendered as React text, never as HTML. Unclosed markers (text still streaming
// in) are dropped instead of shown.

type Block =
  | { kind: "heading"; text: string }
  | { kind: "paragraph"; text: string }
  | { kind: "list"; ordered: boolean; items: string[] };

const HEADING_HASH = /^#{1,6}\s+(.+?)\s*#*$/;
const HEADING_BOLD = /^\*\*([^*].*?)\*\*:?$/;
const BULLET = /^\s*[-*•]\s+(.*)$/;
const NUMBERED = /^\s*\d+[.)]\s+(.*)$/;

function parseBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  let para: string[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;

  const flushPara = () => {
    if (para.length) blocks.push({ kind: "paragraph", text: para.join(" ") });
    para = [];
  };
  const flushList = () => {
    if (list) blocks.push({ kind: "list", ...list });
    list = null;
  };

  for (const raw of text.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trim();
    if (!line) {
      flushPara();
      flushList();
      continue;
    }
    const heading = line.match(HEADING_HASH) ?? line.match(HEADING_BOLD);
    if (heading) {
      flushPara();
      flushList();
      blocks.push({ kind: "heading", text: heading[1].replace(/:$/, "") });
      continue;
    }
    const bullet = line.match(BULLET);
    const numbered = bullet ? null : line.match(NUMBERED);
    if (bullet || numbered) {
      flushPara();
      const ordered = !!numbered;
      if (list && list.ordered !== ordered) flushList();
      if (!list) list = { ordered, items: [] };
      list.items.push((bullet ?? numbered)![1]);
      continue;
    }
    if (list) {
      // A wrapped line continues the last list item
      list.items[list.items.length - 1] += " " + line;
      continue;
    }
    para.push(line);
  }
  flushPara();
  flushList();
  return blocks;
}

const INLINE = /(\*\*[^*]+?\*\*|__[^_]+?__|`[^`]+?`|\*[^*\s][^*]*?\*|_[^_\s][^_]*?_)/g;

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let i = 0;
  for (const m of Array.from(text.matchAll(INLINE))) {
    const token = m[0];
    const start = m.index ?? 0;
    if (start > last) out.push(clean(text.slice(last, start)));
    const key = `${keyPrefix}-${i++}`;
    if (token.startsWith("**") || token.startsWith("__")) {
      out.push(<strong key={key} className="font-semibold text-foreground">{token.slice(2, -2)}</strong>);
    } else if (token.startsWith("`")) {
      out.push(<code key={key} className="px-1 py-0.5 bg-muted text-[0.9em]">{token.slice(1, -1)}</code>);
    } else {
      out.push(<em key={key}>{token.slice(1, -1)}</em>);
    }
    last = start + token.length;
  }
  if (last < text.length) out.push(clean(text.slice(last)));
  return out;
}

/** Drop stray emphasis markers left by unclosed or malformed Markdown. */
function clean(text: string): string {
  return text.replace(/\*\*|__/g, "").replace(/(^|\s)\*(?=\S)|(?<=\S)\*(?=\s|$)/g, "$1");
}

/**
 * Bold a short leading label ("Step 1 (Preparation):", "Diversification:") so lines that open
 * with one scan like a definition list.
 */
function withLeadIn(text: string, keyPrefix: string): ReactNode[] {
  const m = text.match(/^([^:*]{2,96}):\s+([\s\S]+)$/);
  if (!m || m[1].split(/\s+/).length > 12) return renderInline(text, keyPrefix);
  return [
    <strong key={`${keyPrefix}-lead`} className="font-semibold text-foreground">
      {m[1]}:
    </strong>,
    " ",
    ...renderInline(m[2], `${keyPrefix}-rest`),
  ];
}

export function LessonInline({ text, leadIn = false }: { text: string; leadIn?: boolean }) {
  return <>{leadIn ? withLeadIn(text, "i") : renderInline(text, "i")}</>;
}

/** Plain text for speech and exports. */
export function stripLessonMarkdown(text: string): string {
  return text
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\*\*|__|`/g, "")
    .replace(/(^|\s)[*_](\S)/g, "$1$2")
    .replace(/(\S)[*_](?=\s|$|[.,;:!?])/g, "$1")
    .replace(/^\s*[-*•]\s+/gm, "");
}

export function LessonText({
  text,
  leadIn = false,
  trailing,
  className = "",
}: {
  text: string;
  /** Bold short "Label:" openings on paragraphs and list items (worked examples, key points). */
  leadIn?: boolean;
  /** Appended inline after the last block, e.g. a typing cursor while the text streams in. */
  trailing?: ReactNode;
  className?: string;
}) {
  const blocks = parseBlocks(text);
  const inline = (s: string, key: string) => (leadIn ? withLeadIn(s, key) : renderInline(s, key));

  return (
    <div className={`[&>*+*]:mt-5 [&>h3+*]:mt-3 [&>*+h3]:mt-10 ${className}`}>
      {blocks.map((b, i) => {
        const tail = i === blocks.length - 1 ? trailing : null;
        if (b.kind === "heading") {
          return (
            <h3 key={i} className="text-[1.2rem] leading-snug font-semibold tracking-[-0.01em] text-foreground">
              {renderInline(b.text, `h${i}`)}
              {tail}
            </h3>
          );
        }
        if (b.kind === "list") {
          const Tag = b.ordered ? "ol" : "ul";
          return (
            <Tag key={i} className="space-y-2.5">
              {b.items.map((item, j) => (
                <li key={j} className="flex gap-3">
                  {b.ordered ? (
                    <span className="w-5 shrink-0 text-right tabular-nums text-muted-foreground">{j + 1}.</span>
                  ) : (
                    <span aria-hidden="true" className="w-1.5 h-1.5 mt-[0.72em] shrink-0 bg-foreground/60" />
                  )}
                  <span className="min-w-0">
                    {inline(item, `l${i}-${j}`)}
                    {j === b.items.length - 1 ? tail : null}
                  </span>
                </li>
              ))}
            </Tag>
          );
        }
        return (
          <p key={i}>
            {inline(b.text, `p${i}`)}
            {tail}
          </p>
        );
      })}
    </div>
  );
}
