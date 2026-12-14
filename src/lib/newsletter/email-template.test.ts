import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { EMAIL_TEMPLATE_MAX_BYTES, KIT_TAGS, emailFontStack, emailTemplateProblems, kitEmailTemplate, type EmailLook } from "./email-template";

const look = (overrides: Partial<EmailLook> = {}): EmailLook => ({
  siteName: "Invented Studio",
  siteUrl: "https://invented.test",
  colours: { page: "#F6F0E6", card: "#FFFFFF", text: "#1A1A1A", muted: "#6B6B6B", border: "#E2DCD2", button: "#2F5D3A", onButton: "#FFFFFF" },
  fonts: { heading: 'var(--ds-font-geist-serif, "Geist Serif"), Georgia, serif', body: '"Inter", system-ui, -apple-system, "Segoe UI", sans-serif' },
  text: { size: 16, lineHeight: 24 },
  headingWeight: 500,
  radius: { card: 16, button: 9999 },
  button: { fill: "solid" },
  ...overrides,
});

describe("kitEmailTemplate", () => {
  it("carries every tag Kit needs and passes the email check", () => {
    const html = kitEmailTemplate(look());
    for (const tag of Object.values(KIT_TAGS)) assert.ok(html.includes(tag), tag);
    assert.match(html, new RegExp(`href="${KIT_TAGS.unsubscribe.replace(/[{}]/g, "\\$&")}"`));
    assert.deepEqual(emailTemplateProblems(html), []);
    assert.ok(new TextEncoder().encode(html).length < EMAIL_TEMPLATE_MAX_BYTES);
  });

  it("wears the look: colours, fonts and corners inline, no custom properties", () => {
    const html = kitEmailTemplate(look());
    assert.match(html, /background-color:#F6F0E6/);
    assert.match(html, /background-color:#2F5D3A/);
    assert.match(html, /border-radius:16px/);
    assert.match(html, /font-family:'Geist Serif', Georgia/);
    assert.doesNotMatch(html, /var\(/);
    assert.doesNotMatch(html, /<link/);
  });

  it("changes with the theme", () => {
    const other = kitEmailTemplate(look({ colours: { ...look().colours, button: "#C0392B", page: "#101010" }, radius: { card: 0, button: 0 }, button: { fill: "none" } }));
    assert.match(other, /background-color:#101010/);
    assert.match(other, /border:2px solid #C0392B/);
    assert.notEqual(other, kitEmailTemplate(look()));
  });

  it("styles Kit's own button markup, on the link or a wrapper, over Kit's inline styles", () => {
    const html = kitEmailTemplate(look());
    const css = html.match(/<style>([\s\S]*?)<\/style>/)?.[1] ?? "";
    const rule = css.match(/\.kit-content a\.email-button,\.kit-content \.email-button a\{([^}]*)\}/);
    assert.ok(rule, "a rule for <a class=\"email-button\"> and for a link inside a wrapper with that class");
    assert.match(rule[1], /background-color:#2F5D3A !important/);
    assert.match(rule[1], /color:#FFFFFF !important/);
    assert.match(rule[1], /border-radius:999px !important/);
    assert.ok(rule[1].split(";").every((d) => d.endsWith("!important")), "every declaration wins over Kit's inline style");
    assert.match(css, /td\.email-button[^{]*\{background:transparent !important/);
    assert.doesNotMatch(css, /\.btn\b/);
  });

  it("escapes the site name and refuses values that could break out of a style", () => {
    const html = kitEmailTemplate(look({ siteName: '<b>"Hi"</b>', siteUrl: 'javascript:alert(1)', colours: { ...look().colours, text: 'red;" onload="x' } }));
    assert.match(html, /&lt;b&gt;&quot;Hi&quot;&lt;\/b&gt;/);
    assert.doesNotMatch(html, /javascript:/);
    assert.doesNotMatch(html, /onload/);
  });
});

describe("emailFontStack", () => {
  it("keeps the theme's face and ends in faces every inbox has", () => {
    assert.equal(emailFontStack('"Inter", system-ui, sans-serif'), "'Inter', Helvetica, Arial, sans-serif");
    assert.equal(emailFontStack('var(--ds-font-geist-serif, "Geist Serif"), Georgia, serif'), "'Geist Serif', Georgia, 'Times New Roman', Times, serif");
    assert.equal(emailFontStack('system-ui, -apple-system, "Segoe UI", sans-serif'), "Helvetica, Arial, sans-serif");
  });
});

describe("emailTemplateProblems", () => {
  it("names what's missing", () => {
    const problems = emailTemplateProblems('<link rel="stylesheet" href="x.css">');
    assert.ok(problems.some((p) => p.includes("message_content")));
    assert.ok(problems.some((p) => p.includes("stylesheet")));
  });
});
