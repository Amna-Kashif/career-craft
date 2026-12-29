import Link from "next/link";
import { Fragment, type ReactNode } from "react";

/**
 * Minimal, safe markdown for coach replies. Everything is rendered as React text nodes
 * (no HTML injection). Supported: paragraphs, "-" / "*" bullet lists, numbered lists,
 * **bold**, and [label](/internal/path) links. A link is only rendered as a link when its
 * href is a same-site path starting with a single "/"; anything else stays plain text.
 */

const INLINE = /\*\*([^*\n]+)\*\*|\[([^\]\n]+)\]\(([^)\s]+)\)/g;

export function isInternalHref(href: string) {
  return /^\/(?![/\\])[^\s\\]*$/.test(href);
}

function renderInline(text: string, keyPrefix: string, allowBold = true): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let n = 0;
  for (const m of text.matchAll(INLINE)) {
    const start = m.index ?? 0;
    if (start > last) out.push(text.slice(last, start));
    const key = `${keyPrefix}-${n++}`;
    if (m[1] !== undefined) {
      out.push(allowBold ? <strong key={key}>{renderInline(m[1], key, false)}</strong> : m[0]);
    } else if (isInternalHref(m[3])) {
      out.push(
        <Link key={key} href={m[3]}>
          {m[2]}
        </Link>,
      );
    } else {
      out.push(`${m[2]} (${m[3]})`);
    }
    last = start + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

type Block = { kind: "p"; lines: string[] } | { kind: "ul" | "ol"; items: string[] };

const BULLET = /^\s*[-*•]\s+(.*)$/;
const NUMBERED = /^\s*\d{1,2}[.)]\s+(.*)$/;

function parseBlocks(source: string): Block[] {
  const blocks: Block[] = [];
  let current: Block | null = null;
  const push = () => {
    if (current) blocks.push(current);
    current = null;
  };
  for (const raw of source.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trimEnd();
    if (!line.trim()) {
      push();
      continue;
    }
    const bullet = BULLET.exec(line);
    const numbered = bullet ? null : NUMBERED.exec(line);
    if (bullet || numbered) {
      const kind = bullet ? "ul" : "ol";
      const item = (bullet ?? numbered)![1];
      if (current && current.kind === kind) (current as { items: string[] }).items.push(item);
      else {
        push();
        current = { kind, items: [item] };
      }
      continue;
    }
    // Headings are shown as emphasised paragraphs; the coach's replies are short.
    const heading = /^#{1,6}\s+(.*)$/.exec(line);
    if (heading) {
      push();
      blocks.push({ kind: "p", lines: [`**${heading[1].replace(/\*\*/g, "")}**`] });
      continue;
    }
    if (current && current.kind === "p") (current as { lines: string[] }).lines.push(line.trim());
    else if (current && /^\s{2,}\S/.test(raw)) {
      // Indented continuation of the previous list item.
      const items = (current as { items: string[] }).items;
      items[items.length - 1] += ` ${line.trim()}`;
    } else {
      push();
      current = { kind: "p", lines: [line.trim()] };
    }
  }
  push();
  return blocks;
}

export function CoachMarkdown({ text }: { text: string }) {
  const blocks = parseBlocks(text);
  return (
    <div className="prose-coach text-sm leading-relaxed break-words">
      {blocks.map((b, i) => {
        if (b.kind === "p") {
          return (
            <p key={i}>
              {b.lines.map((line, j) => (
                <Fragment key={j}>
                  {j > 0 && <br />}
                  {renderInline(line, `${i}-${j}`)}
                </Fragment>
              ))}
            </p>
          );
        }
        const List = b.kind;
        return (
          <List key={i}>
            {b.items.map((item, j) => (
              <li key={j}>{renderInline(item, `${i}-${j}`)}</li>
            ))}
          </List>
        );
      })}
    </div>
  );
}
