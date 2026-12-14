import { TEMPLATE_SUBCATEGORIES } from '@vibld/ai/design-categories';

import type { Figure, Motion } from './figure.ts';
import { IDLE, ease } from './figure.ts';
import * as k from './iso-kit.ts';
import type { Flat, Plan, Point3, SolidPaths, SolidStyle } from './iso-kit.ts';

/**
 * Fig 2, "The template catalog" (D245): a card-catalog cabinet whose
 * drawers are labeled with the first 16 categories of /templates, in gallery
 * order. It illustrates the catalog rather than indexing it, so it does not
 * claim a drawer for every category. A drawer slides out and one design card
 * lifts out of it: the template a build starts from.
 */

const WIDTH = 600;
const HEIGHT = 440;

/** The grid of drawers, filled in gallery order. */
const G = {
  cols: 4,
  rows: 4,
  x0: -60,
  colW: 30,
  z0: 10,
  rowH: 22.5,
  w: 28,
  h: 20.5,
};
const DRAWERS = TEMPLATE_SUBCATEGORIES.slice(0, G.cols * G.rows).map(
  (sub) => `${sub.label} · ${sub.group}`,
);
/** The drawers the loop opens, in turn. */
const TOUR = [0, 6, 2, 15].filter((i) => i < DRAWERS.length);

const PLINTH: Plan = { x: -84, y: -54, w: 168, d: 120, r: 6 };
const CAB: Plan = { x: -64, y: -36, w: 128, d: 58, r: 2 };
const FACE = CAB.y + CAB.d;
const TOP = 104;
const PULL = 40;
const LIFT = 22;

const SLOT = 3;
const LOOP = SLOT * TOUR.length;
/** The first drawer open, its card lifted. */
const STILL = 1.5;

const P = k.fitProjection(
  [
    ...k.boxCorners(PLINTH, -14, 0),
    ...k.boxCorners(CAB, 0, TOP + 6),
    [-60, FACE + PULL + 2, 60],
    [60, FACE + PULL + 2, 10],
    [-30, FACE + 30, TOP + 30],
  ],
  WIDTH,
  HEIGHT,
  { pad: 24, azimuth: 58, elevation: 26 },
);

const at = (point: Point3) => k.iso(point, P);
const S = (paths: SolidPaths, style?: SolidStyle) => k.solidSvg(paths, style);
const L = (d: string, style?: k.LineStyle) => k.lineSvg(d, style);
const D = (points: Flat[], style?: { size?: number; tone?: k.Tone }) =>
  k.dotsSvg(points, style);
const loop = (points: Point3[]) =>
  points
    .map((p, i) => k.segment(p, points[(i + 1) % points.length]!, P))
    .join('');

/** One drawer: its front at rest, or pulled out with its third card lifted. */
function drawerSvg(i: number, pull: number, lift: number) {
  const c = i % G.cols;
  const r = G.rows - 1 - Math.floor(i / G.cols);
  const x0 = G.x0 + c * G.colW + 1;
  const z0 = G.z0 + r * G.rowH + 1;
  const { w, h } = G;
  const y = FACE + pull;
  const out: string[] = [];
  if (pull > 0.5) {
    const wall = (x: number) =>
      S(
        k.slabOf(
          { x, y: FACE, w: 1.4, d: pull, r: 0.3 },
          z0 + 1,
          12,
          P,
          2,
          0.3,
        ),
        {
          tone: 'mid',
        },
      );
    out.push(
      S(
        k.slabOf(
          { x: x0 + 1, y: FACE, w: w - 2, d: pull, r: 0.4 },
          z0 + 1,
          1.2,
          P,
          2,
        ),
        {
          tone: 'lo',
          crease: 'none',
        },
      ),
    );
    out.push(wall(x0 + 1));
    const cards: [number, number][] = [];
    for (let n = 0; n < 9; n++) {
      const cy = y - 3.5 - n * 4.2;
      if (cy < FACE + 0.6) break;
      cards.push([n, cy]);
    }
    for (const [n, cy] of cards.reverse()) {
      const z = z0 + 2.2 + (n === 2 ? lift : 0);
      const lit = n === 2 && lift > 0.5;
      out.push(
        '<g>' +
          S(
            k.slabOf(
              { x: x0 + 3.5, y: cy, w: w - 7, d: 0.9, r: 0.2 },
              z,
              15,
              P,
              1,
            ),
            {
              tone: 'hi',
              crease: 'none',
              className: lit ? undefined : 'vb-page',
              lit,
            },
          ) +
          S(
            k.slabOf(
              { x: x0 + 4.5 + (n % 3) * 6.5, y: cy, w: 5.2, d: 0.9, r: 0.2 },
              z + 15,
              2.6,
              P,
              1,
            ),
            {
              tone: 'hi',
              crease: 'none',
              className: lit ? undefined : 'vb-ink',
              lit,
            },
          ) +
          '</g>',
      );
    }
    out.push(wall(x0 + w - 2.4));
  }
  out.push(
    S(k.slabOf({ x: x0, y, w, d: 2, r: 0.6 }, z0, h, P, 3, 0.4), {
      tone: 'mid',
      crease: 'lo',
    }),
  );
  // The label holder, its card and the pull.
  const fy = y + 2;
  const lx0 = x0 + 9;
  const lx1 = x0 + 19;
  const lz0 = z0 + h - 7.5;
  const lz1 = z0 + h - 3;
  out.push(
    L(
      loop([
        [lx0, fy, lz0],
        [lx1, fy, lz0],
        [lx1, fy, lz1],
        [lx0, fy, lz1],
      ]),
      { tone: 'lo' },
    ),
  );
  out.push(
    L(
      k.segment(
        [lx0 + 2, fy, (lz0 + lz1) / 2],
        [lx1 - 3, fy, (lz0 + lz1) / 2],
        P,
      ),
      { tone: 'faint', free: true },
    ),
  );
  out.push(
    D([at([lx0, fy, lz0]), at([lx1, fy, lz1])], { size: 0.3, tone: 'lo' }),
  );
  out.push(
    S(
      k.slabOf(
        { x: x0 + 9.5, y: fy, w: 9, d: 1.6, r: 0.7 },
        z0 + 5,
        2.2,
        P,
        2,
        0.3,
      ),
      {
        tone: 'hi',
        crease: 'lo',
      },
    ),
  );
  return out.join('');
}

function plinth() {
  const out = [`<path class="iso-halo" d="${k.haloOf(PLINTH, -14, 14, P)}"/>`];
  const feet = [...k.corners(PLINTH, 16)].sort(
    (a, b) => k.depthOf([a[0], a[1], 0], P) - k.depthOf([b[0], b[1], 0], P),
  );
  for (const [x, y] of feet) {
    out.push(S(k.cylinder(x, y, 6.5, -14, 1.6, P, 28), { tone: 'lo' }));
    out.push(S(k.cylinder(x, y, 5, -12.4, 2.4, P, 28), { tone: 'mid' }));
  }
  out.push(S(k.slabOf(PLINTH, -10, 10, P, 8, 1.4), { tone: 'mid' }));
  out.push(L(k.planOutline(k.insetPlan(PLINTH, 5), 0, P), { tone: 'lo' }));
  const screws = k.corners(PLINTH, 9);
  out.push(
    L(screws.map(([x, y]) => k.ring(x, y, 2, 0, P, 16)).join(''), {
      tone: 'lo',
    }),
  );
  out.push(
    D(
      screws.map(([x, y]) => at([x, y, 0])),
      { size: 0.5 },
    ),
  );
  const label: Plan = { x: 16, y: 40, w: 50, d: 16, r: 1.5 };
  out.push(
    S(k.slabOf(label, 0, 0.8, P, 3, 0.3), { tone: 'mid', crease: 'none' }),
  );
  out.push(
    k.faceTextSvg(
      k.topMatrix([label.x + 25, label.y + 7], 0.8, P, 'x'),
      'vibld templates',
      { size: 4.2, tone: 'hi', anchor: 'middle' },
    ),
  );
  out.push(
    L(
      k.lineOnTop(
        [label.x + 9, label.y + 11.5],
        [label.x + 41, label.y + 11.5],
        0.8,
        P,
      ),
      {
        tone: 'lo',
        free: true,
      },
    ),
  );
  out.push(
    D(
      k.corners(label, 2).map(([x, y]) => at([x, y, 0.8])),
      { size: 0.4 },
    ),
  );
  return out.join('');
}

function carcass(designs: string) {
  const out: string[] = [];
  out.push(S(k.slabOf(k.insetPlan(CAB, 2), 0, 6, P, 3, 0.4), { tone: 'lo' }));
  out.push(
    S(k.slabOf(CAB, 6, TOP - 6, P, 3, 0.8), {
      tone: 'mid',
      inner: L(k.sideSeam(CAB, 8, P, 3) + k.sideSeam(CAB, TOP - 2, P, 3), {
        tone: 'faint',
      }),
    }),
  );
  // The openings the drawer fronts sit in.
  const gaps = [];
  const right = G.x0 + G.cols * G.colW;
  const top = G.z0 + G.rows * G.rowH;
  for (let r = 0; r <= G.rows; r++) {
    const z = G.z0 + r * G.rowH;
    gaps.push(k.segment([G.x0, FACE, z], [right, FACE, z], P));
  }
  for (let c = 0; c <= G.cols; c++) {
    const x = G.x0 + c * G.colW;
    gaps.push(k.segment([x, FACE, G.z0], [x, FACE, top], P));
  }
  out.push(L(gaps.join(''), { tone: 'faint' }));
  const side = CAB.x + CAB.w;
  out.push(
    D(
      (
        [
          [side, -28, 14],
          [side, 14, 14],
          [side, -28, 96],
          [side, 14, 96],
        ] as Point3[]
      ).map(at),
      { size: 0.45 },
    ),
  );
  const crown = k.insetPlan(CAB, -3);
  out.push(S(k.slabOf(crown, TOP, 5, P, 4, 0.8), { tone: 'mid' }));
  out.push(
    L(k.planOutline(k.insetPlan(crown, 4), TOP + 5, P, 3), { tone: 'faint' }),
  );
  out.push(
    D(
      k.corners(crown, 6).map(([x, y]) => at([x, y, TOP + 5])),
      { size: 0.45 },
    ),
  );
  // The side panel: a recessed field with a carry handle.
  const y0 = CAB.y + 6;
  const y1 = FACE - 6;
  const z0 = 14;
  const z1 = TOP - 8;
  out.push(
    L(
      loop([
        [side, y0, z0],
        [side, y1, z0],
        [side, y1, z1],
        [side, y0, z1],
      ]),
      { tone: 'lo' },
    ),
  );
  out.push(
    S(k.slabOf({ x: side, y: -14, w: 1.8, d: 14, r: 0.7 }, 80, 3, P, 2, 0.3), {
      tone: 'hi',
      crease: 'lo',
    }),
  );
  out.push(
    D(
      [
        at([side, y0 + 3, z0 + 3]),
        at([side, y1 - 3, z0 + 3]),
        at([side, y0 + 3, z1 - 3]),
        at([side, y1 - 3, z1 - 3]),
      ],
      { size: 0.4 },
    ),
  );
  // A tray of loose cards on top, and a stand saying how many there are.
  const tray: Plan = { x: -44, y: -26, w: 50, d: 34, r: 2 };
  const tz = TOP + 5;
  out.push(S(k.slabOf(tray, tz, 3, P, 3, 0.5), { tone: 'lo' }));
  for (let n = 0; n < 5; n++) {
    const card: Plan = {
      x: tray.x + 4 + n * 0.8,
      y: tray.y + 4 + n * 0.6,
      w: 40,
      d: 24,
      r: 0.8,
    };
    out.push(
      S(k.slabOf(card, tz + 3 + n * 0.7, 0.7, P, 2), {
        tone: 'hi',
        crease: 'none',
        className: 'vb-page',
      }),
    );
  }
  const ct = tz + 3 + 5 * 0.7;
  for (const [yy, len] of [
    [11, 26],
    [15, 30],
    [19, 18],
  ] as const) {
    out.push(
      L(
        k.lineOnTop(
          [tray.x + 10, tray.y + yy],
          [tray.x + 10 + len, tray.y + yy],
          ct,
          P,
        ),
        {
          tone: 'mid',
          free: true,
        },
      ),
    );
  }
  const stand: Plan = { x: 22, y: -22, w: 30, d: 8, r: 1.5 };
  out.push(S(k.slabOf(stand, tz, 4, P, 3, 0.4), { tone: 'mid' }));
  out.push(
    k.faceTextSvg(
      k.sideMatrix([stand.x + 15, stand.y + stand.d], tz + 3.4, P, 'left'),
      designs,
      { size: 3, tone: 'hi', anchor: 'middle' },
    ),
  );
  return out.join('');
}

interface State {
  i: number;
  pull: number;
  lift: number;
}

/** At `t` in the loop, or `t` seconds after the pointer picked `only`. */
function stateAt(t: number, only: number | null = null): State {
  const n = Math.floor(t / SLOT) % TOUR.length;
  const u = t - Math.floor(t / SLOT) * SLOT;
  const pull =
    PULL * (u < 0.6 ? ease(u / 0.6) : u < 2.4 ? 1 : 1 - ease((u - 2.4) / 0.6));
  const lift =
    LIFT *
    (u < 0.6
      ? 0
      : u < 1.1
        ? ease((u - 0.6) / 0.5)
        : u < 2.0
          ? 1
          : u < 2.4
            ? 1 - ease((u - 2.0) / 0.4)
            : 0);
  return { i: only ?? TOUR[n]!, pull, lift };
}

const open = (s: State) =>
  s.pull > 0.01 ? drawerSvg(s.i, s.pull, s.lift) : '';

function svgAt(t: number, designs: string) {
  const s = stateAt(t);
  const fronts = DRAWERS.map(
    (_, i) =>
      `<g data-drawer="${i}"${i === s.i && s.pull > 0.01 ? ' style="display:none"' : ''}>${drawerSvg(i, 0, 0)}</g>`,
  ).join('');
  return k.figureSvg({
    width: WIDTH,
    height: HEIGHT,
    label:
      'A card-catalog cabinet of designs, its drawers labeled by category. One drawer at a time slides out and a design card lifts out of it.',
    body: [
      plinth(),
      carcass(designs),
      fronts,
      `<g data-part="out">${open(s)}</g>`,
    ],
  });
}

function motion(svg: SVGSVGElement): Motion {
  const out = svg.querySelector('[data-part="out"]')!;
  const fronts = [...svg.querySelectorAll<SVGGElement>('[data-drawer]')];
  let t = 0;
  let only: number | null = null;
  let held = 0;
  let away = 0;
  let drawn = '';
  return {
    frame(dt) {
      if (away > 0 && (away -= dt) <= 0) only = null;
      if (only === null) t = (t + dt) % LOOP;
      else held = Math.min(1.6, held + dt);
      const s = only === null ? stateAt(t) : stateAt(held, only);
      const key = `${s.i}:${s.pull.toFixed(2)}:${s.lift.toFixed(2)}`;
      if (key !== drawn) {
        drawn = key;
        fronts.forEach((g, j) => {
          g.style.display = j === s.i && s.pull > 0.01 ? 'none' : '';
        });
        out.innerHTML = open(s);
      }
      return DRAWERS[s.i]!;
    },
    pointer(fx, fy) {
      // The drawer under the pointer, by where the fronts fall in the frame.
      const c = Math.min(
        G.cols - 1,
        Math.max(0, Math.floor((fx - 0.22) / 0.12)),
      );
      const r = Math.min(
        G.rows - 1,
        Math.max(0, Math.floor((fy - 0.18) / 0.14)),
      );
      const i = Math.min(DRAWERS.length - 1, r * G.cols + c);
      away = 0;
      if (i !== only) {
        only = i;
        held = 0;
      }
    },
    leave() {
      away = IDLE;
    },
  };
}

const cache = new Map<string, Figure>();

/** The figure, with `designs` (such as "1,600+") on the stand on top. */
export function cabinet(designs: string): Figure {
  let figure = cache.get(designs);
  if (!figure) {
    figure = {
      fig: 'Fig 2',
      title: 'The template catalog',
      hint: 'Hover a drawer to open it',
      caption:
        'Every design sits in a category, with its own palette, typefaces and build prompt. Pick one, and vibld builds from it.',
      keys: {
        lit: 'The design a build starts from',
        raised: 'Drawers of designs, labeled by category',
      },
      svg: svgAt(STILL, designs),
      readout: DRAWERS[stateAt(STILL).i]!,
      motion,
    };
    cache.set(designs, figure);
  }
  return figure;
}
