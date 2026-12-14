/**
 * An HTML email template for Kit in the site's look. Pure: the Kit settings
 * panel turns the published Parabola theme into an `EmailLook` and calls
 * this, and the tests call it with invented looks.
 *
 * Email clients drop `<style>` blocks, web fonts and most of CSS, so the
 * template is the old way: nested tables, every style inline, no external
 * files, font stacks that end in faces every inbox has.
 *
 * Kit fills its Liquid tags when it sends: `{{ message_content }}` is the
 * email itself, `{{ unsubscribe_url }}` the reader's own link and
 * `{{ address }}` the sender's postal address from the Kit account. A
 * template without them is refused (Kit's "Troubleshooting HTML email
 * templates").
 */

export const KIT_TAGS = {
  content: "{{ message_content }}",
  unsubscribe: "{{ unsubscribe_url }}",
  address: "{{ address }}",
} as const;

/** Gmail clips mail over about 100 KB, hiding the unsubscribe link with the rest. */
export const EMAIL_TEMPLATE_MAX_BYTES = 100 * 1024;

export type EmailLook = {
  siteName: string;
  /** The site's address, for the name at the top; none leaves it plain text. */
  siteUrl?: string;
  colours: {
    /** Around the email. */
    page: string;
    /** The email's own panel. */
    card: string;
    text: string;
    muted: string;
    border: string;
    /** Links and the primary button. */
    button: string;
    onButton: string;
  };
  fonts: {
    /** CSS font-family stacks, email-safe faces last. */
    heading: string;
    body: string;
  };
  /** Body text size and line height, px. */
  text: { size: number; lineHeight: number };
  /** The heading face's weight. */
  headingWeight: number;
  /** Corners, px: the card's and the buttons'. */
  radius: { card: number; button: number };
  button: {
    fill: "solid" | "gradient" | "none";
    /** For a gradient: top and bottom colours. */
    gradient?: [string, string];
    /** An outline, as a CSS border value, or none. */
    border?: string;
  };
};

const SERIF_FALLBACK = "Georgia, 'Times New Roman', Times, serif";
const SANS_FALLBACK = "Helvetica, Arial, sans-serif";
const MONO_FALLBACK = "'Courier New', Courier, monospace";

/**
 * A CSS font stack made safe for email: `var(…)` dropped (no custom
 * properties in mail), the theme's own face first (it shows where the
 * reader has it installed), then faces every inbox has, picked by what the
 * stack ends in.
 */
export function emailFontStack(family: string): string {
  const parts = splitStack(family.replace(/var\([^,()]*,\s*([^()]*)\)/g, "$1").replace(/var\([^()]*\)/g, ""));
  const generic = parts.map((p) => p.toLowerCase()).find((p) => ["serif", "sans-serif", "monospace", "system-ui"].includes(p));
  const fallback = generic === "serif" ? SERIF_FALLBACK : generic === "monospace" ? MONO_FALLBACK : SANS_FALLBACK;
  const own = parts.find((p) => !/^(system-ui|-apple-system|blinkmacsystemfont|serif|sans-serif|monospace|"?segoe ui"?)$/i.test(p.replace(/'/g, '"')));
  const name = own ? `'${own.replace(/^["']|["']$/g, "").replace(/['"\\<>;{}]/g, "")}'` : null;
  return name && !fallback.toLowerCase().includes(name.toLowerCase().replace(/'/g, "")) ? `${name}, ${fallback}` : fallback;
}

function splitStack(stack: string): string[] {
  return stack
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
}

const escapeHtml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** Only a 3- or 6-digit hex goes into a style; anything else falls back. */
const hex = (value: string | undefined, fallback: string) => (value && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(value) ? value : fallback);

/** Inline style text from a map, quotes made safe for the attribute. */
const style = (rules: Record<string, string | number | undefined>) =>
  Object.entries(rules)
    .filter(([, v]) => v !== undefined && v !== "")
    .map(([k, v]) => `${k}:${String(v).replace(/"/g, "'")}`)
    .join(";");

/** The whole template, ready to paste into Kit's HTML template editor. */
export function kitEmailTemplate(look: EmailLook): string {
  const c = {
    page: hex(look.colours.page, "#F4F4F4"),
    card: hex(look.colours.card, "#FFFFFF"),
    text: hex(look.colours.text, "#111111"),
    muted: hex(look.colours.muted, "#666666"),
    border: hex(look.colours.border, "#E5E5E5"),
    button: hex(look.colours.button, "#111111"),
    onButton: hex(look.colours.onButton, "#FFFFFF"),
  };
  const body = emailFontStack(look.fonts.body);
  const heading = emailFontStack(look.fonts.heading);
  const size = clamp(look.text.size, 12, 24);
  const leading = clamp(look.text.lineHeight, size, size * 2);
  const name = escapeHtml(look.siteName.trim() || "Newsletter");
  const url = look.siteUrl && /^https?:\/\/[^\s"'<>]+$/.test(look.siteUrl) ? escapeHtml(look.siteUrl) : null;
  const cardRadius = clamp(look.radius.card, 0, 32);
  const buttonRadius = clamp(look.radius.button, 0, 9999);

  const solid = look.button.fill !== "none";
  const [top, bottom] = look.button.gradient ? [hex(look.button.gradient[0], c.button), hex(look.button.gradient[1], c.button)] : [c.button, c.button];
  const buttonStyle = style({
    display: "inline-block",
    "background-color": solid ? c.button : "transparent",
    "background-image": look.button.fill === "gradient" ? `linear-gradient(to bottom, ${top}, ${bottom})` : undefined,
    color: solid ? c.onButton : c.button,
    border: look.button.border && /^[\w\s.#]+$/.test(look.button.border) ? look.button.border : solid ? undefined : `2px solid ${c.button}`,
    "border-radius": `${Math.min(buttonRadius, 999)}px`,
    "font-family": body,
    "font-size": `${size}px`,
    "font-weight": 600,
    "line-height": "1.2",
    "text-decoration": "none",
    padding: "12px 22px",
  });

  const nameLine = url
    ? `<a href="${url}" style="${style({ color: c.text, "text-decoration": "none" })}">${name}</a>`
    : name;

  // Kit's editor puts its own markup into {{ message_content }}: these rules
  // reach it only where an inbox keeps a <style> block, so the inline styles on
  // the wrapping cell carry the look everywhere else.
  const contentCss = [
    `.kit-content p{margin:0 0 ${Math.round(leading * 0.8)}px}`,
    `.kit-content a{color:${c.button}}`,
    `.kit-content h1,.kit-content h2,.kit-content h3{font-family:${heading};font-weight:${clamp(look.headingWeight, 100, 900)};color:${c.text};margin:0 0 12px}`,
    `.kit-content img{max-width:100%;height:auto}`,
    // Kit's editor marks a button with `email-button`, on the link itself or on a
    // wrapper around it, and styles it inline: only `!important` wins over that.
    `.kit-content a.email-button,.kit-content .email-button a{${important(buttonStyle)}}`,
    `.kit-content table.email-button,.kit-content td.email-button,.kit-content div.email-button,.kit-content p.email-button{background:transparent !important;background-image:none !important;border:0 !important;padding:0 !important}`,
  ].join("");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<title>${name}</title>
<style>${contentCss}</style>
</head>
<body style="${style({ margin: 0, padding: 0, "background-color": c.page })}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${c.page}" style="${style({ "background-color": c.page })}">
<tr>
<td align="center" style="${style({ padding: "32px 16px" })}">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="${style({ width: "100%", "max-width": "600px" })}">
<tr>
<td style="${style({ padding: "0 8px 20px", "font-family": heading, "font-size": "20px", "font-weight": clamp(look.headingWeight, 100, 900), "line-height": "1.2", color: c.text })}">${nameLine}</td>
</tr>
<tr>
<td class="kit-content" bgcolor="${c.card}" style="${style({
    "background-color": c.card,
    border: `1px solid ${c.border}`,
    "border-radius": `${cardRadius}px`,
    padding: "32px",
    "font-family": body,
    "font-size": `${size}px`,
    "line-height": `${leading}px`,
    color: c.text,
  })}">
${KIT_TAGS.content}
</td>
</tr>
<tr>
<td align="center" style="${style({ padding: "24px 8px 0", "font-family": body, "font-size": "13px", "line-height": "20px", color: c.muted })}">
<p style="${style({ margin: "0 0 8px" })}">${KIT_TAGS.address}</p>
<p style="${style({ margin: 0 })}">You signed up at ${nameLine.replace(`color:${c.text}`, `color:${c.muted}`)}. <a href="${KIT_TAGS.unsubscribe}" style="${style({ color: c.muted, "text-decoration": "underline" })}">Unsubscribe</a></p>
</td>
</tr>
</table>
</td>
</tr>
</table>
</body>
</html>
`;
}

/** The same declarations, each marked `!important`. */
const important = (declarations: string) =>
  declarations
    .split(";")
    .filter(Boolean)
    .map((d) => `${d} !important`)
    .join(";");

function clamp(n: number, min: number, max: number): number {
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : min;
}

/**
 * What a template is missing for Kit and for inboxes: Kit's tags, inline
 * styles only (no linked stylesheet), and the size. Empty when it's fine.
 */
export function emailTemplateProblems(html: string): string[] {
  const problems: string[] = [];
  for (const tag of Object.values(KIT_TAGS)) if (!html.includes(tag)) problems.push(`Missing Kit's ${tag}`);
  if (/<link\b[^>]*stylesheet/i.test(html) || /@import/i.test(html)) problems.push("Links an external stylesheet");
  if (/<script\b/i.test(html)) problems.push("Has a script");
  const bytes = new TextEncoder().encode(html).length;
  if (bytes > EMAIL_TEMPLATE_MAX_BYTES) problems.push(`Is ${Math.round(bytes / 1024)} KB, over ${EMAIL_TEMPLATE_MAX_BYTES / 1024} KB`);
  return problems;
}
