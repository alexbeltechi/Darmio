"use client";

/**
 * To be replaced by Parabola's own slide part (`DsSocialSlide`, being made in
 * Parabola's repo): when Darmio takes that Parabola, this file goes and the
 * editor and the export draw with it instead.
 *
 * A carousel slide drawn by the theme's Social rules (Parabola's social.ts):
 * the frame's shape, the edge line, how text sits on a picture, the fonts,
 * the alignment and the signature. Nothing here is set per slide.
 *
 * Parabola's Theme board draws the same rules in `social-preview.tsx`, but
 * only as its own sample carousel: its Frame, text-on-picture and signature
 * parts aren't exported. Until Parabola has a slide part that takes any
 * picture and words, this is a local copy of those rules, kept as close to
 * the board as it can be so a carousel looks like the board's.
 *
 * Lengths in social.ts are given at 1080 wide; a frame is its own size
 * container, so each is drawn as a share of the frame's width (`len`).
 */

import * as React from "react";
import {
  DS_SOCIAL_FRAMES,
  DS_SOCIAL_GAP,
  DS_SOCIAL_TYPE,
  DS_SOCIAL_WIDTH,
  dsSocialEdge,
  type DsSocial,
} from "@beltechi/parabola";

const len = (n: number) => `${Math.round((n / DS_SOCIAL_WIDTH) * 100000) / 1000}cqw`;
const SHADOW = `0 ${len(4.5)} ${len(4.5)} rgb(0 0 0 / 0.4), 0 0 ${len(2)} rgb(0 0 0 / 0.4)`;
/** Text straight on a picture takes the light one of the theme's pair: the page colour in light, the text colour in dark. */
const ON_PICTURE_VARS = "[--ds-on-picture:var(--ds-bg)] dark:[--ds-on-picture:var(--ds-fg)]";
const PAGE_ON_PICTURE = "var(--ds-on-picture)";
const EMPHASIS = "var(--ds-fg-muted)";
const EMPHASIS_ON_PICTURE = "oklch(from var(--ds-fg-muted) max(l, 0.82) c h)";
const ACROSS = { left: "items-start text-left", centre: "items-center text-center", right: "items-end text-right" } as const;

type TypeName = keyof typeof DS_SOCIAL_TYPE;

function typeStyle(s: DsSocial, name: TypeName): React.CSSProperties {
  const t = DS_SOCIAL_TYPE[name];
  const heading = t.heading && s.fonts === "two";
  return {
    fontSize: len(t.size),
    lineHeight: t.leading,
    fontFamily: heading ? "var(--ds-family-heading)" : "var(--ds-family-body)",
    fontWeight: heading ? "var(--ds-weight-h1)" : "var(--ds-weight-p)",
    letterSpacing: 0,
    textWrap: "balance",
    whiteSpace: "pre-line",
    // A long word breaks anywhere, as in the PNG, instead of running out of the slide.
    overflowWrap: "anywhere",
  };
}

/** Words written `plain *loud*`: the starred part in Text secondary when the style is two-tone. */
function Said({ text, picture, two }: { text: string; picture?: boolean; two: boolean }) {
  if (!two) return <>{text.replace(/\*/g, "")}</>;
  return (
    <>
      {text.split(/\*([^*]+)\*/).map((part, i) =>
        i % 2 ? (
          <span key={i} style={{ color: picture ? EMPHASIS_ON_PICTURE : EMPHASIS }}>
            {part}
          </span>
        ) : (
          part
        ),
      )}
    </>
  );
}

/** A text box as wide as its longest line, not as wide as the room it had. */
function Hug({ dep, style, children }: { dep: string; style: React.CSSProperties; children: React.ReactNode }) {
  const box = React.useRef<HTMLSpanElement>(null);
  const words = React.useRef<HTMLSpanElement>(null);
  React.useLayoutEffect(() => {
    const b = box.current;
    const w = words.current;
    if (!b || !w) return;
    let live = true;
    const fit = () => {
      if (!live) return;
      b.style.width = "";
      const lines = [...w.getClientRects()];
      const outer = b.getBoundingClientRect();
      if (!lines.length || !outer.width) return;
      const scale = b.offsetWidth / outer.width;
      const longest = Math.max(...lines.map((r) => r.right)) - Math.min(...lines.map((r) => r.left));
      const css = getComputedStyle(b);
      b.style.width = `${Math.ceil(longest * scale + parseFloat(css.paddingLeft) + parseFloat(css.paddingRight)) + 1}px`;
    };
    fit();
    document.fonts?.ready.then(fit);
    const observer = new ResizeObserver(fit);
    if (b.parentElement) observer.observe(b.parentElement);
    return () => {
      live = false;
      observer.disconnect();
    };
  }, [dep, children]);
  return (
    <span ref={box} className="block w-fit max-w-[82%]" style={style}>
      <span ref={words}>{children}</span>
    </span>
  );
}

/** Text on a picture as the style sets it. `statement`: under Mixed, a title sits straight on the picture, a sentence in a box. */
function OnPicture({ s, as, statement, children }: { s: DsSocial; as: TypeName; statement?: boolean; children: React.ReactNode }) {
  const boxed = s.text === "boxed" || (s.text === "mixed" && !statement);
  const rounded = s.corners === "rounded" ? len(DS_SOCIAL_GAP) : 0;
  if (boxed) {
    return (
      <Hug
        dep={`${as} ${s.fonts} ${dsSocialEdge(s)} ${s.frame} ${s.align} ${s.tone}`}
        style={{ ...typeStyle(s, as), background: "var(--ds-bg)", color: "var(--ds-fg)", padding: len(DS_SOCIAL_GAP), borderRadius: rounded }}
      >
        {children}
      </Hug>
    );
  }
  if (s.text === "wrapped") {
    // A band behind each line, as wide as its words. (The board also rounds where bands of different widths meet.)
    return (
      <span className="block max-w-[82%]" style={typeStyle(s, as)}>
        <span
          style={{
            padding: `0.24em ${len(DS_SOCIAL_GAP)}`,
            background: "var(--ds-bg)",
            color: "var(--ds-fg)",
            borderRadius: rounded,
            boxDecorationBreak: "clone",
            WebkitBoxDecorationBreak: "clone",
          }}
        >
          {children}
        </span>
      </span>
    );
  }
  return (
    <span className="block max-w-[82%]" style={{ ...typeStyle(s, as), color: PAGE_ON_PICTURE, textShadow: s.text === "shadow" ? SHADOW : undefined }}>
      {children}
    </span>
  );
}

export type CarouselSlideView = {
  headline: string;
  line?: string;
  /** The picture's address, when the slide has one. */
  picture?: string;
  /** The picture's alt text from the Library. */
  alt?: string;
};

/**
 * One slide. `index` and `count` place it in its carousel, for the
 * signature; `name` is what it's signed with (the site's name).
 */
export function CarouselSlideFrame({
  social: s,
  slide,
  index,
  count,
  name,
  lazy = false,
}: {
  social: DsSocial;
  slide: CarouselSlideView;
  index: number;
  count: number;
  name: string;
  /** Load the picture only when it's near (a viewer's slides away from the one showing). */
  lazy?: boolean;
}) {
  const edge = len(dsSocialEdge(s));
  const across = ACROSS[s.align];
  const picture = Boolean(slide.picture);
  const two = s.tone === "two";
  const signed = s.signature === "every" || (s.signature === "ends" && (index === 0 || index === count - 1));
  // On a colour, a statement starts at the top, or sits in the middle when the style centres; on a picture it sits low.
  const anchor = picture ? "justify-end" : s.align === "centre" ? "justify-center" : "justify-start";

  return (
    <div
      className={`relative overflow-hidden ${ON_PICTURE_VARS}`}
      style={{
        containerType: "inline-size",
        aspectRatio: `${DS_SOCIAL_WIDTH} / ${DS_SOCIAL_FRAMES[s.frame]}`,
        background: picture ? "var(--ds-fg)" : "var(--ds-bg)",
        color: "var(--ds-fg)",
      }}
    >
      {slide.picture && (
        <img
          src={slide.picture}
          alt={slide.alt ?? ""}
          loading={lazy ? "lazy" : undefined}
          decoding="async"
          draggable={false}
          className="absolute inset-0 size-full object-cover"
        />
      )}
      <div className={`absolute flex flex-col ${across}`} style={{ inset: edge }}>
        <div className={`flex min-h-0 w-full flex-1 flex-col ${across} ${anchor}`} style={{ gap: len(DS_SOCIAL_GAP) }}>
          {picture ? (
            <>
              {slide.headline.trim() && (
                <OnPicture s={s} as="h2" statement>
                  <Said text={slide.headline} picture two={two} />
                </OnPicture>
              )}
              {slide.line?.trim() && (
                <OnPicture s={s} as="p">
                  <Said text={slide.line} picture two={two} />
                </OnPicture>
              )}
            </>
          ) : (
            <>
              {slide.headline.trim() && (
                <span className="block" style={typeStyle(s, "h1")}>
                  <Said text={slide.headline} two={two} />
                </span>
              )}
              {slide.line?.trim() && (
                <span className="block" style={typeStyle(s, "p")}>
                  <Said text={slide.line} two={two} />
                </span>
              )}
            </>
          )}
        </div>
        {signed && name && (
          <span
            className="block shrink-0"
            style={{
              ...typeStyle(s, "small"),
              color: picture ? PAGE_ON_PICTURE : undefined,
              paddingTop: len(DS_SOCIAL_GAP),
              textShadow: picture && s.text === "shadow" ? SHADOW : undefined,
            }}
          >
            {name}
          </span>
        )}
      </div>
    </div>
  );
}
