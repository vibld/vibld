/**
 * What `components/AnatomyFigure.tsx` needs from a figure (D245).
 *
 * A figure is drawn twice. On the server, `svg` is its still frame: the
 * moment that explains it best, which is what the prerendered page, a reader
 * without JavaScript and a reader who asked for less motion all see. In the
 * browser, `motion` takes over the same elements and moves them; it changes
 * transforms, opacities and which part is lit, and redraws only the one part
 * whose shape changes.
 */
export interface Figure {
  fig: string;
  title: string;
  /** What the pointer does, shown only where there is one. */
  hint: string;
  caption: string;
  /** The legend: what the vermilion part is, and what the paper is. */
  keys: { lit: string; raised: string };
  svg: string;
  /** The still frame's readout. */
  readout: string;
  motion(svg: SVGSVGElement): Motion;
}

export interface Motion {
  /** Moves the figure on by `dt` seconds and returns its readout. */
  frame(dt: number): string;
  /** The pointer at a fraction of the drawing's width and height. */
  pointer(fx: number, fy: number): void;
  leave(): void;
}

export const ease = (u: number) => {
  const v = Math.min(1, Math.max(0, u));
  return v * v * (3 - 2 * v);
};

export const lerp = (a: number, b: number, u: number) => a + (b - a) * u;

/** How long the pointer has to be gone before the loop resumes. */
export const IDLE = 1.2;
