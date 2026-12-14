import { useEffect, useRef } from 'react';

import type { Figure } from '../anatomy/figure.ts';

/**
 * An Anatomy figure on a plate (D245): an isometric machine that shows how
 * part of vibld works, with one part lit in vermilion.
 *
 * The prerendered HTML is the figure's still frame, so a crawler, a reader
 * without JavaScript and a reader who asked for reduced motion all get a
 * finished drawing. After hydration, and only if motion is welcome, it runs
 * its loop while it is on screen; a pointer over it takes over the loop (the
 * press scrubs its build, the cabinet opens the drawer under it) and lets go
 * a moment after it leaves.
 *
 * The SVG is set once as markup and then moved by `figure.motion`, outside
 * React, so a frame costs attribute writes rather than a render.
 */
export function AnatomyFigure({ figure }: { figure: Figure }) {
  const stage = useRef<HTMLDivElement>(null);
  const readout = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const host = stage.current;
    const svg = host?.querySelector('svg');
    const said = readout.current;
    if (!host || !svg || !said) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)');
    const motion = figure.motion(svg);
    let frame = 0;
    let last = 0;
    let visible = false;
    const tick = (now: number) => {
      const dt = last ? Math.min((now - last) / 1000, 1 / 20) : 0;
      last = now;
      const text = motion.frame(dt);
      if (said.textContent !== text) said.textContent = text;
      frame = visible && !still.matches ? requestAnimationFrame(tick) : 0;
    };
    const run = () => {
      if (frame || !visible || still.matches) return;
      last = 0;
      frame = requestAnimationFrame(tick);
    };
    const seen = new IntersectionObserver(
      (entries) => {
        visible = entries[entries.length - 1]!.isIntersecting;
        run();
      },
      { rootMargin: '120px 0px' },
    );
    seen.observe(host);
    const move = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return;
      const box = svg.getBoundingClientRect();
      motion.pointer(
        (event.clientX - box.left) / box.width,
        (event.clientY - box.top) / box.height,
      );
      run();
    };
    const leave = () => motion.leave();
    host.addEventListener('pointermove', move);
    host.addEventListener('pointerleave', leave);
    still.addEventListener('change', run);
    return () => {
      seen.disconnect();
      cancelAnimationFrame(frame);
      host.removeEventListener('pointermove', move);
      host.removeEventListener('pointerleave', leave);
      still.removeEventListener('change', run);
    };
  }, [figure]);

  return (
    <figure className="vb-fig">
      <div className="vb-fig__plate">
        <div className="vb-fig__corners" aria-hidden="true">
          <span data-corner="fig">{figure.fig}</span>
          <span data-corner="title">{figure.title}</span>
          <span data-corner="hint">{figure.hint}</span>
          <span data-corner="readout" ref={readout}>
            {figure.readout}
          </span>
        </div>
        <div
          className="vb-fig__stage"
          ref={stage}
          dangerouslySetInnerHTML={{ __html: figure.svg }}
        />
      </div>
      <figcaption className="vb-fig__legend">
        <span className="vb-fig__keys">
          <span className="vb-fig__key" data-mark="lit">
            {figure.keys.lit}
          </span>
          <span className="vb-fig__key" data-mark="raised">
            {figure.keys.raised}
          </span>
        </span>
        <span>{figure.caption}</span>
      </figcaption>
    </figure>
  );
}
