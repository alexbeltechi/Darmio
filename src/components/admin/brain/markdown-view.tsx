import * as React from "react";
import { marked, type Token, type Tokens } from "marked";

/**
 * Markdown as React elements, built from marked's tokens, never from an HTML
 * string: raw HTML in the file is shown as plain text, and a link keeps its
 * address only when it's http(s) or mailto.
 */

function safeHref(href: string): string | null {
  return /^(https?:|mailto:)/i.test(href) ? href : null;
}

function inline(tokens: Token[] | undefined): React.ReactNode[] {
  return (tokens ?? []).map((t, i) => {
    switch (t.type) {
      case "strong":
        return <strong key={i}>{inline((t as Tokens.Strong).tokens)}</strong>;
      case "em":
        return <em key={i}>{inline((t as Tokens.Em).tokens)}</em>;
      case "codespan":
        return <code key={i} className="rounded-ds-sm bg-ds-surface-subtle px-1 text-small">{(t as Tokens.Codespan).text}</code>;
      case "br":
        return <br key={i} />;
      case "del":
        return <del key={i}>{inline((t as Tokens.Del).tokens)}</del>;
      case "link": {
        const link = t as Tokens.Link;
        const href = safeHref(link.href);
        return href ? (
          <a key={i} href={href} target="_blank" rel="noreferrer" className="underline">{inline(link.tokens)}</a>
        ) : (
          <span key={i}>{inline(link.tokens)}</span>
        );
      }
      case "escape":
        return <React.Fragment key={i}>{(t as Tokens.Escape).text}</React.Fragment>;
      case "checkbox":
        return <span key={i}>{(t as { checked: boolean }).checked ? "☑ " : "☐ "}</span>;
      case "text": {
        const text = t as Tokens.Text;
        return <React.Fragment key={i}>{text.tokens ? inline(text.tokens) : text.text}</React.Fragment>;
      }
      default:
        return <React.Fragment key={i}>{"raw" in t ? (t as { raw: string }).raw : ""}</React.Fragment>;
    }
  });
}

function blocks(tokens: Token[]): React.ReactNode[] {
  return tokens.map((t, i) => {
    switch (t.type) {
      case "heading": {
        const h = t as Tokens.Heading;
        return h.depth <= 2 ? (
          <h3 key={i} className="text-h3 text-ds-fg">{inline(h.tokens)}</h3>
        ) : (
          <h4 key={i} className="text-p font-medium text-ds-fg">{inline(h.tokens)}</h4>
        );
      }
      case "table": {
        const table = t as Tokens.Table;
        return (
          <div key={i} className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-small text-ds-fg">
              <thead>
                <tr>
                  {table.header.map((c, j) => (
                    <th key={j} className="border-b border-ds-border px-ds-8 py-ds-4 font-medium">{inline(c.tokens)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {table.rows.map((row, r) => (
                  <tr key={r}>
                    {row.map((c, j) => (
                      <td key={j} className="border-b border-ds-border px-ds-8 py-ds-4 align-top">{inline(c.tokens)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      }
      case "paragraph":
        return <p key={i} className="text-p text-ds-fg">{inline((t as Tokens.Paragraph).tokens)}</p>;
      case "text":
        return <p key={i} className="text-p text-ds-fg">{inline([t])}</p>;
      case "list": {
        const list = t as Tokens.List;
        const items = list.items.map((item, j) => {
          // A task item keeps its box on the same line as its text.
          const box = item.tokens.find((x) => x.type === "checkbox") as { checked: boolean } | undefined;
          const rest = item.tokens.filter((x) => x.type !== "checkbox");
          const first = rest[0];
          const lead = box && first?.type === "text" ? inline([first]) : null;
          return (
            <li key={j}>
              {box && <span>{box.checked ? "☑ " : "☐ "}</span>}
              {lead ?? null}
              {blocks(lead ? rest.slice(1) : rest)}
            </li>
          );
        });
        return list.ordered ? (
          <ol key={i} className="list-decimal pl-5 text-p text-ds-fg">{items}</ol>
        ) : (
          <ul key={i} className="list-disc pl-5 text-p text-ds-fg">{items}</ul>
        );
      }
      case "blockquote":
        return (
          <blockquote key={i} className="border-l border-ds-border pl-4 text-ds-fg-muted">
            {blocks((t as Tokens.Blockquote).tokens)}
          </blockquote>
        );
      case "code":
        return (
          <pre key={i} className="overflow-x-auto rounded-ds-sm bg-ds-surface-subtle p-3 text-small">
            <code>{(t as Tokens.Code).text}</code>
          </pre>
        );
      case "hr":
        return <hr key={i} className="border-ds-border" />;
      case "space":
        return null;
      default:
        return <p key={i} className="whitespace-pre-wrap text-p text-ds-fg">{(t as { raw: string }).raw}</p>;
    }
  });
}

export function MarkdownView({ source }: { source: string }) {
  return <div className="flex flex-col gap-ds-16">{blocks(marked.lexer(source))}</div>;
}
