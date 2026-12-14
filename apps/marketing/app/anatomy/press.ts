import type { Figure, Motion } from './figure.ts';
import { IDLE, ease, lerp } from './figure.ts';
import * as k from './iso-kit.ts';
import type {
  Flat,
  Plan,
  Plane,
  Point3,
  SolidPaths,
  SolidStyle,
} from './iso-kit.ts';

/**
 * Fig 1, "Prompt to site" (D245): a bench press that prints a web page row
 * by row. The prompt card on the left is what you type; the carriage carries
 * a blank page under the press head, which stamps nav, hero, cards, copy and
 * footer; the lamp on the right lights when the build passes its check and
 * is published.
 */

const WIDTH = 640;
const HEIGHT = 420;

const PLATE: Plan = { x: -136, y: -76, w: 272, d: 152, r: 8 };
const PLATE_H = 12;
const FOOT_H = 5;
const RAIL_FROM = -114;
const RAIL_TO = 114;
const CARRIAGE: Plan = { x: -42, y: -32, w: 84, d: 64, r: 3 };
const CZ = 3;
const CTOP = 8;
const PAGE: Plan = { x: -38, y: -28, w: 76, d: 56, r: 1.5 };
const PAGE_TOP = CTOP + 1.6;

/** The printed page's rows, the top of the page toward +x. */
const ROWS = [
  { name: 'nav', x0: 29, x1: 35, h: 1 },
  { name: 'hero', x0: 12, x1: 26, h: 2.4 },
  { name: 'cards', x0: -7, x1: 9, h: 2 },
  { name: 'copy', x0: -21, x1: -11, h: 0.6 },
  { name: 'footer', x0: -35, x1: -27, h: 1 },
] as const;
type Row = (typeof ROWS)[number];
const CENTER = ROWS.map((row) => (row.x0 + row.x1) / 2);
const START = -70;
const PUBLISH = 70;

const POST_Y = 56;
const BEAM_Z = 84;
const BEAM: Plan = { x: -7, y: -64, w: 14, d: 128, r: 2 };
const PLATEN: Plan = { x: -5, y: -31, w: 10, d: 62, r: 1.5 };
const PLATEN_H = 4;
/** The platen's underside at rest. */
const REST = 40;
const RODS = 45;
const ROD_Y = 22;

const CARD_AT = { x: -116, y: 38 };
const LAMP: Plane = [106, -60];

const LOOP = 14.2;
/** Published, every row printed and the lamp lit. */
const STILL = 11.5;

const P = k.fitProjection(
  [
    ...k.boxCorners(PLATE, -PLATE_H - FOOT_H, 0),
    ...k.boxCorners(BEAM, BEAM_Z, BEAM_Z + 10),
  ],
  WIDTH,
  HEIGHT,
  { pad: 22, azimuth: 40, elevation: 34 },
);

const at = (point: Point3) => k.iso(point, P);
const S = (paths: SolidPaths, style?: SolidStyle) => k.solidSvg(paths, style);
const L = (d: string, style?: k.LineStyle) => k.lineSvg(d, style);
const D = (points: Flat[], style?: { size?: number; tone?: k.Tone }) =>
  k.dotsSvg(points, style);
const byDepth = (points: Plane[]) =>
  [...points].sort(
    (a, b) => k.depthOf([a[0], a[1], 0], P) - k.depthOf([b[0], b[1], 0], P),
  );
const halo = (d: string, style = '') =>
  `<path class="iso-halo" d="${d}"${style ? ` style="${style}"` : ''}/>`;

interface State {
  /** The carriage's travel along x. */
  x: number;
  /** The platen's height. */
  z: number;
  /** Each row's opacity. */
  shown: number[];
  /** The row being stamped, lit. */
  lit: number;
  card: boolean;
  lamp: boolean;
  text: string;
}

function stateAt(t: number): State {
  const s: State = {
    x: START,
    z: REST,
    shown: ROWS.map(() => 0),
    lit: -1,
    card: false,
    lamp: false,
    text: '',
  };
  const span = (a: number, b: number) => ease((t - a) / (b - a));
  if (t < 1.4) {
    s.card = true;
    s.text = 'reading the prompt';
    return s;
  }
  if (t < 2.4) {
    s.card = true;
    s.x = lerp(START, -CENTER[0]!, span(1.4, 2.4));
    s.text = 'laying out the page';
    return s;
  }
  if (t < 9.4) {
    const i = Math.min(4, Math.floor((t - 2.4) / 1.5));
    const b = 2.4 + i * 1.5;
    s.x = -CENTER[i]!;
    if (t > b + 1.0 && i < 4) {
      s.x = lerp(-CENTER[i]!, -CENTER[i + 1]!, span(b + 1.0, b + 1.5));
    }
    const low = PAGE_TOP + ROWS[i]!.h + 0.1;
    s.z =
      t < b + 0.4
        ? lerp(REST, low, span(b, b + 0.4) ** 1.6)
        : t < b + 0.6
          ? low
          : lerp(low, REST, span(b + 0.6, b + 1.0));
    for (let j = 0; j < i; j++) s.shown[j] = 1;
    s.shown[i] = Math.min(1, Math.max(0, (t - (b + 0.36)) / 0.08));
    s.lit = t >= b + 0.36 ? i : i - 1;
    s.text = `row ${i + 1} of ${ROWS.length} · ${ROWS[i]!.name}`;
    return s;
  }
  s.shown = ROWS.map(() => 1);
  if (t < 10.6) {
    s.x = lerp(-CENTER[4]!, PUBLISH, span(9.4, 10.6));
    s.text = 'checking types · 0 errors';
    return s;
  }
  if (t < 13.0) {
    s.x = PUBLISH;
    s.lamp = true;
    s.text = 'published';
    const fade = 1 - span(12.6, 13.0);
    s.shown = ROWS.map(() => fade);
    return s;
  }
  s.shown = ROWS.map(() => 0);
  s.x = lerp(PUBLISH, START, span(13.0, 14.2));
  s.card = t > 13.9;
  s.text = 'next prompt';
  return s;
}

function plate() {
  const out = [halo(k.haloOf(PLATE, -PLATE_H - FOOT_H, PLATE_H, P))];
  for (const [x, y] of byDepth(k.corners(PLATE, 22))) {
    out.push(
      S(k.cylinder(x, y, 7, -PLATE_H - FOOT_H, 1.6, P, 28), { tone: 'lo' }),
    );
    out.push(
      S(k.cylinder(x, y, 5.4, -PLATE_H - FOOT_H + 1.6, FOOT_H - 1.6, P, 28), {
        tone: 'mid',
      }),
    );
  }
  out.push(S(k.slabOf(PLATE, -PLATE_H, PLATE_H, P, 8, 1.6), { tone: 'mid' }));
  out.push(L(k.planOutline(k.insetPlan(PLATE, 5), 0, P), { tone: 'lo' }));
  const screws = k.corners(PLATE, 10);
  out.push(
    L(screws.map(([x, y]) => k.ring(x, y, 2.2, 0, P, 16)).join(''), {
      tone: 'lo',
    }),
  );
  out.push(
    D(
      screws.map(([x, y]) => at([x, y, 0])),
      { size: 0.5 },
    ),
  );
  return out.join('');
}

function front() {
  const out: string[] = [];
  const strip: Plan = { x: -76, y: PLATE.y + PLATE.d - 15, w: 156, d: 7, r: 1 };
  out.push(S(k.slabOf(strip, 0, 0.6, P, 3), { tone: 'lo', crease: 'none' }));
  const ticks = k.topTicks(
    strip.x + 4,
    strip.x + strip.w - 4,
    4,
    5,
    strip.y + 0.8,
    0.6,
    [2, 3.6],
    P,
  );
  out.push(L(ticks.minor, { tone: 'lo' }), L(ticks.major, { tone: 'mid' }));
  out.push(
    D(
      [
        at([strip.x + 2, strip.y + 3.5, 0.6]),
        at([strip.x + strip.w - 2, strip.y + 3.5, 0.6]),
      ],
      { size: 0.45 },
    ),
  );
  const label: Plan = { x: 90, y: 44, w: 36, d: 18, r: 1.5 };
  out.push(
    S(k.slabOf(label, 0, 0.8, P, 3, 0.3), { tone: 'mid', crease: 'none' }),
  );
  out.push(
    k.faceTextSvg(
      k.topMatrix([label.x + 18, label.y + 7.5], 0.8, P, 'x'),
      'vibld',
      { size: 5, tone: 'hi', anchor: 'middle' },
    ),
  );
  for (const y of [label.y + 11, label.y + 13.5]) {
    out.push(
      L(k.lineOnTop([label.x + 6, y], [label.x + 30, y], 0.8, P), {
        tone: 'lo',
        free: true,
      }),
    );
  }
  out.push(
    D(
      k.corners(label, 2).map(([x, y]) => at([x, y, 0.8])),
      { size: 0.4 },
    ),
  );
  return out.join('');
}

function endStop(x: number) {
  return (
    S(k.slabOf({ x, y: -30, w: 5, d: 60, r: 1.2 }, 0, 7, P, 3, 0.5), {
      tone: 'mid',
    }) + D([at([x + 2.5, -24, 7]), at([x + 2.5, 24, 7])], { size: 0.45 })
  );
}

function rails() {
  const out: string[] = [];
  for (const y of [-26, 21]) {
    out.push(
      S(
        k.slabOf(
          { x: RAIL_FROM, y, w: RAIL_TO - RAIL_FROM, d: 5, r: 1 },
          0,
          3,
          P,
          3,
          0.4,
        ),
        { tone: 'mid' },
      ),
    );
    out.push(
      D(
        [RAIL_FROM + 6, -50, 50, RAIL_TO - 6].map((x) => at([x, y + 2.5, 3])),
        { size: 0.4 },
      ),
    );
  }
  out.push(endStop(RAIL_FROM - 5));
  return out.join('');
}

/** The prompt: a card standing in a holder, its text drawn as rules. */
function promptCard(lit: boolean) {
  const out: string[] = [];
  const base: Plan = { x: CARD_AT.x - 4, y: CARD_AT.y, w: 32, d: 12, r: 2 };
  out.push(halo(k.haloOf(base, 0, 6, P), 'filter:blur(4px)'));
  out.push(S(k.slabOf(base, 0, 6, P, 4, 0.6), { tone: 'mid' }));
  for (const y of [base.y + 5, base.y + 7]) {
    out.push(
      L(k.lineOnTop([base.x, y], [base.x + base.w, y], 6, P), {
        tone: 'faint',
      }),
    );
  }
  const card: Plan = { x: CARD_AT.x, y: base.y + 5.2, w: 24, d: 1.6, r: 0.4 };
  const face = card.y + card.d;
  const lines = [28, 24.5, 21, 17.5, 14].map((z, i) =>
    k.segment(
      [card.x + 2.5, face, z],
      [card.x + 2.5 + [19, 17, 20, 12, 15][i]!, face, z],
      P,
    ),
  );
  out.push(
    `<g data-part="card">${S(k.slabOf(card, 6, 26, P, 2, 0.3), { tone: 'hi', crease: 'lo', lit })}${L(lines.join(''), { tone: 'lo', free: true })}</g>`,
  );
  out.push(
    D(
      [
        at([base.x + 3, base.y + 3, 6]),
        at([base.x + base.w - 3, base.y + 3, 6]),
      ],
      { size: 0.4 },
    ),
  );
  return out.join('');
}

function lamp(lit: boolean) {
  const [x, y] = LAMP;
  const out: string[] = [];
  out.push(S(k.cylinder(x, y, 7, 0, 3, P, 32, 0.5), { tone: 'mid' }));
  out.push(
    D(
      byDepth([
        [x - 4.5, y],
        [x + 4.5, y],
        [x, y - 4.5],
        [x, y + 4.5],
      ]).map(([a, b]) => at([a, b, 3])),
      { size: 0.4 },
    ),
  );
  out.push(
    S(k.cylinder(x, y, 1.6, 3, 26, P, 16), { tone: 'mid', crease: 'none' }),
  );
  out.push(L(k.sideArc(x, y, 1.6, 14, P, 10), { tone: 'lo' }));
  out.push(S(k.cylinder(x, y, 4.8, 29, 1.6, P, 28), { tone: 'mid' }));
  out.push(
    `<g data-part="lamp">${S(k.cylinder(x, y, 4, 30.6, 6, P, 28, 0.4), { tone: 'hi', crease: 'lo', lit })}</g>`,
  );
  out.push(S(k.cylinder(x, y, 4.8, 36.6, 1.4, P, 28), { tone: 'mid' }));
  out.push(D([at([x, y, 38])], { size: 0.6, tone: 'hi' }));
  return out.join('');
}

function post(y: number) {
  const out: string[] = [];
  out.push(S(k.cylinder(0, y, 8, 0, 3, P, 36, 0.5), { tone: 'mid' }));
  out.push(
    D(
      byDepth([
        [-5.5, y],
        [5.5, y],
        [0, y - 5.5],
        [0, y + 5.5],
      ]).map(([a, b]) => at([a, b, 3])),
      { size: 0.4 },
    ),
  );
  out.push(
    S(k.cylinder(0, y, 4.5, 3, BEAM_Z - 3, P, 32), {
      tone: 'mid',
      crease: 'none',
    }),
  );
  out.push(
    L([24, 48, 72].map((z) => k.sideArc(0, y, 4.5, z, P, 16)).join(''), {
      tone: 'faint',
    }),
  );
  out.push(S(k.cylinder(0, y, 6, BEAM_Z - 8, 8, P, 32), { tone: 'mid' }));
  return out.join('');
}

function rowArt(row: Row, lit: boolean) {
  const out: string[] = [];
  const z = PAGE_TOP;
  const span = (y0: number, y1: number, first = false) =>
    S(
      k.slabOf(
        { x: row.x0, y: y0, w: row.x1 - row.x0, d: y1 - y0, r: 0.8 },
        z,
        row.h,
        P,
        2,
        0.3,
      ),
      { tone: 'mid', crease: 'lo', className: 'vb-ink', lit: first && lit },
    );
  const rules = (list: [number, number][], y: number) =>
    list.map(([x, len]) =>
      L(k.lineOnTop([x, y], [x, y + len], z + row.h, P), {
        tone: 'lo',
        free: true,
      }),
    );
  if (row.name === 'cards') {
    const cards: [number, number][] = [
      [-26, -9.4],
      [-8.3, 8.3],
      [9.4, 26],
    ];
    cards.forEach(([y0, y1], i) => {
      out.push(span(y0, y1, i === 0));
      out.push(
        L(
          k.planOutline(
            k.insetPlan(
              { x: row.x0, y: y0, w: row.x1 - row.x0, d: y1 - y0, r: 0.8 },
              1.4,
            ),
            z + row.h,
            P,
            2,
          ),
          { tone: 'faint' },
        ),
      );
    });
    return out.join('');
  }
  out.push(span(-26, 26, true));
  if (row.name === 'nav') {
    out.push(
      D(
        [-8, -2, 4, 10].map((y) => at([32, y, z + row.h])),
        { size: 0.4, tone: 'lo' },
      ),
    );
  } else if (row.name === 'hero') {
    out.push(
      ...rules(
        [
          [23, 34],
          [20, 26],
          [17, 18],
        ],
        -21,
      ),
    );
    out.push(
      S(
        k.slabOf(
          { x: 13.4, y: -21, w: 2, d: 10, r: 0.6 },
          z + row.h,
          0.8,
          P,
          2,
        ),
        { tone: 'mid', crease: 'lo', className: 'vb-ink' },
      ),
    );
  } else if (row.name === 'copy') {
    out.push(
      ...rules(
        [
          [-13, 44],
          [-16, 38],
          [-19, 41],
        ],
        -23,
      ),
    );
  } else {
    out.push(
      D(
        [-18, -12, -6].map((y) => at([-31, y, z + row.h])),
        { size: 0.4, tone: 'lo' },
      ),
    );
  }
  return out.join('');
}

function carriage(s: State) {
  const out = [
    halo(k.haloOf(k.insetPlan(CARRIAGE, 3), CZ, 0.1, P), 'filter:blur(4px)'),
  ];
  out.push(S(k.slabOf(CARRIAGE, CZ, CTOP - CZ, P, 5, 0.6), { tone: 'mid' }));
  out.push(
    D(
      [-34, -12, 12, 34].map((x) =>
        at([x, CARRIAGE.y + CARRIAGE.d - 2.4, CTOP]),
      ),
      { size: 0.4, tone: 'lo' },
    ),
  );
  out.push(
    S(k.slabOf(PAGE, CTOP, 1.6, P, 3, 0.4), {
      tone: 'mid',
      crease: 'lo',
      className: 'vb-page',
    }),
  );
  out.push(
    L(k.planOutline(k.insetPlan(PAGE, 1.6), PAGE_TOP, P, 3), {
      tone: 'faint',
    }),
  );
  out.push(
    D(
      [-25, -23, -21].map((y) => at([36.6, y, PAGE_TOP])),
      { size: 0.45, tone: 'mid' },
    ),
  );
  const handle: Plane = [
    CARRIAGE.x + CARRIAGE.w - 9,
    CARRIAGE.y + CARRIAGE.d + 3,
  ];
  out.push(
    S(
      k.slabOf(
        { x: handle[0] - 2, y: CARRIAGE.y + CARRIAGE.d - 1, w: 4, d: 4, r: 1 },
        CZ + 1,
        3,
        P,
        2,
      ),
      { tone: 'mid', crease: 'none' },
    ),
  );
  out.push(
    S(k.cylinder(handle[0], handle[1] + 1, 3, CZ, 5, P, 20), { tone: 'mid' }),
  );
  out.push(
    L(k.knurl(handle[0], handle[1] + 1, 3, CZ, CZ + 5, 18, P), { tone: 'lo' }),
  );
  ROWS.forEach((row, i) =>
    out.push(
      `<g data-row="${i}" style="opacity:${opacity(s.shown[i]!)}">${rowArt(row, i === s.lit)}</g>`,
    ),
  );
  return out.join('');
}

function head() {
  const out: string[] = [];
  out.push(halo(k.haloOf(PLATEN, 0, 0.1, P), 'filter:blur(5px);opacity:.35'));
  out.push(S(k.slabOf(PLATEN, 0, PLATEN_H, P, 3, 0.5), { tone: 'mid' }));
  for (const y of [-26, 26]) {
    out.push(
      L(k.lineOnTop([PLATEN.x, y], [PLATEN.x + PLATEN.w, y], PLATEN_H, P), {
        tone: 'faint',
      }),
    );
  }
  for (const y of [-ROD_Y, ROD_Y]) {
    out.push(
      S(k.cylinder(0, y, 1.8, PLATEN_H, RODS, P, 16), {
        tone: 'hi',
        crease: 'none',
      }),
    );
  }
  out.push(
    S(k.cylinder(0, 0, 3.6, PLATEN_H, RODS, P, 24), {
      tone: 'hi',
      crease: 'none',
    }),
  );
  out.push(S(k.cylinder(0, 0, 5, PLATEN_H, 2, P, 24), { tone: 'mid' }));
  return out.join('');
}

/** A guide sleeve hanging from the beam, with a seam `seam` above its foot. */
function sleeve(y: number, radius: number, from: number, seam: number) {
  const steps = radius > 4 ? [32, 20] : [20, 12];
  return (
    S(k.cylinder(0, y, radius, from, BEAM_Z - from, P, steps[0]), {
      tone: 'mid',
    }) + L(k.sideArc(0, y, radius, from + seam, P, steps[1]), { tone: 'lo' })
  );
}

function beam() {
  const out: string[] = [];
  out.push(S(k.slabOf(BEAM, BEAM_Z, 9, P, 4, 0.8), { tone: 'mid' }));
  out.push(
    L(k.planOutline(k.insetPlan(BEAM, 3), BEAM_Z + 9, P, 3), {
      tone: 'faint',
    }),
  );
  out.push(
    D(
      [-POST_Y, -ROD_Y, 0, ROD_Y, POST_Y].map((y) => at([0, y, BEAM_Z + 9])),
      { size: 0.5 },
    ),
  );
  out.push(S(k.cylinder(0, 0, 4.4, BEAM_Z + 9, 4, P, 28), { tone: 'mid' }));
  out.push(
    L(k.knurl(0, 0, 4.4, BEAM_Z + 9, BEAM_Z + 13, 26, P), { tone: 'lo' }),
  );
  out.push(D([at([0, 0, BEAM_Z + 13])], { size: 0.5, tone: 'hi' }));
  return out.join('');
}

const opacity = (value: number) => String(+value.toFixed(3));

function svgAt(t: number) {
  const s = stateAt(t);
  return k.figureSvg({
    width: WIDTH,
    height: HEIGHT,
    label:
      'A bench press on a base plate. A prompt card stands at the left; a carriage carries a blank page along two rails under a press head, which stamps the page row by row: nav, hero, cards, copy and footer. At the right a lamp lights when the page passes its check and is published.',
    body: [
      plate(),
      lamp(s.lamp),
      post(-POST_Y),
      rails(),
      front(),
      `<g data-part="carriage" transform="${k.translateAlong(P, [s.x, 0, 0])}">${carriage(s)}</g>`,
      endStop(RAIL_TO),
      promptCard(s.card),
      `<g data-part="head" transform="${k.translateAlong(P, [0, 0, s.z])}">${head()}</g>`,
      sleeve(-ROD_Y, 3.4, 62, 2),
      sleeve(0, 6.5, 54, 3),
      sleeve(ROD_Y, 3.4, 62, 2),
      post(POST_Y),
      beam(),
    ],
  });
}

function motion(svg: SVGSVGElement): Motion {
  const one = (selector: string) => svg.querySelector(selector)!;
  const carriageG = one('[data-part="carriage"]');
  const headG = one('[data-part="head"]');
  const rows = [...svg.querySelectorAll<SVGGElement>('[data-row]')];
  const rowSolids = rows.map((g) => g.querySelector('.iso-solid')!);
  const card = one('[data-part="card"] .iso-solid');
  const lampSolid = one('[data-part="lamp"] .iso-solid');
  let t = 0;
  let scrub: number | null = null;
  let away = 0;
  const draw = (at: number) => {
    const s = stateAt(at);
    carriageG.setAttribute('transform', k.translateAlong(P, [s.x, 0, 0]));
    headG.setAttribute('transform', k.translateAlong(P, [0, 0, s.z]));
    rows.forEach((g, i) => {
      const o = opacity(s.shown[i]!);
      if (g.style.opacity !== o) g.style.opacity = o;
    });
    rowSolids.forEach((g, i) => g.toggleAttribute('data-lit', i === s.lit));
    card.toggleAttribute('data-lit', s.card);
    lampSolid.toggleAttribute('data-lit', s.lamp);
    return s.text;
  };
  return {
    frame(dt) {
      if (away > 0 && (away -= dt) <= 0) scrub = null;
      if (scrub === null) t = (t + dt) % LOOP;
      else t += (scrub - t) * (1 - Math.exp(-dt / 0.12));
      return draw(t);
    },
    pointer(fx) {
      away = 0;
      scrub = Math.min(1, Math.max(0, fx)) * (LOOP - 0.01);
    },
    leave() {
      away = IDLE;
    },
  };
}

export const PRESS: Figure = {
  fig: 'Fig 1',
  title: 'Prompt to site',
  hint: 'Hover to scrub the build',
  caption:
    'You describe the site on a card. vibld lays out a page and builds it row by row, checks the code, and publishes it. Every build is real code you own.',
  keys: {
    lit: 'What vibld is working on right now',
    raised: 'The page: nav, hero, cards, copy, footer',
  },
  svg: svgAt(STILL),
  readout: stateAt(STILL).text,
  motion,
};
