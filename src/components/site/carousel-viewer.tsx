"use client";

import * as React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { DS_SOCIAL_FRAMES, DS_SOCIAL_WIDTH, DsButton, type DsSocial } from "@beltechi/parabola";
import { CarouselSlideFrame } from "@/components/admin/carousel/carousel-slide";
import type { CarouselShow } from "@/lib/cms/carousel-show";

/** How far a swipe must go, as a share of the slide's width, to turn the slide. */
const TURN_AT = 0.18;

/**
 * A carousel on the site, one slide at a time at the frame's shape: swipe or
 * drag on touch and mouse, the arrows or a click on either side, and the
 * arrow keys once it has focus. Slides are drawn by the same slide part the
 * editor uses, by the website's theme; the caption sits under it.
 */
export function CarouselViewer({ show, social, name }: { show: CarouselShow; social: DsSocial; name: string }) {
  const count = show.slides.length;
  const [at, setAt] = React.useState(0);
  const [drag, setDrag] = React.useState(0);
  const track = React.useRef<HTMLDivElement>(null);
  const start = React.useRef<{ x: number; y: number; id: number; moved: boolean; across?: boolean } | null>(null);
  const reduceMotion = useReducedMotion();

  const go = React.useCallback((to: number) => setAt(Math.max(0, Math.min(count - 1, to))), [count]);

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    start.current = { x: e.clientX, y: e.clientY, id: e.pointerId, moved: false };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const s = start.current;
    if (!s || s.id !== e.pointerId) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    // Decide once whether this is a swipe across or a scroll down the page.
    if (s.across === undefined && Math.abs(dx) + Math.abs(dy) > 6) {
      s.across = Math.abs(dx) > Math.abs(dy);
      // Either way it's a drag now, never a click.
      s.moved = true;
      if (s.across) (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }
    if (!s.across) return;
    // Past the first or last slide it gives a little, then stops.
    const edge = (at === 0 && dx > 0) || (at === count - 1 && dx < 0);
    setDrag(edge ? dx / 3 : dx);
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const s = start.current;
    start.current = null;
    if (!s || s.id !== e.pointerId) return;
    const width = track.current?.offsetWidth || 1;
    const dx = e.clientX - s.x;
    setDrag(0);
    if (s.moved) {
      if (!s.across) return;
      if (dx < -width * TURN_AT) go(at + 1);
      else if (dx > width * TURN_AT) go(at - 1);
      return;
    }
    // A click: the left third goes back, the rest forward.
    if (e.pointerType === "mouse") {
      const box = e.currentTarget.getBoundingClientRect();
      go(e.clientX - box.left < box.width / 3 ? at - 1 : at + 1);
    }
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      go(at + 1);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      go(at - 1);
    } else if (e.key === "Home") {
      e.preventDefault();
      go(0);
    } else if (e.key === "End") {
      e.preventDefault();
      go(count - 1);
    }
  };

  if (count === 0) return null;

  return (
    // As wide as the column allows, up to 540, and never so tall the whole slide can't be seen at once.
    <figure
      className="mx-auto flex w-full flex-col gap-ds-12"
      style={{ maxWidth: `min(540px, calc((100svh - 220px) * ${DS_SOCIAL_WIDTH / DS_SOCIAL_FRAMES[social.frame]}))` }}
      aria-label={show.title || "Carousel"}
    >
      <div className="group relative">
        <div
          ref={track}
          role="region"
          aria-roledescription="carousel"
          aria-label={`Slide ${at + 1} of ${count}`}
          tabIndex={0}
          onKeyDown={onKeyDown}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={() => {
            start.current = null;
            setDrag(0);
          }}
          className="relative cursor-grab touch-pan-y overflow-hidden rounded-ds-lg outline-offset-2 select-none focus-visible:outline-2 focus-visible:outline-ds-fg active:cursor-grabbing"
        >
          <div
            className="flex"
            style={{
              transform: `translateX(calc(${-at * 100}% + ${drag}px))`,
              transition: drag || reduceMotion ? "none" : "transform 320ms cubic-bezier(0.2, 0.7, 0.2, 1)",
            }}
          >
            {show.slides.map((slide, i) => (
              <div key={slide.id} className="w-full shrink-0" aria-hidden={i !== at}>
                <CarouselSlideFrame social={social} slide={slide} index={i} count={count} name={name} lazy={Math.abs(i - at) > 1} />
              </div>
            ))}
          </div>
        </div>
        {count > 1 && (
          <>
            <div className="absolute top-1/2 left-ds-8 hidden -translate-y-1/2 sm:block">
              <DsButton iconLeft={ChevronLeft} aria-label="Previous slide" onClick={() => go(at - 1)} disabled={at === 0} />
            </div>
            <div className="absolute top-1/2 right-ds-8 hidden -translate-y-1/2 sm:block">
              <DsButton iconLeft={ChevronRight} aria-label="Next slide" onClick={() => go(at + 1)} disabled={at === count - 1} />
            </div>
          </>
        )}
      </div>
      {/* Said to a screen reader as the slide changes. */}
      <p className="sr-only" aria-live="polite" aria-atomic="true">
        Slide {at + 1} of {count}
      </p>
      {count > 1 && (
        <div className="flex items-center justify-center gap-ds-4" aria-hidden>
          {show.slides.map((slide, i) => (
            <span key={slide.id} className={`size-1.5 rounded-full ${i === at ? "bg-ds-fg" : "bg-ds-border"}`} />
          ))}
        </div>
      )}
      {show.caption.trim() && <figcaption className="text-p whitespace-pre-line text-ds-fg-muted">{show.caption}</figcaption>}
    </figure>
  );
}

/** Whether the viewer asked for less motion: slides then change without sliding. */
function useReducedMotion(): boolean {
  return React.useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia("(prefers-reduced-motion: reduce)");
      query.addEventListener("change", onChange);
      return () => query.removeEventListener("change", onChange);
    },
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false,
  );
}
