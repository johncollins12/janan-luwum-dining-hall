'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { GalleryPhoto } from '@/lib/types';

const INTERVAL_MS = 5000;

/**
 * Home-page slideshow of published gallery photos (decision A-22): advances every 5 s,
 * with Pause/Play and previous/next. Follows the WAI-ARIA carousel pattern: starts paused
 * for visitors who prefer reduced motion, pauses while hovered or focused, and only
 * announces slide changes when the visitor moves the slides themselves.
 */
export function GallerySlideshow({ photos }: { photos: GalleryPhoto[] }) {
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [held, setHeld] = useState(false); // hovered or focused
  const [manual, setManual] = useState(false);
  const root = useRef<HTMLElement>(null);
  const count = photos.length;

  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) setPlaying(false);
  }, []);

  const go = useCallback((delta: number) => setIndex((i) => (i + delta + count) % count), [count]);

  useEffect(() => {
    if (!playing || held || count < 2) return;
    const t = setInterval(() => go(1), INTERVAL_MS);
    return () => clearInterval(t);
  }, [playing, held, count, go]);

  if (count === 0) return null;
  const current = photos[index]!;

  return (
    <section
      ref={root}
      aria-roledescription="carousel"
      aria-label="Photos from the dining hall"
      className="relative"
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={(e) => {
        if (!root.current?.contains(e.relatedTarget as Node)) setHeld(false);
      }}
    >
      <div
        className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-plum-50 sm:aspect-[16/9] lg:aspect-[21/9]"
        aria-live={manual && !playing ? 'polite' : 'off'}
      >
        {photos.map((p, i) => (
          <div
            key={p.id}
            role="group"
            aria-roledescription="slide"
            aria-label={`${i + 1} of ${count}`}
            hidden={i !== index}
            className="absolute inset-0"
          >
            {/* Files are pre-sized at upload; plain img keeps the slideshow light. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={p.thumbUrl}
              srcSet={`${p.thumbUrl} 640w, ${p.url} ${p.width}w`}
              sizes="(min-width: 1152px) 1104px, 100vw"
              alt={p.alt_text}
              width={p.width}
              height={p.height}
              loading={i === index ? 'eager' : 'lazy'}
              decoding="async"
              className="h-full w-full object-cover"
            />
          </div>
        ))}
      </div>
      {count > 1 && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="btn-secondary"
            onClick={() => setPlaying((p) => !p)}
            aria-label={playing ? 'Pause slideshow' : 'Play slideshow'}
          >
            <span aria-hidden="true">{playing ? '❚❚' : '▶'}</span>
            <span>{playing ? 'Pause' : 'Play'}</span>
          </button>
          <button
            type="button"
            className="btn-secondary w-11 px-0"
            aria-label="Previous photo"
            onClick={() => {
              setManual(true);
              go(-1);
            }}
          >
            <span aria-hidden="true">‹</span>
          </button>
          <button
            type="button"
            className="btn-secondary w-11 px-0"
            aria-label="Next photo"
            onClick={() => {
              setManual(true);
              go(1);
            }}
          >
            <span aria-hidden="true">›</span>
          </button>
          <span className="ml-1 text-sm text-navy-700" data-testid="slide-counter">
            {index + 1} / {count}
          </span>
          <span className="sr-only">{current.alt_text}</span>
        </div>
      )}
    </section>
  );
}
