"use client";

/**
 * An approved carousel's slides as PNG files, drawn in the browser at 1080
 * wide by the same Social rules the editor shows (frame, edge, type sizes,
 * text on pictures, alignment, signature), named in order, with the caption
 * beside them as a text file.
 *
 * Drawn on a canvas rather than copied from the page, so the files don't
 * depend on the screen's size. The theme's colours and fonts are read from
 * the theme scope the editor puts on the page, in the mode asked for (light
 * or dark), not the admin's own. On a phone the files go to the share sheet,
 * so they land in Photos; elsewhere they download.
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
import { emphasisWords, lineText, wordText, type EmphasisWord } from "./emphasis";

type Look = { bg: string; fg: string; muted: string; heading: string; body: string; headingWeight: string; bodyWeight: string };

function readLook(mode: "light" | "dark"): Look {
  const probe = document.createElement("div");
  probe.className = DS_THEME_SCOPE;
  probe.dataset.dsMode = mode;
  probe.style.display = "none";
  document.body.appendChild(probe);
  const css = getComputedStyle(probe);
  const v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  const look = {
    bg: v("--ds-bg", "white"),
    fg: v("--ds-fg", "black"),
    muted: v("--ds-fg-muted", "gray"),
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

type Line = EmphasisWord[];

function wrapLines(ctx: CanvasRenderingContext2D, text: string, two: boolean, max: number): Line[] {
  const out: Line[] = [];
  for (const para of text.split("\n")) {
    const words = emphasisWords(para, two);
    let line: Line = [];
    for (const word of words) {
      const next = [...line, word];
      if (line.length && ctx.measureText(lineText(next)).width > max) {
        out.push(line);
        line = [word];
      } else line = next;
    }
    if (line.length) out.push(line);
  }
  return out;
}

type Block = { lines: Line[]; size: number; leading: number; font: string; mode: "box" | "bands" | "plain" | "shadow" };

async function drawSlide(s: DsSocial, look: Look, mode: "light" | "dark", slide: CarouselSlideView, index: number, count: number, name: string): Promise<Blob> {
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
  // As the preview draws it: text on a picture is held to 82% of the room, on a plain colour it has all of it.
  const maxText = (W - edge * 2) * (picture ? 0.82 : 1);
  const fontFor = (name: keyof typeof DS_SOCIAL_TYPE) => {
    const t = DS_SOCIAL_TYPE[name];
    const heading = t.heading && s.fonts === "two";
    return `${heading ? look.headingWeight : look.bodyWeight} ${t.size}px ${heading ? look.heading : look.body}`;
  };
  const onPicture = (statement: boolean): Block["mode"] =>
    s.text === "boxed" || (s.text === "mixed" && !statement) ? "box" : s.text === "wrapped" ? "bands" : s.text === "shadow" ? "shadow" : "plain";

  const blocks: Block[] = [];
  const add = (text: string, type: keyof typeof DS_SOCIAL_TYPE, mode: Block["mode"]) => {
    const t = DS_SOCIAL_TYPE[type];
    ctx.font = fontFor(type);
    const lines = wrapLines(ctx, text.trim(), s.tone === "two", maxText);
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
  // Text straight on a picture takes the light one of the pair: the page colour in light, the text colour in dark.
  const textOnPicture = mode === "dark" ? look.fg : look.bg;
  const radius = s.corners === "rounded" ? gap : 0;

  for (const b of blocks) {
    ctx.font = b.font;
    ctx.textBaseline = "middle";
    const lineH = b.size * b.leading;
    const widths = b.lines.map((l) => ctx.measureText(lineText(l)).width);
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
      const straight = picture && (b.mode === "plain" || b.mode === "shadow");
      const plainColour = straight ? textOnPicture : look.fg;
      const space = ctx.measureText(" ").width;
      let wx = x;
      for (const word of line) {
        // Each word's runs sit flush against each other; only words get a space between them.
        let rx = wx;
        for (const run of word) {
          ctx.fillStyle = plainColour;
          if (run.loud) {
            ctx.fillStyle = look.muted;
            // On a picture, kept light enough to read, as the editor draws it (ignored where the browser can't).
            if (straight) ctx.fillStyle = `oklch(from ${look.muted} max(l, 0.82) c h)`;
          }
          ctx.fillText(run.text, rx, ly + lineH / 2);
          rx += ctx.measureText(run.text).width;
        }
        wx += ctx.measureText(wordText(word)).width + space;
      }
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
  mode,
  name,
  title,
  caption,
  slides,
}: {
  theme: DsThemeConfig;
  mode: "light" | "dark";
  name: string;
  title: string;
  caption: string;
  slides: CarouselSlideView[];
}) {
  const look = readLook(mode);
  const base = slugify(title) || "carousel";
  const files: File[] = [];
  for (const [i, slide] of slides.entries()) {
    const blob = await drawSlide(theme.social, look, mode, slide, i, slides.length, name);
    files.push(new File([blob], `${base}-${String(i + 1).padStart(2, "0")}.png`, { type: "image/png" }));
  }

  // A phone: the share sheet (save to Photos, or straight to an app), with the caption as its text.
  const phone = window.matchMedia?.("(pointer: coarse)").matches;
  if (phone && navigator.canShare?.({ files })) {
    try {
      await navigator.share({ files, text: caption.trim() || undefined, title: title || undefined });
      return;
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      // Anything else: fall back to downloading.
    }
  }
  for (const file of files) download(file, file.name);
  if (caption.trim()) download(new Blob([caption], { type: "text/plain" }), `${base}-caption.txt`);
}
