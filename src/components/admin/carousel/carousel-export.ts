"use client";

/**
 * An approved carousel's slides as PNG files, drawn in the browser at 1080
 * wide by the same Social rules the editor shows (frame, edge, type sizes,
 * text on pictures, alignment, signature), named in order, with the caption
 * beside them as a text file.
 *
 * Drawn on a canvas rather than copied from the page, so the files don't
 * depend on the screen's size. The theme's colours and fonts are read from
 * the theme scope the editor puts on the page.
 */

import {
  DS_SOCIAL_FRAMES,
  DS_SOCIAL_GAP,
  DS_SOCIAL_TYPE,
  DS_SOCIAL_WIDTH,
  DS_THEME_SCOPE,
  dsSocialEdge,
  type DsSocial,
  type DsThemeConfig,
} from "@beltechi/parabola";
import { slugify } from "@/lib/slug";
import type { CarouselSlideView } from "./carousel-slide";

type Look = { bg: string; fg: string; heading: string; body: string; headingWeight: string; bodyWeight: string };

function readLook(): Look {
  const probe = document.createElement("div");
  probe.className = DS_THEME_SCOPE;
  probe.style.display = "none";
  document.body.appendChild(probe);
  const css = getComputedStyle(probe);
  const v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  const look = {
    bg: v("--ds-bg", "white"),
    fg: v("--ds-fg", "black"),
    heading: v("--ds-family-heading", "serif"),
    body: v("--ds-family-body", "sans-serif"),
    headingWeight: v("--ds-weight-h1", "400"),
    bodyWeight: v("--ds-weight-p", "400"),
  };
  probe.remove();
  return look;
}

async function loadPicture(url: string): Promise<ImageBitmap> {
  // Fetched as a file so the canvas isn't marked as holding another site's picture.
  const res = await fetch(url);
  if (!res.ok) throw new Error(`A picture didn't load (${res.status})`);
  return createImageBitmap(await res.blob());
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, max: number): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(next).width > max) {
        out.push(line);
        line = word;
      } else line = next;
    }
    if (line) out.push(line);
  }
  return out;
}

type Block = { lines: string[]; size: number; leading: number; font: string; mode: "box" | "bands" | "plain" | "shadow" };

async function drawSlide(s: DsSocial, look: Look, slide: CarouselSlideView, index: number, count: number, name: string): Promise<Blob> {
  const W = DS_SOCIAL_WIDTH;
  const H = DS_SOCIAL_FRAMES[s.frame];
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser can't draw the slides");
  await document.fonts?.ready;

  const picture = slide.picture ? await loadPicture(slide.picture) : null;
  ctx.fillStyle = look.bg;
  ctx.fillRect(0, 0, W, H);
  if (picture) {
    const scale = Math.max(W / picture.width, H / picture.height);
    const w = picture.width * scale;
    const h = picture.height * scale;
    ctx.drawImage(picture, (W - w) / 2, (H - h) / 2, w, h);
  }

  const edge = dsSocialEdge(s);
  const gap = DS_SOCIAL_GAP;
  const maxText = (W - edge * 2) * 0.82;
  const fontFor = (name: keyof typeof DS_SOCIAL_TYPE) => {
    const t = DS_SOCIAL_TYPE[name];
    const heading = t.heading && s.fonts === "two";
    return `${heading ? look.headingWeight : look.bodyWeight} ${t.size}px ${heading ? look.heading : look.body}`;
  };
  const words = (text: string) => text.replace(/\*/g, "").trim();
  const onPicture = (statement: boolean): Block["mode"] =>
    s.text === "boxed" || (s.text === "mixed" && !statement) ? "box" : s.text === "wrapped" ? "bands" : s.text === "shadow" ? "shadow" : "plain";

  const blocks: Block[] = [];
  const add = (text: string, type: keyof typeof DS_SOCIAL_TYPE, mode: Block["mode"]) => {
    const t = DS_SOCIAL_TYPE[type];
    ctx.font = fontFor(type);
    const lines = wrapLines(ctx, words(text), maxText);
    if (lines.length) blocks.push({ lines, size: t.size, leading: t.leading, font: fontFor(type), mode });
  };
  if (picture) {
    add(slide.headline, "h2", onPicture(true));
    add(slide.line ?? "", "p", onPicture(false));
  } else {
    add(slide.headline, "h1", "plain");
    add(slide.line ?? "", "p", "plain");
  }

  const signed = s.signature === "every" || (s.signature === "ends" && (index === 0 || index === count - 1));
  const small = DS_SOCIAL_TYPE.small;
  const footH = signed && name ? small.size * small.leading + gap : 0;
  const pad = (b: Block) => (b.mode === "box" ? gap : b.mode === "bands" ? b.size * 0.24 : 0);
  const heightOf = (b: Block) => b.lines.length * b.size * b.leading + pad(b) * 2;
  const total = blocks.reduce((sum, b) => sum + heightOf(b), 0) + gap * Math.max(0, blocks.length - 1);
  const top = edge;
  const bottom = H - edge - footH;
  let y = picture ? bottom - total : s.align === "centre" ? top + (bottom - top - total) / 2 : top;

  const xFor = (width: number) => (s.align === "left" ? edge : s.align === "right" ? W - edge - width : (W - width) / 2);
  const textOnPicture = look.bg;
  const radius = s.corners === "rounded" ? gap : 0;

  for (const b of blocks) {
    ctx.font = b.font;
    ctx.textBaseline = "middle";
    const lineH = b.size * b.leading;
    const widths = b.lines.map((l) => ctx.measureText(l).width);
    const p = pad(b);
    if (b.mode === "box") {
      const w = Math.max(...widths) + p * 2;
      ctx.fillStyle = look.bg;
      ctx.beginPath();
      ctx.roundRect(xFor(w), y, w, heightOf(b), radius);
      ctx.fill();
    }
    b.lines.forEach((line, i) => {
      const ly = y + p + i * lineH;
      if (b.mode === "bands") {
        const w = widths[i] + gap * 2;
        ctx.fillStyle = look.bg;
        ctx.beginPath();
        ctx.roundRect(xFor(w), ly - p + (i ? p : 0), w, lineH + (i ? 0 : p) + (i === b.lines.length - 1 ? p : 0), radius);
        ctx.fill();
      }
      const inset = b.mode === "box" ? p : b.mode === "bands" ? gap : 0;
      const boxW = b.mode === "box" ? Math.max(...widths) + p * 2 : widths[i] + inset * 2;
      const x0 = xFor(boxW) + inset;
      const x = s.align === "left" || b.mode !== "box" ? x0 : s.align === "right" ? x0 + Math.max(...widths) - widths[i] : x0 + (Math.max(...widths) - widths[i]) / 2;
      ctx.save();
      if (b.mode === "shadow") {
        ctx.shadowColor = "rgb(0 0 0 / 0.4)";
        ctx.shadowOffsetY = 4.5;
        ctx.shadowBlur = 4.5;
      }
      ctx.fillStyle = picture && (b.mode === "plain" || b.mode === "shadow") ? textOnPicture : look.fg;
      ctx.fillText(line, x, ly + lineH / 2);
      ctx.restore();
    });
    y += heightOf(b) + gap;
  }

  if (signed && name) {
    ctx.font = fontFor("small");
    ctx.textBaseline = "bottom";
    ctx.fillStyle = picture ? textOnPicture : look.fg;
    const w = ctx.measureText(name).width;
    ctx.fillText(name, xFor(w), H - edge);
  }

  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("The slide couldn't be drawn"))), "image/png"));
}

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportCarouselPngs({
  theme,
  name,
  title,
  caption,
  slides,
}: {
  theme: DsThemeConfig;
  name: string;
  title: string;
  caption: string;
  slides: CarouselSlideView[];
}) {
  const look = readLook();
  const base = slugify(title) || "carousel";
  for (const [i, slide] of slides.entries()) {
    const blob = await drawSlide(theme.social, look, slide, i, slides.length, name);
    download(blob, `${base}-${String(i + 1).padStart(2, "0")}.png`);
  }
  if (caption.trim()) download(new Blob([caption], { type: "text/plain" }), `${base}-caption.txt`);
}
