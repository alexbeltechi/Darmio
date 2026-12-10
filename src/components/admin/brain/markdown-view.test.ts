import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { MarkdownView } from "./markdown-view";

const html = (s: string) => renderToStaticMarkup(createElement(MarkdownView, { source: s }));

describe("MarkdownView", () => {
  it("renders a table with inline formatting", () => {
    const out = html("| A | B |\n|---|---|\n| **x** | y |\n");
    assert.match(out, /<th[^>]*>A<\/th>/);
    assert.match(out, /<td[^>]*><strong>x<\/strong><\/td>/);
  });
  it("keeps task boxes inline and unescapes", () => {
    const out = html("- [x] done \\* ok\n- [ ] todo\n");
    assert.match(out, /☑ <\/span>done \* ok/);
    assert.match(out, /☐ <\/span>todo/);
  });
  it("never emits raw HTML", () => {
    assert.ok(!html("<script>alert(1)</script>").includes("<script>"));
  });
});
