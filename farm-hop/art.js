/**
 * All Farm Hop artwork, drawn with Canvas 2D.
 * No image files: WebGL refuses textures loaded from file://, and this keeps every edge crisp.
 *
 * Convention: a part is { box: [x0, y0, x1, y1], draw(c) } in world units, y pointing DOWN,
 * with 0,0 at the part's pivot (hip, neck, wing joint...).
 */
(() => {
  'use strict';

  const { INK, SKIN, face } = window.Adi;
  const LINE = 0.085;
  const TAU = Math.PI * 2;

  /* ---------- Pen helpers ---------- */

  const ell = (x, y, rx, ry = rx, rot = 0) => (c) => c.ellipse(x, y, rx, ry, rot, 0, TAU);
  const rrect = (x, y, w, h, r) => (c) => c.roundRect(x, y, w, h, r);
  const svg = (d) => new Path2D(d);

  /** Ring of bumps: wool, clouds, bushes. */
  const puff = (x, y, rx, ry, n, bump) => (c) => {
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * TAU, m = a - Math.PI / n, k = 1 + bump;
      const px = x + Math.cos(a) * rx, py = y + Math.sin(a) * ry;
      if (!i) c.moveTo(px, py);
      else c.quadraticCurveTo(x + Math.cos(m) * rx * k, y + Math.sin(m) * ry * k, px, py);
    }
    c.closePath();
  };

  const withPath = (path) => {
    if (path instanceof Path2D) return path;
    const p = new Path2D(); path(p); return p;
  };

  /** Soft chalk strokes that stop flat fills looking like clip art. */
  function chalk(c, alpha = 0.16) {
    c.save();
    c.strokeStyle = `rgba(255,255,255,${alpha})`; c.lineWidth = 0.05; c.lineCap = 'round';
    for (let i = -14; i < 14; i++) {
      const x = i * 0.31 + Math.sin(i * 12.9) * 0.1, y = Math.sin(i * 7.7) * 0.9;
      c.beginPath(); c.moveTo(x, y); c.lineTo(x + 0.22, y - 0.34); c.stroke();
    }
    c.restore();
  }

  /** Fill, decorate inside the shape, then ink the outline on top. */
  function shape(c, path, fill, { inside, line = LINE, stroke = INK, texture = true } = {}) {
    const p = withPath(path);
    c.lineJoin = c.lineCap = 'round';
    c.fillStyle = fill; c.fill(p);
    c.save(); c.clip(p);
    if (texture) chalk(c);
    inside?.(c);
    c.restore();
    if (line) { c.strokeStyle = stroke; c.lineWidth = line; c.stroke(p); }
  }

  const blob = (c, path, fill) => { c.fillStyle = fill; c.fill(withPath(path)); };

  function stroke(c, d, width = LINE, color = INK) {
    c.lineJoin = c.lineCap = 'round'; c.strokeStyle = color; c.lineWidth = width; c.stroke(svg(d));
  }

  /** Coloured line with an ink edge, for tails and ropes. */
  function rope(c, d, width, color) { stroke(c, d, width + LINE * 2, INK); stroke(c, d, width, color); }

  function eyes(c, { gap, y, r = 0.105, x = 0 }, state) {
    for (const s of [-1, 1]) {
      const ex = x + s * gap;
      if (state === 'blink') {
        c.strokeStyle = INK; c.lineWidth = 0.065; c.lineCap = 'round';
        c.beginPath(); c.arc(ex, y - 0.02, r, 0.25, Math.PI - 0.25); c.stroke();
      } else {
        blob(c, ell(ex, y, r * 0.85, r * 1.15), INK);
        blob(c, ell(ex + r * 0.25, y - r * 0.4, r * 0.32), '#fff');
      }
    }
  }

  function mouth(c, x, y, w, state) {
    if (state === 'talk') {
      const p = withPath((q) => {
        q.moveTo(x - w, y); q.quadraticCurveTo(x, y + w * 0.35, x + w, y);
        q.quadraticCurveTo(x + w * 0.8, y + w * 1.5, x, y + w * 1.5);
        q.quadraticCurveTo(x - w * 0.8, y + w * 1.5, x - w, y);
      });
      shape(c, p, '#8c2f35', { line: 0.06, texture: false, inside: () => blob(c, ell(x, y + w * 1.45, w * 0.6, w * 0.5), '#f08a8a') });
    } else {
      stroke(c, `M${x - w} ${y} Q${x} ${y + w * 0.9} ${x + w} ${y}`, 0.06);
    }
  }

  const cheeks = (c, gap, y) => {
    for (const s of [-1, 1]) blob(c, ell(s * gap, y, 0.13, 0.085), 'rgba(238,108,104,.45)');
  };

  /** Draw once per side; `s` flips x. */
  function mirror(c, fn) {
    for (const s of [-1, 1]) { c.save(); c.scale(s, 1); fn(s); c.restore(); }
  }

  /* ---------- Limb builders ---------- */

  const leg = (w, h, fill, foot, footH = 0.2) => ({
    box: [-w, -0.3, w, h + 0.1],
    draw(c) {
      shape(c, rrect(-w / 2, -0.2, w, h + 0.2, 0.12), fill, {
        inside: () => { c.fillStyle = foot; c.fillRect(-w, h - footH, w * 2, footH + 0.1); stroke(c, `M${-w} ${h - footH} L${w} ${h - footH}`, 0.06); },
      });
    },
  });

  const birdLeg = (h, color) => ({
    box: [-0.4, -0.2, 0.5, h + 0.15],
    draw(c) { rope(c, `M0 -.1 L0 ${h - 0.05} M-.18 ${h} L0 ${h - 0.06} L.3 ${h}`, 0.09, color); },
  });

  const body = (rx, ry, fill, inside, path) => ({
    box: [-rx - 0.35, -ry - 0.35, rx + 0.35, ry + 0.35],
    draw: (c) => shape(c, path || ell(0, 0, rx, ry), fill, { inside }),
  });

  /* ---------- Animals ----------
   * top: height Adi lands at. Positions are in world units, y UP, relative to the ground under the animal. */

  const HEAD = [-1.35, -1.45, 1.35, 1.35];

  const ANIMALS = [
    {
      name: 'Cow', top: 2.62,
      body: { at: [0, 1.85], ...body(1.45, 0.86, '#fffaf0', (c) => {
        blob(c, svg('M-1.6 -1 Q-.7 -1.1 -.62 -.45 Q-.75 .05 -1.6 .1 Z'), '#54423f');
        blob(c, svg('M-.1 -1 Q.75 -1 .6 -.4 Q.3 -.1 .02 -.42 Z'), '#54423f');
        blob(c, ell(-0.2, 0.62, 0.34, 0.24), '#54423f');
      }) },
      legs: { x: [-0.98, -0.5, 0.5, 0.95], y: 1.25, ...leg(0.44, 1.25, '#fffaf0', '#6b5551') },
      tail: { at: [-1.38, 2.15], box: [-0.8, -0.2, 0.2, 1.4], draw(c) {
        rope(c, 'M0 0 Q-.45 .1 -.4 .85', 0.09, '#fffaf0'); shape(c, ell(-0.4, 1, 0.14, 0.24), '#54423f');
      } },
      head: { at: [1.3, 2.62], box: HEAD, draw(c, s) {
        mirror(c, () => {
          shape(c, svg('M.34 -.62 Q.42 -1.08 .74 -1.06 Q.72 -.78 .62 -.52 Z'), '#e9cf9a');
          shape(c, ell(0.86, -0.28, 0.34, 0.18, 0.3), '#54423f', { inside: () => blob(c, ell(0.86, -0.25, 0.2, 0.09, 0.3), '#e7a49c') });
        });
        shape(c, svg('M0 -.78 C.5 -.78 .7 -.45 .66 0 C.64 .5 .5 .8 0 .8 C-.5 .8 -.64 .5 -.66 0 C-.7 -.45 -.5 -.78 0 -.78Z'), '#fffaf0', {
          inside: () => blob(c, svg('M-.9 -1 L-.12 -1 Q-.02 -.2 -.3 .22 L-.9 .3Z'), '#54423f') });
        blob(c, ell(-0.32, -0.14, 0.17, 0.19), '#fffaf0');
        shape(c, ell(0, 0.5, 0.66, 0.4), '#f3b5a9');
        blob(c, ell(-0.24, 0.38, 0.06, 0.08), INK); blob(c, ell(0.24, 0.38, 0.06, 0.08), INK);
        mouth(c, 0, 0.6, 0.2, s); eyes(c, { gap: 0.32, y: -0.13 }, s);
      } },
    },
    {
      name: 'Pig', top: 2.2,
      body: { at: [0, 1.4], ...body(1.4, 0.88, '#f6a8a6', (c) => {
        blob(c, ell(0.1, 0.8, 1.1, 0.42), '#fbc6c0'); blob(c, ell(-0.55, -0.3, 0.26, 0.2), '#ea8f90'); blob(c, ell(-0.12, -0.62, 0.15, 0.11), '#ea8f90');
      }) },
      legs: { x: [-0.88, -0.42, 0.45, 0.88], y: 0.75, ...leg(0.44, 0.75, '#f6a8a6', '#a85d62', 0.18) },
      tail: { at: [-1.36, 1.7], box: [-0.8, -0.6, 0.2, 0.5], draw: (c) => rope(c, 'M0 0 C-.5 .1 -.55 -.4 -.28 -.35 C-.05 -.3 -.2 .12 -.55 -.05', 0.09, '#f6a8a6') },
      head: { at: [1.18, 2], box: HEAD, draw(c, s) {
        mirror(c, () => shape(c, svg('M.2 -.62 Q.5 -1.1 .86 -.98 Q.9 -.5 .62 -.3 Z'), '#ea8f90'));
        shape(c, ell(0, 0, 0.8, 0.74), '#f6a8a6'); cheeks(c, 0.55, 0.22);
        shape(c, ell(0, 0.16, 0.34, 0.25), '#ee9293');
        blob(c, ell(-0.12, 0.16, 0.055, 0.09), '#8c4a50'); blob(c, ell(0.12, 0.16, 0.055, 0.09), '#8c4a50');
        mouth(c, 0, 0.47, 0.17, s); eyes(c, { gap: 0.38, y: -0.2 }, s);
      } },
    },
    {
      name: 'Sheep', top: 2.72,
      body: { at: [0, 1.75], ...body(1.55, 1.1, '#fff6e4', (c) => {
        c.strokeStyle = '#e2cfae'; c.lineWidth = 0.07;
        for (const [x, y] of [[-0.8, -0.3], [-0.25, 0.2], [0.35, -0.35], [-0.85, 0.4], [0.5, 0.45], [-0.2, -0.65]]) {
          c.beginPath(); c.arc(x, y, 0.19, 0.3, 3.4); c.stroke();
        }
      }, puff(0, 0, 1.36, 0.88, 12, 0.24)) },
      legs: { x: [-0.8, -0.4, 0.42, 0.8], y: 1, ...leg(0.32, 1, '#6d5a5c', '#3f3233', 0.15) },
      tail: { at: [-1.4, 2], box: [-0.6, -0.4, 0.4, 0.5], draw: (c) => shape(c, puff(-0.12, 0, 0.26, 0.22, 7, 0.3), '#fff6e4') },
      head: { at: [1.28, 2.4], box: HEAD, draw(c, s) {
        mirror(c, () => shape(c, ell(0.72, -0.02, 0.34, 0.15, 0.45), '#6d5a5c'));
        shape(c, svg('M0 -.6 C.45 -.6 .56 -.25 .52 .1 C.48 .5 .3 .74 0 .74 C-.3 .74 -.48 .5 -.52 .1 C-.56 -.25 -.45 -.6 0 -.6Z'), '#7d696a');
        shape(c, puff(0, -0.5, 0.56, 0.28, 9, 0.32), '#fff6e4');
        for (const g of [-0.22, 0.22]) blob(c, ell(g, 0.04, 0.155, 0.18), '#fff');
        blob(c, svg('M-.1 .32 Q0 .28 .1 .32 L0 .42Z'), INK);
        mouth(c, 0, 0.5, 0.13, s); eyes(c, { gap: 0.22, y: 0.05, r: 0.095 }, s);
      } },
    },
    {
      name: 'Duck', top: 1.86, bird: true,
      body: { at: [-0.05, 1.28], ...body(1.4, 0.95, '#ffd65c', (c) => blob(c, ell(0.2, 0.75, 1, 0.4), '#ffe694'),
        svg('M-1.5 -.62 Q-1.05 -.3 -.6 -.55 Q.1 -.72 .7 -.45 Q1.22 -.1 1 .4 Q.6 .88 -.15 .84 Q-1.25 .8 -1.5 -.62Z')) },
      legs: { x: [-0.2, 0.3], y: 0.55, ...birdLeg(0.55, '#f08b3a') },
      wing: { at: [0.18, 1.35], box: [-1.2, -0.5, 0.4, 0.8], draw(c) {
        shape(c, svg('M.15 -.1 Q-.1 -.35 -.55 -.18 L-.98 -.12 L-.8 .1 L-.88 .32 L-.6 .34 Q-.1 .6 .15 .25 Q.25 .05 .15 -.1Z'), '#f7bd3a');
      } },
      head: { at: [0.95, 2.3], box: HEAD, draw(c, s) {
        shape(c, svg('M-.1 -.6 Q-.3 -1 -.02 -1.05 Q0 -.85 .16 -.98 Q.26 -.82 .1 -.6Z'), '#ffd65c');
        shape(c, ell(0, 0, 0.7, 0.66), '#ffd65c'); cheeks(c, 0.48, 0.2);
        if (s === 'talk') shape(c, svg('M-.26 .22 Q0 .72 .26 .22Z'), '#c9572c');
        shape(c, svg('M-.36 .2 Q-.2 .02 0 .06 Q.2 .02 .36 .2 Q0 .42 -.36 .2Z'), '#f08b3a');
        eyes(c, { gap: 0.3, y: -0.14 }, s);
      } },
    },
    {
      name: 'Horse', top: 2.86,
      body: { at: [0, 2.12], ...body(1.45, 0.8, '#b8713f', (c) => blob(c, ell(0.1, 0.72, 1.1, 0.34), '#cf8d57')) },
      legs: { x: [-1.0, -0.58, 0.58, 0.98], y: 1.55, ...leg(0.38, 1.55, '#b8713f', '#fff3df', 0.42) },
      tail: { at: [-1.36, 2.45], box: [-1, -0.3, 0.3, 1.7], draw: (c) => shape(c, svg('M.05 -.05 Q-.6 -.2 -.72 .6 Q-.78 1.15 -.5 1.45 Q-.48 1.1 -.3 1.2 Q-.3 .6 .08 .25Z'), '#4d3430') },
      head: { at: [1.3, 3.08], box: [-1.35, -1.45, 1.35, 1.6], draw(c, s) {
        shape(c, svg('M-.2 -.85 Q-.95 -.7 -.82 .1 L-.98 .3 L-.76 .45 L-.8 .8 Q-.5 .8 -.4 .4Z'), '#4d3430');
        mirror(c, () => shape(c, svg('M.16 -.62 Q.2 -1.1 .46 -1.2 Q.62 -.8 .46 -.48Z'), '#b8713f'));
        shape(c, svg('M0 -.74 C.42 -.74 .56 -.4 .5 0 C.46 .3 .5 .5 .46 .78 C.4 1.12 -.4 1.12 -.46 .78 C-.5 .5 -.46 .3 -.5 0 C-.56 -.4 -.42 -.74 0 -.74Z'), '#b8713f', {
          inside: () => { blob(c, svg('M-.1 -.3 Q0 -.5 .1 -.3 L.16 .5 L-.16 .5Z'), '#fff3df'); blob(c, ell(0, 0.86, 0.6, 0.42), '#e2b48a'); } });
        shape(c, svg('M-.34 -.62 Q-.1 -1.12 .3 -.86 Q.2 -.5 .04 -.28 Q-.02 -.46 -.14 -.32 Q-.18 -.5 -.34 -.62Z'), '#4d3430');
        blob(c, ell(-0.18, 0.66, 0.05, 0.07), INK); blob(c, ell(0.18, 0.66, 0.05, 0.07), INK);
        mouth(c, 0, 0.82, 0.16, s); eyes(c, { gap: 0.3, y: -0.05 }, s);
      } },
    },
    {
      name: 'Goat', top: 2.42,
      body: { at: [0, 1.7], ...body(1.3, 0.78, '#a9b3bd', (c) => {
        blob(c, svg('M-.35 -1 L.45 -1 L.55 1 L-.25 1Z'), '#eef1f2'); blob(c, ell(-1.1, 0.5, 0.5, 0.4), '#8a95a1');
      }) },
      legs: { x: [-0.86, -0.44, 0.46, 0.84], y: 1.15, ...leg(0.36, 1.15, '#a9b3bd', '#4d4a50', 0.2) },
      tail: { at: [-1.24, 2], box: [-0.6, -0.7, 0.3, 0.3], draw: (c) => shape(c, svg('M.08 .1 Q-.3 .05 -.38 -.45 Q-.08 -.42 .12 -.12Z'), '#eef1f2') },
      head: { at: [1.18, 2.46], box: [-1.35, -1.55, 1.35, 1.5], draw(c, s) {
        mirror(c, () => {
          shape(c, svg('M.12 -.5 Q.1 -1.15 .62 -1.3 Q.5 -.95 .46 -.46Z'), '#cdb592', { inside: () => stroke(c, 'M.12 -.78 L.5 -.72 M.2 -1 L.55 -.93', 0.05) });
          shape(c, ell(0.74, -0.16, 0.34, 0.15, -0.15), '#8a95a1');
        });
        shape(c, svg('M-.16 .6 L.16 .6 Q.14 1 -.02 1.24 Q-.14 1 -.16 .6Z'), '#eef1f2');
        shape(c, svg('M0 -.62 C.48 -.62 .62 -.3 .54 .05 C.46 .5 .32 .78 0 .78 C-.32 .78 -.46 .5 -.54 .05 C-.62 -.3 -.48 -.62 0 -.62Z'), '#a9b3bd', {
          inside: () => { blob(c, svg('M-.6 .3 Q0 .1 .6 .3 L.6 1 L-.6 1Z'), '#eef1f2'); } });
        blob(c, svg('M-.12 .3 Q0 .24 .12 .3 L0 .42Z'), INK);
        mouth(c, 0, 0.5, 0.14, s); eyes(c, { gap: 0.28, y: -0.1 }, s);
      } },
    },
    {
      name: 'Hen', top: 1.98, bird: true,
      body: { at: [-0.05, 1.35], ...body(1.45, 1.05, '#d9663f', (c) => {
        blob(c, svg('M-1.6 -1.2 L-.95 -1.2 Q-.7 -.3 -1.2 .2 L-1.6 .2Z'), '#6b3a3a'); blob(c, ell(0.65, 0.45, 0.6, 0.6), '#ea8a55');
      }, svg('M-1.35 -.95 Q-1 -.95 -.85 -.55 Q-.1 -.75 .6 -.52 Q1.2 -.2 1.02 .35 Q.7 .9 -.1 .88 Q-1.1 .85 -1.3 -.1 L-1.52 -.4 L-1.32 -.55Z')) },
      legs: { x: [-0.2, 0.32], y: 0.6, ...birdLeg(0.6, '#f0b03f') },
      wing: { at: [0.2, 1.4], box: [-1.2, -0.5, 0.4, 0.8], draw(c) {
        shape(c, svg('M.15 -.1 Q-.2 -.35 -.6 -.15 L-.95 -.02 L-.72 .14 L-.8 .36 L-.52 .36 Q-.05 .55 .15 .22Z'), '#b34e31');
      } },
      head: { at: [0.95, 2.35], box: HEAD, draw(c, s) {
        shape(c, svg('M-.32 -.42 Q-.52 -.86 -.22 -.84 Q-.12 -1.12 .08 -.88 Q.34 -1.02 .32 -.7 Q.46 -.58 .3 -.4Z'), '#e23f3f');
        shape(c, ell(-0.11, 0.55, 0.11, 0.2), '#e23f3f'); shape(c, ell(0.11, 0.55, 0.11, 0.2), '#e23f3f');
        shape(c, ell(0, 0, 0.62, 0.6), '#ea8a55'); cheeks(c, 0.42, 0.2);
        if (s === 'talk') shape(c, svg('M-.16 .24 L0 .56 L.16 .24Z'), '#cf8522');
        shape(c, svg('M-.2 .2 Q0 -.02 .2 .2 L0 .4Z'), '#f0b03f');
        eyes(c, { gap: 0.27, y: -0.1 }, s);
      } },
    },
    {
      name: 'Dog', top: 2.2,
      body: { at: [0, 1.5], ...body(1.25, 0.76, '#e6b878', (c) => {
        blob(c, svg('M-1.4 -1 L-.3 -1 Q-.2 -.1 -.9 .1 L-1.4 .1Z'), '#8b5a3a'); blob(c, ell(0.2, 0.7, 0.9, 0.3), '#fbeccd');
      }) },
      legs: { x: [-0.82, -0.4, 0.45, 0.82], y: 0.95, ...leg(0.38, 0.95, '#e6b878', '#fbeccd', 0.26) },
      tail: { at: [-1.16, 1.8], box: [-0.9, -1, 0.3, 0.3], draw: (c) => shape(c, svg('M.08 .16 Q-.55 .08 -.56 -.72 Q-.28 -.72 -.2 -.36 Q-.1 -.16 .14 -.14Z'), '#8b5a3a') },
      head: { at: [1.1, 2.28], box: HEAD, draw(c, s) {
        shape(c, rrect(-0.42, 0.55, 0.84, 0.26, 0.12), '#d8433f'); shape(c, ell(0, 0.86, 0.14), '#ffd65c', { line: 0.06 });
        shape(c, svg('M0 -.68 C.52 -.68 .72 -.34 .68 .06 C.64 .5 .4 .72 0 .72 C-.4 .72 -.64 .5 -.68 .06 C-.72 -.34 -.52 -.68 0 -.68Z'), '#e6b878', {
          inside: () => { blob(c, ell(0, 0.42, 0.46, 0.4), '#fbeccd'); blob(c, svg('M.06 -.9 L.9 -.9 L.8 .14 Q.2 .2 .06 -.9Z'), '#c98d55'); } });
        mirror(c, () => shape(c, svg('M.4 -.62 Q.86 -.78 .98 -.2 Q1.04 .3 .8 .36 Q.6 .1 .58 -.2Z'), '#8b5a3a'));
        shape(c, svg('M-.17 .14 Q0 .04 .17 .14 Q.14 .32 0 .34 Q-.14 .32 -.17 .14Z'), '#3f3233', { line: 0.04 });
        if (s === 'talk') blob(c, rrect(-0.1, 0.5, 0.2, 0.3, 0.1), '#f08a8a');
        mouth(c, 0, 0.44, 0.18, s); eyes(c, { gap: 0.31, y: -0.1 }, s);
      } },
    },
  ];

  /* ---------- Adi ---------- */

  const HAT_BAND = '#d8433f';

  function adiHead(photo) {
    return (c, mood) => {
      if (photo) face.drawPhotoFace(c, photo); else face.drawCartoonFace(c, { mood: mood === 'talk' ? 'wow' : 'smile' });
      // Straw hat sits above the hairline so it never hides the face.
      shape(c, svg('M-.42 -.68 Q-.4 -1.2 0 -1.2 Q.4 -1.2 .42 -.68Z'), '#f2d083', { inside: () => { c.fillStyle = HAT_BAND; c.fillRect(-1, -0.86, 2, 0.16); } });
      shape(c, svg('M-.86 -.62 Q0 -.86 .86 -.62 Q.6 -.48 0 -.56 Q-.6 -.48 -.86 -.62Z'), '#f2d083');
    };
  }

  /** The friend who asks Adi to say the word. */
  function friendHead(c, mood) {
    const hair = '#8a4b2a', skin = '#f0c09a';
    mirror(c, () => { shape(c, ell(0.66, -0.62, 0.3, 0.3), hair); blob(c, ell(0.52, -0.42, 0.1, 0.1), '#f5a0b5'); });
    mirror(c, () => shape(c, ell(0.62, 0.06, 0.12, 0.16), skin));
    const head = (q) => { q.moveTo(0, -0.72); q.bezierCurveTo(0.46, -0.72, 0.66, -0.42, 0.63, 0); q.bezierCurveTo(0.6, 0.42, 0.32, 0.7, 0, 0.7); q.bezierCurveTo(-0.32, 0.7, -0.6, 0.42, -0.63, 0); q.bezierCurveTo(-0.66, -0.42, -0.46, -0.72, 0, -0.72); };
    shape(c, head, skin, { texture: false });
    shape(c, svg('M-.66 -.06 C-.76 -.6 -.42 -.86 0 -.86 C.42 -.86 .76 -.6 .66 -.06 C.6 -.28 .4 -.46 .06 -.52 C-.14 -.34 -.42 -.24 -.66 -.06Z'), hair);
    cheeks(c, 0.38, 0.24);
    eyes(c, { gap: 0.24, y: 0.04 }, 'open');
    mouth(c, 0, 0.32, 0.17, mood === 'talk' ? 'talk' : 'open');
  }

  /** Limbs and clothes for a child. Positions are y UP from the soles of the boots. */
  const child = ({ head, skin, shirt, stripe, overalls, strap, boots }) => ({
    leg: { box: [-0.4, -0.2, 0.5, 0.75], draw(c) {
      shape(c, rrect(-0.15, -0.12, 0.3, 0.55, 0.08), overalls);
      shape(c, svg('M-.17 .3 L.17 .3 L.18 .42 Q.36 .44 .34 .6 L-.18 .6Z'), boots);
    } },
    torso: { box: [-0.6, -0.8, 0.6, 0.55], draw(c) {
      shape(c, rrect(-0.38, -0.62, 0.76, 0.75, 0.2), shirt, { inside: () => { c.fillStyle = stripe; for (const y of [-0.52, -0.3, -0.08]) c.fillRect(-1, y, 2, 0.1); } });
      shape(c, svg('M-.24 -.4 L.24 -.4 L.26 -.18 L.41 -.12 L.4 .34 L.04 .34 L0 .22 L-.04 .34 L-.4 .34 L-.41 -.12 L-.26 -.18Z'), overalls);
      stroke(c, 'M-.2 -.38 L-.26 -.6 M.2 -.38 L.26 -.6', 0.1, strap);
      blob(c, ell(-0.18, -0.34, 0.045), '#ffe694'); blob(c, ell(0.18, -0.34, 0.045), '#ffe694');
      stroke(c, 'M-.14 -.14 L-.14 .02 Q0 .1 .14 .02 L.14 -.14Z', 0.045, strap);
    } },
    arm: { box: [-0.3, -0.25, 0.3, 0.8], draw(c) {
      shape(c, ell(0, 0.52, 0.12, 0.13), skin, { line: 0.07 });
      shape(c, rrect(-0.085, 0.1, 0.17, 0.4, 0.07), skin, { line: 0.07 });
      shape(c, rrect(-0.14, -0.12, 0.28, 0.32, 0.12), shirt, { line: 0.07 });
    } },
    head: { box: [-1.1, -1.35, 1.1, 0.95], draw: head },
  });

  const adi = (photo) => child({ head: adiHead(photo), skin: SKIN, shirt: '#ffcf4a', stripe: '#ef8f3c', overalls: '#3f78b5', strap: '#2f5f94', boots: '#d8433f' });
  const friend = () => child({ head: friendHead, skin: '#f0c09a', shirt: '#fff3df', stripe: '#f5a0b5', overalls: '#5a9a4a', strap: '#3f7a35', boots: '#8b5a3a' });

  /* ---------- Whole animal as one picture, for the puzzle scenes ---------- */

  /** Draws every part in place. Origin: ground under the animal, y DOWN. */
  function drawAnimal(c, def, state = 'open') {
    const at = (part, [x, y] = part.at, paint = part.draw) => { c.save(); c.translate(x, -y); paint(c, state); c.restore(); };
    if (def.tail) at(def.tail);
    def.legs.x.forEach((x, k) => {
      at(def.legs, [x, def.legs.y]);
      if (!def.bird && k % 2) at(def.legs, [x, def.legs.y], (g) => { g.fillStyle = 'rgba(70,45,70,.2)'; g.fillRect(def.legs.box[0] * 0.55, -0.2, def.legs.box[2] * 1.1, def.legs.y + 0.22); });
    });
    at(def.body);
    if (def.wing) at(def.wing);
    at(def.head);
  }

  /* ---------- Props ---------- */

  const star = (r, k = 0.5) => (c) => {
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? r * k : r;
      c[i ? 'lineTo' : 'moveTo'](Math.cos(a) * q, Math.sin(a) * q);
    }
    c.closePath();
  };

  const PROPS = {
    hand: { box: [-0.6, -0.2, 1, 1.6], draw(c) {
      shape(c, svg('M-.14 .12 Q-.14 -.06 0 -.06 Q.14 -.06 .14 .12 L.14 .58 Q.3 .5 .38 .64 Q.52 .56 .6 .7 Q.8 .66 .8 .88 L.76 1.14 Q.7 1.42 .4 1.42 L.14 1.42 Q-.06 1.42 -.18 1.22 L-.44 .84 Q-.5 .68 -.36 .64 Q-.24 .62 -.14 .76Z'), '#fffaf0', { texture: false });
      stroke(c, 'M.14 .58 L.14 .82 M.38 .66 L.38 .86 M.6 .74 L.6 .9', 0.06);
    } },
    dot: { box: [-0.5, -0.5, 0.5, 0.5], draw: (c, on) => shape(c, ell(0, 0, 0.27), on === 'next' ? '#ffd23f' : on === 'done' ? INK : '#fffaf0', { texture: false, line: 0.1 }) },
    star: { box: [-0.5, -0.5, 0.5, 0.5], draw: (c) => shape(c, star(0.38, 0.55), '#ffd23f', { inside: () => blob(c, ell(-0.1, -0.12, 0.12, 0.08, -0.6), 'rgba(255,255,255,.75)') }) },
    confetti: { box: [-0.16, -0.12, 0.16, 0.12], draw: (c) => blob(c, rrect(-0.13, -0.08, 0.26, 0.16, 0.04), '#fff') },
    shadow: { box: [-1.6, -0.3, 1.6, 0.3], draw: (c) => blob(c, ell(0, 0, 1.5, 0.22), 'rgba(40,70,30,.22)') },
    hay: { box: [-1.6, -1.75, 1.6, 0.15], draw(c) {
      shape(c, rrect(-1.35, -1.5, 2.7, 1.5, 0.22), '#efbf52', { inside: () => {
        c.strokeStyle = '#cf9a34'; c.lineWidth = 0.05;
        for (let i = 0; i < 34; i++) { const x = -1.3 + ((i * 0.77) % 2.6), y = -1.4 + ((i * 0.41) % 1.3); c.beginPath(); c.moveTo(x, y); c.lineTo(x + 0.32, y + (i % 3 - 1) * 0.07); c.stroke(); }
        c.fillStyle = '#d8433f'; c.fillRect(-0.72, -2, 0.13, 3); c.fillRect(0.59, -2, 0.13, 3);
      } });
      stroke(c, 'M-1.1 -1.5 L-1.25 -1.68 M-.9 -1.5 L-.86 -1.7 M1.05 -1.5 L1.22 -1.66', 0.06);
    } },
    tractor: { box: [-1.9, -3.3, 2.5, 0.2], draw(c) {
      stroke(c, 'M1.35 -1.9 L1.35 -2.75', 0.24); stroke(c, 'M1.35 -1.9 L1.35 -2.72', 0.1, '#8a95a1');
      shape(c, svg('M-1.5 -.6 L-1.5 -1.65 Q-1.5 -1.85 -1.3 -1.85 L.35 -1.85 L.5 -2 L1.85 -2 Q2.2 -2 2.2 -1.6 L2.2 -.6Z'), '#d8433f', {
        inside: () => { c.fillStyle = '#b23430'; c.fillRect(-2, -0.95, 5, 0.5); c.strokeStyle = '#8f2a28'; c.lineWidth = 0.07; for (const x of [1, 1.25, 1.5]) { c.beginPath(); c.moveTo(x, -1.7); c.lineTo(x, -1.2); c.stroke(); } } });
      shape(c, svg('M-1.42 -1.85 Q-1.6 -2.6 -1.3 -2.62 Q-1.08 -2.6 -1.06 -1.85Z'), '#54423f');
      stroke(c, 'M.42 -1.95 L.12 -2.5 M-.12 -2.42 L.36 -2.62', 0.11);
      shape(c, ell(2.12, -1.5, 0.15, 0.2), '#ffe694');
    } },
    wheel: { box: [-1.1, -1.1, 1.1, 1.1], draw(c) {
      shape(c, puff(0, 0, 0.9, 0.9, 16, 0.1), '#4b4348'); shape(c, ell(0, 0, 0.5), '#ffd23f');
      stroke(c, 'M-.34 -.34 L.34 .34 M.34 -.34 L-.34 .34', 0.07); shape(c, ell(0, 0, 0.13), '#d8433f', { line: 0.06 });
    } },
    barn: { box: [-3.4, -5.4, 3.4, 0.1], draw(c) {
      const soft = { stroke: '#7c4038', line: 0.08 };
      shape(c, svg('M-2.6 0 L-2.6 -2.7 L-1.8 -4.1 L0 -5 L1.8 -4.1 L2.6 -2.7 L2.6 0Z'), '#cf5a4b', { ...soft, inside: () => { c.strokeStyle = '#b94a3e'; c.lineWidth = 0.05; for (let x = -2.4; x < 2.6; x += 0.45) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, -5); c.stroke(); } } });
      stroke(c, 'M-2.95 -2.5 L-1.9 -4.25 L0 -5.2 L1.9 -4.25 L2.95 -2.5', 0.34, '#7c4038'); stroke(c, 'M-2.95 -2.5 L-1.9 -4.25 L0 -5.2 L1.9 -4.25 L2.95 -2.5', 0.2, '#fff3df');
      shape(c, rrect(-1, -2.1, 2, 2.1, 0.05), '#a5433a', soft); stroke(c, 'M-1 -2.1 L1 0 M1 -2.1 L-1 0 M-1 0 L-1 -2.1 L1 -2.1 L1 0', 0.14, '#fff3df');
      shape(c, ell(0, -3.4, 0.5), '#6e3530', soft); stroke(c, 'M-.5 -3.4 L.5 -3.4 M0 -3.9 L0 -2.9', 0.09, '#fff3df');
    } },
    tree: { box: [-1.7, -4, 1.7, 0.1], draw(c) {
      shape(c, svg('M-.2 0 L-.14 -1.8 L.14 -1.8 L.22 0Z'), '#94684a', { stroke: '#5d7a45' });
      shape(c, puff(0, -2.4, 1.15, 1.1, 9, 0.28), '#79b356', { stroke: '#4f8440' });
      for (const [x, y] of [[-0.5, -2.6], [0.35, -2.1], [0.4, -2.95], [-0.3, -1.9]]) blob(c, ell(x, y, 0.13), '#e2574c');
    } },
    cloud: { box: [-1.9, -1, 1.9, 0.9], draw: (c) => { for (const [x, y, r] of [[-0.9, 0.15, 0.55], [-0.1, -0.15, 0.8], [0.85, 0.1, 0.6]]) blob(c, ell(x, y, r), '#fff'); blob(c, rrect(-1.45, 0.05, 2.9, 0.66, 0.33), '#fff'); } },
    sun: { box: [-1.6, -1.6, 1.6, 1.6], draw(c) {
      c.fillStyle = '#ffe07a';
      for (let i = 0; i < 12; i++) { c.save(); c.rotate((i * TAU) / 12); c.beginPath(); c.moveTo(-0.14, -1.02); c.lineTo(0, -1.45); c.lineTo(0.14, -1.02); c.fill(); c.restore(); }
      blob(c, ell(0, 0, 0.9), '#ffd23f');
    } },
  };

  /* ---------- Repeating strips. Each must match up at x = 0 and x = w. ---------- */

  const hill = (w, h, fill, waves) => (c) => {
    c.fillStyle = fill; c.beginPath(); c.moveTo(0, h);
    for (let x = 0; x <= w + 0.01; x += w / 120) c.lineTo(x, waves.reduce((y, [n, a, p]) => y + Math.sin((x / w) * TAU * n + p) * a, 1.2));
    c.lineTo(w, h); c.fill();
  };

  const STRIPS = {
    farHills: { w: 24, h: 5, draw: hill(24, 5, '#a9d69a', [[1, 0.6, 0], [2, 0.35, 1]]) },
    nearHills: { w: 20, h: 5, draw: hill(20, 5, '#8cc873', [[1, 0.4, 2], [3, 0.18, 0]]) },
    fence: { w: 4, h: 1.7, draw(c) {
      for (const y of [0.45, 0.95]) shape(c, rrect(-1, y, 6, 0.24, 0.02), '#fff3df', { stroke: '#a98d72', line: 0.06 });
      for (const x of [1, 3]) shape(c, svg(`M${x - 0.17} 1.6 L${x - 0.17} .28 L${x} .1 L${x + 0.17} .28 L${x + 0.17} 1.6Z`), '#fff3df', { stroke: '#a98d72', line: 0.06 });
    } },
    grass: { w: 12, h: 9, draw(c) {
      c.fillStyle = '#74b84f'; c.fillRect(0, 0.3, 12, 9);
      c.beginPath(); c.moveTo(0, 0.4); for (let i = 0; i < 40; i++) { c.lineTo(i * 0.3 + 0.15, 0.12 + (i % 3) * 0.05); c.lineTo((i + 1) * 0.3, 0.4); } c.fill();
      c.fillStyle = '#83c65b'; for (let i = 0; i < 9; i++) c.fill(withPath(ell(1 + ((i * 4.7) % 10), 1 + ((i * 2.3) % 7), 0.9, 0.16)));
      for (let i = 0; i < 26; i++) { const x = 0.6 + ((i * 3.37) % 10.8), y = 0.9 + ((i * 1.71) % 7.6); stroke(c, `M${x - 0.12} ${y - 0.16} L${x} ${y} L${x + 0.02} ${y - 0.24} M${x} ${y} L${x + 0.14} ${y - 0.16}`, 0.05, '#569638'); }
      for (let i = 0; i < 11; i++) {
        const x = 0.8 + ((i * 5.3) % 10.4), y = 2.1 + ((i * 1.93) % 6), col = ['#fff', '#ffcf4a', '#f5a0b5'][i % 3];
        for (let k = 0; k < 5; k++) blob(c, ell(x + Math.cos(k * 1.257) * 0.1, y + Math.sin(k * 1.257) * 0.1, 0.075), col);
        blob(c, ell(x, y, 0.06), i % 3 === 1 ? '#c9572c' : '#f0b03f');
      }
    } },
  };

  window.FarmArt = { ANIMALS, PROPS, STRIPS, adi, friend, drawAnimal };
})();
