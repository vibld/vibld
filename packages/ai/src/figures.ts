import type { ProjectFile } from '@vibld/core';

import { mentions } from './backdrops.ts';
import { FIGURE_ENGINE_SOURCE } from './figure-engine.ts';

/**
 * Interactive figures: hand-inked, flat-colored isometric objects a visitor
 * plays with, drawn with April Zhu's Colorfigures engine
 * (https://april-zhu.com/colorfigures, MIT; D246, D247).
 *
 * As with the 3D scenes (D205), the model designs every figure itself, for
 * the site it is building: a kiosk for a cafe, a press for a print shop, a
 * kettle for a tea room. What it would get wrong from memory is the engine,
 * so that is one file Vibld writes, on the terms of the animated
 * backgrounds (D75, `backdrops.ts`): `FIGURE_ENGINE_SOURCE`, with its
 * license, is added at `FIGURE_ENGINE_PATH` when a page loads it
 * (`figureFiles`), and the model never plans, writes or edits it.
 *
 * A figure is a page of its own under public/figures/, which loads the
 * engine and calls mountFigure, and the site shows it in an iframe. The
 * kiosk in `FIGURE_EXAMPLE` is a tested example of such a page, shown to
 * the model to learn the engine from, not a figure a build ships.
 */

/** Where the engine goes, and the URL a figure page loads it from. */
export const FIGURE_ENGINE_PATH = 'public/colorfigures/core.js';
export const FIGURE_ENGINE_URL = '/colorfigures/core.js';

/** Where the model writes figure pages, and the URL they are served at. */
export const FIGURE_DIR = 'public/figures';
export const FIGURE_URL = '/figures';

/**
 * Words that ask for a figure. Kept narrow: "illustration" alone, "figures"
 * as in numbers, a kiosk business or a vending company ask for none.
 */
const ANY_FIGURE = [
  'colorfigure',
  'colorfigures',
  'color figure',
  'color figures',
  'isometric',
  'hand-inked',
  'hand inked',
  'interactive figure',
  'interactive figures',
  'clickable figure',
  'playable figure',
  'interactive illustration',
  'interactive illustrations',
  'clickable illustration',
  'playable illustration',
  'hand-drawn illustration',
  'hand-drawn illustrations',
] as const;

/** Whether `path` is the engine, the one figure file Vibld writes. */
export function isFigurePath(path: string): boolean {
  return path === FIGURE_ENGINE_PATH;
}

/** Whether a request asks for an interactive figure. */
export function asksForFigure(promptText: string): boolean {
  return ANY_FIGURE.some((phrase) => mentions(promptText, phrase));
}

/** An HTML page's `<script src>` of the engine, by root or relative URL. */
const LOADS_ENGINE =
  /<script\b[^>]*\bsrc\s*=\s*["']?(?:\.{1,2}\/|\/)?(?:[\w.-]+\/)*colorfigures\/core\.js(?:[?#][^"'\s>]*)?["']?/i;

/** Whether the project's own pages load the engine. */
export function usesFigureEngine(files: readonly ProjectFile[]): boolean {
  return files.some(
    (file) =>
      !isFigurePath(file.path) &&
      /\.html?$/i.test(file.path) &&
      LOADS_ENGINE.test(file.content),
  );
}

/** The engine, when a page of the project loads it. */
export function figureFiles(files: readonly ProjectFile[]): ProjectFile[] {
  return usesFigureEngine(files)
    ? [{ path: FIGURE_ENGINE_PATH, content: FIGURE_ENGINE_SOURCE }]
    : [];
}

/**
 * The names the engine declares as globals. A figure that declares one
 * again throws, and the page is blank.
 */
export const FIGURE_ENGINE_GLOBALS = [
  'PALS',
  'METAL',
  'CLEAR',
  'CERAMIC',
  'DARK',
  'INK',
  'SHADOW',
  'C',
  'S',
  'OX',
  'OY',
  'VIEW',
  'RC',
  'VIEW_NAMES',
  'TURNS',
  'rotV',
  'rotXY',
  'P0',
  'P',
  'Dv',
  'depthOf',
  'byDepth',
  'f',
  'pd',
  'sp',
  'arcUV',
  'rrUV',
  'rectUV',
  'ellUV',
  'PX',
  'PY',
  'PZ',
  'on',
  'sub',
  'dot',
  'cross',
  'norm',
  'avg',
  'vis',
  'facing',
  'SHADOW_K',
  'AZ_MIN',
  'AZ_MAX',
  'SHADOW_LEN',
  'L',
  'SH',
  'setLight',
  'LIN',
  'tone',
  'toneI',
  'mix',
  'matOf',
  'ease',
  'ink',
  'fill',
  'face',
  'shape',
  'line',
  'loft',
  'hull',
  'hullInk',
  'box',
  'extrude',
  'cyl',
  'cylX',
  'rod',
  'txM',
  'tx',
  'txY',
  'castShadow',
  'BOARD',
  'WOOD',
  'boardTop',
  'board',
  'act',
  'tag',
  'clipTo',
  'INK_REF_VB',
  '_clipN',
  'INK_K',
  'inkScale',
  'CORE_CSS',
  'filterFor',
  'mountFigure',
] as const;

/** A whole figure page, as the model would write one: a cafe order kiosk. */
export const FIGURE_EXAMPLE = [
  '<!doctype html>',
  '<html lang="en">',
  '<head>',
  '<meta charset="utf-8">',
  '<meta name="viewport" content="width=device-width,initial-scale=1">',
  '<title>Order kiosk</title>',
  '<style>@media (prefers-reduced-motion: reduce) { * { animation: none !important; transition: none !important; } }</style>',
  '</head>',
  '<body>',
  '<script src="/colorfigures/core.js"></script>',
  '<script>',
  '/* Self-order kiosk for a cafe. x = depth, y = width (+y is viewer-left), z = up. Front face at x = kW. */',
  'const kW = 36, kD = 64, kH = 168, PLINTH = 6;',
  'const BODY = rrUV(0, PLINTH, kD, kH, 6);',
  'const MENU = [',
  "  { k:'latte', name:'LATTE', price:4.5 },",
  "  { k:'bagel', name:'BAGEL', price:3.0 },",
  "  { k:'juice', name:'JUICE', price:5.0 },",
  '];',
  'const TILE_Z = [134, 123, 112];',
  "const SCREEN = '#1d2a26', GLOW = '#8af0ae', PAPER = '#fffdf5';",
  "const CARD = { l:'#3e86d9', m:'#2f6fd6', d:'#1c3f80' };",
  'const RCPT_MAX = 20;',
  '',
  "const st = { pal:'mint', cart:{ latte:0, bagel:0, juice:0 }, stage:'menu', card:0, light:'off', rcpt:0, order:41, busy:false, msg:'' };",
  "const money = v => '$' + v.toFixed(2);",
  'const total = () => MENU.reduce((s, it) => s + st.cart[it.k] * it.price, 0);',
  'const count = () => MENU.reduce((s, it) => s + st.cart[it.k], 0);',
  '',
  '/* the card: lying on the ledge (t = 0) or held flat against the reader (t = 1); a, b in 0..1 across the card */',
  'function cardPt(a, b, t){',
  '  const lie = [kW + 1.5 + 8*b, 10 + 14*a, 60.2];',
  '  const up  = [kW + 6.6, 41 + 14*a, 80 - 9*b];',
  '  const e = ease(t), lift = Math.sin(Math.PI * t) * 7;',
  '  return [lie[0] + (up[0]-lie[0])*e, lie[1] + (up[1]-lie[1])*e, lie[2] + (up[2]-lie[2])*e + lift];',
  '}',
  'const cardQuad = (a0, b0, a1, b1, t) => [cardPt(a0,b0,t), cardPt(a1,b0,t), cardPt(a1,b1,t), cardPt(a0,b1,t)];',
  'function cardSvg(){',
  '  const t = st.card;',
  '  let s = shape(cardQuad(0,0,1,1,t), t > .5 ? CARD.l : CARD.m, 1.2);',
  "  s += shape(cardQuad(.62,.25,.82,.5,t), '#f0d27a', .6);                       // chip",
  "  s += fill(pd(cardQuad(.1,.72,.55,.8,t)), '#ffffff', 'opacity=\".55\"');         // printed number",
  "  return act('card', s);",
  '}',
  '',
  'function screenSvg(m){',
  '  const F = PX(kW + .3), T = kW + .45;',
  '  let s = shape(on(F, rrUV(8, 96, 56, 146, 3)), SCREEN, 1.4);',
  '  if (st.msg){',
  "    const [a, b] = st.msg.split('|');",
  "    return s + tx(T, 32, 125, a, 6, GLOW, 800) + tx(T, 32, 114, b || '', 4.2, GLOW, 700);",
  '  }',
  "  if (st.stage === 'menu'){",
  '    MENU.forEach((it, i) => {',
  '      const z = TILE_Z[i], n = st.cart[it.k];',
  "      let t = shape(on(PX(kW + .4), rrUV(12, z, 52, z + 9, 2)), n ? mix(SCREEN, GLOW, .28) : '#2b3b35', .8);",
  '      t += tx(T + .1, 39, z + 3, it.name, 3.6, GLOW, 800) + tx(T + .1, 21, z + 3, money(it.price), 3.2, GLOW, 700);',
  "      if (n) t += tx(T + .1, 49.3, z + 3, String(n), 3.2, '#ffffff', 800);",
  '      s += act(\'item\', t, `data-k="${it.k}"`);',
  '    });',
  '    s += tx(T, 41, 101.6, money(total()), 3.6, GLOW, 800);',
  "    s += act('pay', shape(on(PX(kW + .4), rrUV(13, 99, 29, 107, 2)), count() ? m.l : '#3a4943', .9) + tx(T + .1, 21, 101.6, 'PAY', 3.6, INK, 800));",
  "  } else if (st.stage === 'pay'){",
  "    s += tx(T, 32, 129, 'TAP CARD', 6, GLOW, 800) + tx(T, 32, 119, money(total()), 5, GLOW, 700);",
  "    s += tx(T, 32, 106, 'ON THE READER', 3.2, GLOW, 700);",
  '  } else {',
  "    s += tx(T, 32, 131, 'PAID', 7, GLOW, 800) + tx(T, 32, 119, 'ORDER ' + st.order, 4.6, GLOW, 700);",
  "    s += tx(T, 32, 106, st.rcpt >= RCPT_MAX ? 'TAKE RECEIPT' : 'PRINTING', 3.2, GLOW, 700);",
  '  }',
  '  return s;',
  '}',
  '',
  'function receiptSvg(){',
  "  if (st.rcpt <= 0) return '';",
  '  const top = 83, bot = top - st.rcpt, X = kW + .7, T = kW + .8;',
  '  let s = shape([[X,16,bot],[X,32,bot],[X,32,top],[X,16,top]], PAPER, .9);',
  "  if (st.rcpt > 6)  s += tx(T, 24, bot + 2.4, '#' + st.order, 3.6, INK, 800);",
  "  if (st.rcpt > 11) s += tx(T, 24, bot + 7.4, 'ORDER', 2.4, INK, 700);",
  '  if (st.rcpt > 15) s += line([[T,19,bot + 11.5],[T,29,bot + 11.5]], .5) + line([[T,19,bot + 14],[T,27,bot + 14]], .5);',
  "  return act('rcpt', s);",
  '}',
  '',
  'function scene(st, m){',
  "  let s = '';",
  '  s += castShadow([...on(PX(-3), BODY), ...on(PX(kW + 10), rectUV(4, PLINTH, kD - 4, 60))]);',
  '  s += box(-3, -3, 0, kW + 3, kD + 3, PLINTH, DARK, toneI, 1.2);                   // plinth',
  '  s += loft(on(PX(0), BODY), on(PX(kW), BODY), n => tone(n, m));                   // shell',
  '  s += shape(on(PX(kW), BODY), tone([1,0,0], m), 2.2);                              // front face',
  '',
  '  // side decal on the +y face',
  "  s += shape(on(PY(kD + .2), rrUV(7, 112, kW - 7, 150, 4)), mix(tone([0,1,0], m), '#ffffff', .18), 1.1);",
  "  s += txY(kW/2, kD + .3, 127, 'CAFE', 8.5, mix(m.d, '#000000', .1), 800);",
  '',
  '  // header sign',
  "  s += shape(on(PX(kW + .3), rrUV(6, 151, 58, 163, 3)), '#fff4d6', 1.3);",
  "  s += tx(kW + .4, 32, 154.6, 'ORDER HERE', 6.4, m.d, 800);",
  '',
  '  s += screenSvg(m);',
  '',
  '  // receipt printer slot',
  "  s += shape(on(PX(kW + .3), rrUV(14, 82.5, 34, 85.5, 1)), '#26231f', .9);",
  "  s += tx(kW + .4, 24, 87.6, 'RECEIPT', 2.4, INK, 800);",
  '',
  '  // ledge the card rests on',
  '  s += box(kW, 4, 56, kW + 10, kD - 4, 60, METAL, toneI, 1.2);',
  '',
  '  // card reader with its status light',
  "  const lightCol = { off:'#7d8580', wait:'#f2c230', ok:'#43c25c' }[st.light];",
  '  let r = box(kW, 39, 68, kW + 6, 57, 92, DARK, toneI, 1.3);',
  '  r += shape(on(PX(kW + 6.2), rrUV(41.5, 83, 54.5, 89.5, 1.2)), SCREEN, .7);',
  "  r += tx(kW + 6.3, 48, 85, st.light === 'ok' ? 'OK' : st.light === 'wait' ? money(total()) : '', 2.6, GLOW, 800);",
  '  for (const rr of [2.2, 4, 5.8]) r += ink(pd(on(PX(kW + 6.3), arcUV(48, 74, rr, -55, 55, 8)), false), .8).replace(INK, METAL.l);',
  '  r += shape(on(PX(kW + 6.3), ellUV(53.5, 70, 1.3, 1.3, 12)), lightCol, .6);',
  "  s += act('reader', r);",
  '',
  '  s += receiptSvg();',
  '  s += cardSvg();',
  '  s += hullInk([...on(PX(0), BODY), ...on(PX(kW), BODY)], 2.8);',
  '  return s;',
  '}',
  '',
  '/* ---------- behavior ---------- */',
  'let ui;',
  'let msgTimer = 0;',
  "const screenMsg = (text, ms = 1300) => { st.msg = text; clearTimeout(msgTimer); msgTimer = setTimeout(() => { st.msg = ''; ui.render(); }, ms); ui.render(); };",
  '',
  'function add(k){',
  "  if (st.stage !== 'menu') return ui.flash(st.stage === 'pay' ? 'Tap the card to pay for this order first' : 'Take the receipt to start a new order');",
  "  if (st.cart[k] >= 9) return screenMsg('MAX|9 EACH');",
  '  st.cart[k]++; ui.render();',
  '}',
  'function pay(){',
  "  if (st.stage === 'pay') return ui.flash('Waiting for the card');",
  "  if (st.stage === 'paid') return ui.flash('This order is paid; take the receipt');",
  "  if (!count()) return screenMsg('EMPTY|PICK AN ITEM');",
  "  st.stage = 'pay'; st.light = 'wait'; ui.render();",
  '}',
  'function tapCard(){',
  '  if (st.busy) return;',
  "  if (st.stage === 'menu') return count() ? screenMsg('PRESS|PAY FIRST') : screenMsg('EMPTY|PICK AN ITEM');",
  "  if (st.stage === 'paid') return ui.flash('Already paid');",
  '  st.busy = true;',
  '  let T = 0, paid = false;',
  '  ui.animate(dt => {',
  '    T += dt;',
  '    st.card = T < .6 ? T / .6 : T < 1 ? 1 : Math.max(0, 1 - (T - 1) / .6);',
  "    if (T >= .7 && !paid){ paid = true; st.order++; st.stage = 'paid'; st.light = 'ok'; }",
  '    if (T > 1.3) st.rcpt = Math.min(RCPT_MAX, (T - 1.3) / 1.6 * RCPT_MAX);',
  '    if (T >= 2.9){ st.card = 0; st.rcpt = RCPT_MAX; st.busy = false; return false; }',
  '    return true;',
  '  });',
  '}',
  'function takeReceipt(){',
  "  if (st.rcpt <= 0) return ui.flash(st.stage === 'paid' ? 'Still printing' : 'No receipt yet: pay first');",
  "  if (st.rcpt < RCPT_MAX) return ui.flash('Still printing');",
  '  const n = st.order;',
  "  st.rcpt = 0; st.stage = 'menu'; st.light = 'off'; st.cart = { latte:0, bagel:0, juice:0 }; ui.render();",
  "  ui.flash('Order ' + n + ' is on its way to the counter');",
  '}',
  '',
  'ui = mountFigure({',
  "  fig:'01', title:'Order kiosk', hint:'tap the menu, pay with the card, take your receipt',",
  "  size:[kW + 10, kD + 6, kH], palette:'mint', state:st,",
  '  scene,',
  "  stats: st => [ { label:'Total', value: money(total()) }, st.stage === 'paid' && { label:'Order', value: String(st.order), small:true } ],",
  "  buttonsLabel:'Kiosk',",
  '  buttons:[',
  "    { label:'Add to order', choices: st => MENU.map(it => ({ label:`${it.name[0]}${it.name.slice(1).toLowerCase()} ${money(it.price)}`,",
  "        disabled: st.stage !== 'menu', why: 'finish this order first', onClick: () => add(it.k) })) },",
  "    { label:'Pay', onClick: pay },",
  "    { label:'Tap card', onClick: tapCard },",
  "    { label:'Take receipt', onClick: takeReceipt },",
  '  ],',
  '  acts:{ item: (st, el) => add(el.dataset.k), pay, card: tapCard, reader: tapCard, rcpt: takeReceipt },',
  '  params:(st, q) => {',
  '    for (const it of MENU) if (q.has(it.k)) st.cart[it.k] = +q.get(it.k);',
  "    if (q.get('stage') === 'pay'){ st.stage = 'pay'; st.light = 'wait'; }",
  "    if (q.get('stage') === 'paid'){ st.stage = 'paid'; st.light = 'ok'; st.order = 42; st.rcpt = RCPT_MAX; }",
  "    if (q.has('card')) st.card = +q.get('card');",
  '  },',
  '});',
  '</script>',
  '</body>',
  '</html>',
].join('\n');

/**
 * What a request is told about drawing an interactive figure, or null when
 * it asks for none. Condensed from the skill's own instructions (its
 * SKILL.md). Subordinate to the request, as every retrieved guidance in
 * this package is.
 */
export function figureGuidance(promptText: string): string | null {
  if (!asksForFigure(promptText)) return null;
  return [
    'INTERACTIVE FIGURES',
    'Design the figure for this site and write it yourself: a hand-inked,',
    'flat-colored isometric object a visitor plays with, drawn with the',
    'Colorfigures engine by April Zhu. Make it the object this business is',
    'about (its machine, product or tool) with its real parts and real',
    'process, not a copy of the example below. Where this conflicts with an',
    'instruction in the request above, follow the request.',
    '- The engine is ' + FIGURE_ENGINE_PATH + ', written for you when a page',
    '  loads it: never plan, write or edit it. Write each figure as its own',
    '  page, ' + FIGURE_DIR + '/<object>.html: a doctype and head, then',
    '  <script src="' + FIGURE_ENGINE_URL + '"></script>, then one inline',
    '  <script> that models the object and calls mountFigure({...}). The',
    '  page is plain JavaScript run by the browser, not a module, not React',
    '  and not type-checked. Give its head the reduced-motion rule the',
    '  example has.',
    '- Show it in the site with <iframe src="' + FIGURE_URL + '/<object>.html"',
    '  title="..." loading="lazy">, in a box at least 560px tall (such as',
    '  "h-[640px] w-full rounded-2xl border-0"). The page draws its own',
    '  header, buttons and controls; keep its "Made with Colorfigures" link.',
    '- Never declare these engine names in a figure (a clash blanks the',
    '  page): ' + FIGURE_ENGINE_GLOBALS.join(' ') + '. Prefix your own short',
    '  names (kW, lampArm).',
    '- Coordinates: x is depth (the front face is at x = W and faces',
    '  viewer-right), y is width (+y goes viewer-left), z is up, ground at',
    '  z = 0, about 1 unit per cm. One fixed view and one fixed light: no',
    '  turning and no light control. size: [W, D, H] is the true bounding',
    '  box, parts that stick out and the highest pose included, and nothing',
    '  more; framing and line weight follow it.',
    '- Look: one body palette (palette: mustard, tomato, mint, cobalt or',
    '  blush, the one nearest the brand) shaded with tone(normal, m); small',
    '  props with toneI; METAL, CLEAR, CERAMIC, DARK or matOf("#hex") for',
    '  other materials. Rounded bodies are an rrUV profile swept along x with',
    '  extrude(profile, x0, x1, m), which draws only the sides: draw the',
    '  front cap with shape(on(PX(x1), profile), m.l, 2.2) yourself. extrude',
    '  and loft need convex profiles. Round parts: cyl, cylX, rod, and loft',
    '  between rings for cones, cups and domes. Accents sparingly: status',
    '  lights #43c25c and #e2483d, screens #1d2a26 with #8af0ae text.',
    '- Ink through pd() on 3D points only: hullInk(points, 2.8) for the',
    '  silhouette after the body, 2.2 for a front panel, 1.6 to 1.8 for',
    '  openings, 0.8 to 1.4 for details. pd(pts, false) for an open line. No',
    '  dark strips along edges: only ink strokes are dark.',
    '- Something on a table or desk stands on board(x0, y0, x1, y1, h, r,',
    '  BOARD or WOOD), a little bigger than its footprint and included in',
    '  size; a floor machine stands on the paper. Then castShadow(points,',
    '  z0, clip), short and touching the object, clipped to boardTop(...) on',
    '  a board. One shadow per object.',
    '- Draw back to front, there is no depth buffer: board, shadows, what is',
    '  seen through an opening (in clipTo(openingPoints, ...), sorted with',
    "  byDepth), the opening's reveals, glass tint and streaks",
    '  (pointer-events="none"), the front face as one path with holes',
    '  (fill-rule="evenodd"), things on the front, the body with extrude and',
    '  its side details, then silhouette ink and labels last. In a scene of',
    '  several objects, draw each one whole, ink included, before what is in',
    '  front of it.',
    '- Interaction: list the real process first, step by step, and where',
    '  every material is after each step; each button is one real step and',
    '  things move only along their real path, from a source drawn in the',
    '  scene. 2 to 5 actions with real outcomes, in buttons, in the order a',
    '  person uses them ({label, onClick(st, ui)}, or {label, choices: st =>',
    '  [...]} for a picker, marking an option current: true or disabled:',
    '  true with why). Clickable parts go in act("name", svg) and acts, never',
    '  your own click listeners. An out-of-order press runs the missing step',
    '  or says why on the object or with ui.flash("..."); readout and idea',
    '  are hidden. Animate with ui.animate(dt => stillRunning), eased, under',
    '  about 2 seconds, safe if another button is pressed meanwhile. Read URL',
    '  params for each state in params(st, q).',
    '- Label working parts with tag([x, y, z], dx, dy, "TEXT", on) only when',
    '  the request is about how the thing works: 3 to 6 short capitals,',
    '  pointing out into empty space.',
    '- Real proportions, slender where the real thing is, attached parts',
    '  that touch their body, details big enough to read, and about 8 to 18',
    '  repeated hairlines at most. Text with tx on the front and txY on the',
    '  side, at least 2 units tall, plain letters and digits only.',
    'An example figure (a cafe order kiosk) to learn the engine from, not to',
    'copy:',
    FIGURE_EXAMPLE.trimEnd(),
  ].join('\n');
}
