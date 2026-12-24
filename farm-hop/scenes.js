/**
 * The five activities that follow the hop, once per animal:
 *   find     pick the animal out of three
 *   trace    tap around its outline until the drawing fills in
 *   halves   drag two halves back onto its shadow
 *   say      a friend asks Adi to say its name
 *   sticker  drag the whole sticker onto its outline
 *
 * game.js supplies the renderer helpers. Each activity returns { tick, down, move, up }, all optional,
 * and calls finish() when it is over. Positions are world units, y up.
 */
window.FarmScenes = ({ scene, camera, view, texture, quad, sprite, group, burst, sound, showWord, name: NAME, all, party, makeChild, kid, finish }) => {

  const { PROPS, drawAnimal, friend } = window.FarmArt;
  const { INK } = window.Adi;
  const $ = (id) => document.getElementById(id);
  const FRIEND = friend();   // one instance, so its textures are cached
  const PPU = 150;
  const HINT_AFTER = 5;

  /** Everything the guide says. Recordings in voice.js are looked up by this exact text. */
  const LINES = {
    find: (def) => `${NAME}, can you find the ${def.name}?`,
    wrong: 'Oops! Try again!',
    found: 'You found it!',
    trace: "Tap the dots, and let's draw!",
    drawn: 'Wow! What a lovely drawing!',
    split: 'Ho ho! Oh no, it split in two! Can you join it back together?',
    joined: 'Hooray! You fixed it!',
    sticker: 'Can you drag the sticker to its place?',
  };

  /** What small children, and speech recognisers, make of each word. */
  const SOUNDS_LIKE = {
    Goat: ['got', 'go', 'coat', 'boat', 'ghost', 'goats', 'note', 'gold', 'vote', 'doat', 'dote'],
    Cow: ['how', 'now', 'cows', 'kau', 'cao', 'ciao', 'car', 'call', 'tau', 'tao', 'towel', 'couch'],
    Pig: ['big', 'pick', 'pigs', 'peg', 'dig', 'pink', 'pic', 'pip', 'bit', 'peek'],
    Sheep: ['ship', 'cheap', 'sheet', 'jeep', 'sheeps', 'seep', 'sleep', 'chip', 'she', 'sip', 'seat'],
    Duck: ['dock', 'ducks', 'tuck', 'duct', 'dark', 'doug', 'buck', 'duh', 'truck', 'tak', 'dak'],
    Horse: ['house', 'hoarse', 'horses', 'course', 'force', 'hers', 'whores', 'hoss', 'or', 'hose', 'worse'],
    Hen: ['and', 'pen', 'ten', 'then', 'hand', 'hens', 'ken', 'in', 'an', 'when', 'n', 'men'],
    Dog: ['dogs', 'doc', 'dawg', 'dock', 'god', 'talk', 'doll', 'door', 'dug', 'daug', 'doggy', 'doggie', 'duck'],
  };

  /* ---------- Animation: promises driven by the game clock ---------- */

  const ease = {
    out: (k) => 1 - (1 - k) ** 3,
    inOut: (k) => k * k * (3 - 2 * k),
    back: (k) => 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2,
    linear: (k) => k,
  };
  let root = null, active = null, tweens = [], clock = 0, abort = null;

  /** Never settles if the scene closes first, so a stale chain simply stops. */
  const tween = (time, step, curve = ease.inOut) => new Promise((done) => { tweens.push({ t: 0, time, step, curve, done }); });
  /** Waits for a spoken line, with the same rule. */
  const finished = (line) => { const { signal } = abort; return new Promise((done) => { line.then(() => { if (!signal.aborted) done(); }); }); };
  const wait = (time) => tween(time, () => {}, ease.linear);
  const moveTo = (o, x, y, s, time = 0.35, curve = ease.inOut) => {
    const from = { x: o.position.x, y: o.position.y, s: o.scale.x };
    return tween(time, (k) => { o.position.set(from.x + (x - from.x) * k, from.y + (y - from.y) * k, 0); o.scale.setScalar(from.s + (s - from.s) * k); }, curve);
  };
  const popIn = (o, s = 1, time = 0.45) => tween(time, (k) => o.scale.setScalar(Math.max(0.001, s * k)), ease.back);
  const bounce = (o, s = o.scale.x) => tween(0.6, (k) => { const q = Math.sin(k * Math.PI * 3) * (1 - k) * 0.12; o.scale.set(s * (1 + q), s * (1 - q), 1); }, ease.linear);

  /* ---------- The animal as one picture ---------- */

  const FRAME = { x0: -3, y0: -5, w: 6.2, h: 5.5 };   // big enough for every animal, ground at y = 0
  const figures = new Map();

  /** Finds the animal's true size and its outline by drawing it once and walking round the edge. */
  function figureOf(def) {
    if (figures.has(def)) return figures.get(def);
    const res = 40, W = Math.ceil(FRAME.w * res), H = Math.ceil(FRAME.h * res);
    const cv = Object.assign(document.createElement('canvas'), { width: W, height: H });
    const c = cv.getContext('2d', { willReadFrequently: true });
    c.scale(res, res); c.translate(-FRAME.x0, -FRAME.y0);
    drawAnimal(c, def);
    const { data } = c.getImageData(0, 0, W, H);
    const solid = (x, y) => x >= 0 && y >= 0 && x < W && y < H && data[(y * W + x) * 4 + 3] > 110;

    let x0 = W, y0 = H, x1 = 0, y1 = 0, start = null;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (solid(x, y)) {
      start ??= [x, y];
      x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1);
    }
    const w = (x1 - x0) / res, h = (y1 - y0) / res;
    const cx = FRAME.x0 + (x0 + x1) / 2 / res, cy = FRAME.y0 + (y0 + y1) / 2 / res;
    const outline = smooth(walk(solid, start).map(([x, y]) => [FRAME.x0 + (x + 0.5) / res - cx, cy - (FRAME.y0 + (y + 0.5) / res)]));
    const cut = (def.legs.x[def.legs.x.length / 2 - 1] + def.legs.x[def.legs.x.length / 2]) / 2 - cx;   // between the legs, never through one
    const fig = { def, w, h, cut, outline, paint: (g, state) => { g.save(); g.translate(-cx, -cy); drawAnimal(g, def, state); g.restore(); } };
    figures.set(def, fig);
    return fig;
  }

  /** Moore boundary walk, clockwise from the topmost pixel. */
  function walk(solid, [sx, sy]) {
    const N = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
    const path = [];
    let x = sx, y = sy, dir = 0;
    for (let guard = 0; guard < 20000; guard++) {
      path.push([x, y]);
      let k = 0;
      for (; k < 8; k++) { const d = (dir + 5 + k) % 8; if (solid(x + N[d][0], y + N[d][1])) { x += N[d][0]; y += N[d][1]; dir = d; break; } }
      if (k === 8 || (x === sx && y === sy)) break;
    }
    return path;
  }

  /** Rounds off the pixel steps, then spaces the points evenly. */
  function smooth(points) {
    let p = points;
    for (let pass = 0; pass < 3; pass++) p = p.map((_, i) => {
      let x = 0, y = 0;
      for (let d = -2; d <= 2; d++) { const q = p[(i + d + p.length) % p.length]; x += q[0] / 5; y += q[1] / 5; }
      return [x, y];
    });
    const lengths = p.map((a, i) => { const b = p[(i + 1) % p.length]; return Math.hypot(b[0] - a[0], b[1] - a[1]); });
    const total = lengths.reduce((a, b) => a + b, 0), n = Math.round(total / 0.05), out = [];
    for (let i = 0, k = 0, passed = 0; i < n; i++) {
      const at = (i / n) * total;
      while (passed + lengths[k] < at) passed += lengths[k++];
      const f = (at - passed) / (lengths[k] || 1), a = p[k], b = p[(k + 1) % p.length];
      out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
    }
    return out;
  }

  const blank = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });

  /** Mesh of the animal, centred. half: -1 left, 1 right. look: 'color' | 'shadow' | 'ghost'. */
  function picture(fig, s, { half = 0, look = 'color', edge = false } = {}, order = 120) {
    const W = fig.w * s + 0.5, H = fig.h * s + 0.5, pw = Math.ceil(W * PPU), ph = Math.ceil(H * PPU);
    const base = blank(pw, ph), c = base.getContext('2d');
    c.translate(pw / 2, ph / 2); c.scale(PPU, PPU);
    if (half) { c.beginPath(); c.rect(half < 0 ? fig.cut * s - W * 2 : fig.cut * s, -H, W * 2, H * 2); c.clip(); }
    c.scale(s, s);
    fig.paint(c);
    const tint = (color, mode) => { c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = mode; c.fillStyle = color; c.fillRect(0, 0, pw, ph); };
    if (look === 'shadow') tint('rgba(52,34,30,.6)', 'source-atop');
    if (look === 'ghost') tint('#fffaf0', 'source-in');

    let out = base;
    if (edge) {
      const white = blank(pw, ph), w = white.getContext('2d');
      w.drawImage(base, 0, 0); w.globalCompositeOperation = 'source-in'; w.fillStyle = '#fff'; w.fillRect(0, 0, pw, ph);
      out = blank(pw, ph);
      const o = out.getContext('2d'), r = 0.11 * PPU;
      for (let i = 0; i < 24; i++) o.drawImage(white, Math.cos(i * Math.PI / 12) * r, Math.sin(i * Math.PI / 12) * r);
      o.drawImage(base, 0, 0);
    }
    const map = texture(pw / PPU, ph / PPU, (g) => { g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(out, 0, 0); }, PPU);
    const mesh = own(quad([-W / 2, -H / 2, W / 2, H / 2], map), order);
    if (look === 'ghost') mesh.material.opacity = 0.6;
    return mesh;
  }

  /** Adds a mesh to the scene; its texture and geometry are freed when the scene closes. */
  function own(mesh, order, parent = root) {
    mesh.renderOrder = order; mesh.userData.owned = true;
    parent.add(mesh);
    return mesh;
  }

  /** Line along the outline. Drawn as a strip of quads so it can grow by revealing more of them. */
  function ribbon(points, width, order, dashed = false) {
    const n = points.length, pos = [], idx = [];
    points.forEach(([x, y], i) => {
      const a = points[(i - 1 + n) % n], b = points[(i + 1) % n], len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const nx = -(b[1] - a[1]) / len * width / 2, ny = (b[0] - a[0]) / len * width / 2;
      pos.push(x + nx, y + ny, 0, x - nx, y - ny, 0);
      if (dashed && i % 11 > 6) return;
      const j = ((i + 1) % n) * 2;
      idx.push(i * 2, i * 2 + 1, j, j, i * 2 + 1, j + 1);
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    const mesh = own(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: INK, side: THREE.DoubleSide, transparent: true, depthTest: false })), order);
    mesh.userData.reveal = (k) => geo.setDrawRange(0, Math.round(k * n) * 6);
    return mesh;
  }

  /* ---------- Shared bits ---------- */

  /** Free space between the word and the bottom edge. */
  function board() {
    const px = view.h / innerHeight, wide = innerWidth > innerHeight;
    const font = parseFloat(getComputedStyle($('word')).fontSize);
    const top = camera.position.y + view.h / 2 - (font * 1.2 + (wide ? 8 : 108)) * px;
    const bottom = camera.position.y - view.h / 2 + 44 * px;
    return { x: camera.position.x, y: (top + bottom) / 2, w: view.w, h: top - bottom, top, bottom, wide };
  }

  const fit = (fig, w, h) => Math.min(w / fig.w, h / fig.h);
  const shuffled = (list) => list.map((v) => [Math.random(), v]).sort((a, b) => a[0] - b[0]).map(([, v]) => v);
  const sayName = (def) => sound.say(def.name);

  /** Pretend finger that shows what to do when nothing has happened for a while, repeating `line` too. */
  function pointer(line) {
    const hand = sprite(PROPS.hand, 350, root);
    hand.visible = false;
    const FIRST_REPEAT = HINT_AFTER + 4, REPEAT = 11;
    let idle = 0, repeatAt = FIRST_REPEAT;
    return {
      reset() { idle = 0; repeatAt = FIRST_REPEAT; hand.visible = false; },
      tick(dt, from, to) {
        idle += dt;
        if (line && from && idle > repeatAt) { repeatAt = idle + REPEAT; sound.say(line); }
        hand.visible = Boolean(from) && idle > HINT_AFTER;
        if (!hand.visible) return;
        const k = ((idle - HINT_AFTER) % 2.2) / 2.2, go = to ? ease.inOut(Math.min(1, k * 1.5)) : 0, end = to || from;
        hand.position.set(from.x + (end.x - from.x) * go, from.y + (end.y - from.y) * go, 0);
        hand.scale.setScalar(to ? 1.1 : 1.1 - Math.max(0, Math.sin(k * Math.PI * 4)) * 0.15);
        hand.material.opacity = k > 0.85 ? (1 - k) / 0.15 : 1;
      },
    };
  }

  /** Stars, the animal's name, then a word of praise. */
  async function celebratePicture(mesh, def, praise, s = 1) {
    sound.sfx.land(4);
    for (let i = 0; i < 3; i++) burst(mesh.position.x + (i - 1) * 1.4, mesh.position.y + 0.6, 8);
    const spoken = finished(sound.say(def.name, { delay: 0.3 })).then(() => finished(sound.say(praise)));
    bounce(mesh, s);
    await wait(1.9);
    await spoken;
  }

  /* ---------- 1. Find ---------- */

  const CARD_COLORS = ['#ffe08a', '#f9bcc8', '#b9dff3'];

  function find(def) {
    const b = board(), hint = pointer(), prompt = LINES.find(def), PATIENCE = 9;
    const size = b.wide ? Math.min((b.w - 1.6) / 3.3, b.h, 5) : Math.min(b.w * 0.66, b.h / 3.3);
    const defs = shuffled([def, ...shuffled(all.filter((d) => d !== def)).slice(0, 2)]);
    let locked = true, repeatAt = 0;

    let cards = defs.map((d, i) => {
      const fig = figureOf(d), s = fit(fig, size * 0.74, size * 0.7);
      const map = texture(size + 0.2, size + 0.3, (c) => {
        const card = (inset, y, r, color) => { c.beginPath(); c.roundRect(0.1 + inset, y + inset, size - inset * 2, size - inset * 2, r); c.fillStyle = color; c.fill(); };
        card(0, 0.2, 0.55, 'rgba(40,70,30,.25)'); card(0, 0.1, 0.55, INK); card(0.09, 0.1, 0.47, '#fffaf0'); card(0.3, 0.1, 0.3, CARD_COLORS[i]);
        c.translate(size / 2 + 0.1, size / 2 + 0.1); c.scale(s, s); fig.paint(c);
      }, PPU);
      const mesh = own(quad([-size / 2 - 0.1, -size / 2 - 0.1, size / 2 + 0.1, size / 2 + 0.2], map), 120 + i);
      return { mesh, def: d };
    });
    const answer = cards.find((k) => k.def === def);

    const slot = (i, n) => { const o = (i - (n - 1) / 2) * size * 1.09; return b.wide ? [b.x + o, b.y] : [b.x, b.y - o]; };
    const arrange = () => Promise.all(cards.map((k, i) => moveTo(k.mesh, ...slot(i, cards.length), 1)));

    (async () => {
      cards.forEach((k, i) => { k.mesh.position.set(...slot(i, 3), 0); k.mesh.scale.setScalar(0.001); });
      for (const k of cards) { sound.sfx.pop(); popIn(k.mesh); await wait(0.16); }
      sound.say(prompt); repeatAt = clock + PATIENCE;
      locked = false;
    })();

    async function right(card) {
      locked = true; hint.reset();
      const others = cards.filter((k) => k !== card);
      others.forEach((k) => tween(0.25, (q) => k.mesh.scale.setScalar(Math.max(0.001, 1 - q))));
      card.mesh.renderOrder = 130;
      sound.sfx.snap();
      await moveTo(card.mesh, b.x, b.y, 1.15, 0.35);
      await celebratePicture(card.mesh, def, LINES.found, 1.15);
      finish();
    }

    async function wrong(card) {
      locked = true; hint.reset();
      sound.sfx.oops();
      sound.say(LINES.wrong);
      const { x } = card.mesh.position;
      await tween(0.4, (k) => { card.mesh.position.x = x + Math.sin(k * Math.PI * 5) * 0.16 * (1 - k); }, ease.linear);
      await tween(0.25, (k) => card.mesh.scale.setScalar(Math.max(0.001, 1 - k)));
      card.mesh.visible = false;
      cards = cards.filter((k) => k !== card);
      await arrange();
      repeatAt = clock + PATIENCE / 2;
      locked = false;
    }

    return {
      down(x, y) {
        if (locked) return;
        const card = cards.find(({ mesh }) => Math.abs(mesh.position.x - x) < size / 2 && Math.abs(mesh.position.y - y) < size / 2);
        if (card) (card === answer ? right : wrong)(card);
      },
      tick(dt) {
        cards.forEach((k, i) => { k.mesh.rotation.z = Math.sin(clock * 1.8 + i * 2) * 0.018; });
        if (locked) return;
        if (clock > repeatAt) { repeatAt = clock + PATIENCE; sound.say(prompt); }
        hint.tick(dt * 0.5, { x: answer.mesh.position.x, y: answer.mesh.position.y });   // twice as patient: let him think
      },
    };
  }

  /* ---------- 2. Trace ---------- */

  function trace(def) {
    const DOTS = 8, b = board(), fig = figureOf(def), hint = pointer(LINES.trace);
    const s = fit(fig, b.w * 0.84, b.h * 0.88);
    const at = ([x, y]) => [b.x + x * s, b.y + y * s];
    const line = fig.outline.map(at), n = line.length;
    const place = (k) => line[Math.round(k * n) % n];
    const dashes = ribbon(line, 0.11, 110, true), ink = ribbon(line, 0.15, 111);
    ink.userData.reveal(0);

    const dots = Array.from({ length: DOTS }, (_, i) => { const d = sprite(PROPS.dot, 115, root, ['todo', 'next', 'done']); d.position.set(...place(i / DOTS), 0); return d; });
    const token = sprite(def.head, 118, root, ['open', 'talk']);
    token.scale.setScalar(0.5); token.position.set(...place(0), 0);

    let step = 0, busy = false, over = false;      // dots joined so far; the last tap returns to the first dot
    const goal = () => dots[(step + 1) % DOTS].position;
    const mark = () => dots.forEach((d, i) => { d.userData.show(i <= step && !(step === DOTS - 1 && i === 0) ? 'done' : i === (step + 1) % DOTS ? 'next' : 'todo'); });
    mark(); sound.say(LINES.trace);

    async function advance() {
      busy = true; hint.reset();
      sound.sfx.step(step);
      token.userData.show('talk');
      await tween(0.5, (k) => { const q = (step + k) / DOTS; ink.userData.reveal(q); token.position.set(...place(q), 0); });
      token.userData.show('open');
      step++;
      burst(token.position.x, token.position.y, 3, { speed: 3, size: 0.6 });
      if (step < DOTS) { mark(); busy = false; return; }

      over = true;
      const full = picture(fig, s, {}, 112);
      full.position.set(b.x, b.y, 0);
      full.material.opacity = 0;
      [...dots, token].forEach((m) => tween(0.3, (k) => { m.scale.setScalar(Math.max(0.001, m.scale.x * (1 - k))); }));
      await tween(0.7, (k) => { full.material.opacity = k; });
      dashes.visible = ink.visible = false;
      await celebratePicture(full, def, LINES.drawn);
      finish();
    }

    const reach = (x, y, r) => { const g = goal(); return Math.hypot(g.x - x, g.y - y) < r; };
    return {
      down: (x, y) => { if (!busy && reach(x, y, 1.1)) advance(); },
      move: (x, y) => { if (!busy && reach(x, y, 0.6)) advance(); },   // sliding a finger round works too
      tick(dt) {
        if (over) return;
        dots.forEach((d, i) => d.scale.setScalar(!busy && i === (step + 1) % DOTS ? 1.5 + Math.sin(clock * 6) * 0.25 : 0.9));
        if (!busy) hint.tick(dt, goal());
      },
    };
  }

  /* ---------- 3 and 5. Drag and drop ---------- */

  /**
   * pieces: { mesh, home: [x, y], small, cx, w, h } where the mesh's own centre belongs at `spot`,
   * and cx is how far the visible part sits from that centre.
   */
  function dragPuzzle(pieces, spot, line, onPlace, onDone) {
    const hint = pointer(line), near = 1.7;
    let left = pieces.length, live = false;
    pieces.forEach((p) => { p.placed = false; p.finger = null; });

    function place(p) {
      p.placed = true; p.finger = null; left--;
      p.mesh.renderOrder = 121;
      sound.sfx.snap();
      moveTo(p.mesh, ...spot, 1, 0.16).then(async () => {
        onPlace?.(p);
        burst(spot[0] + p.cx, spot[1], 8);
        if (!left) { live = false; await wait(0.25); onDone(); }
      });
    }

    const gap = (p) => Math.hypot(p.mesh.position.x - spot[0], p.mesh.position.y - spot[1]);
    return {
      start() { live = true; },
      down(x, y, id) {
        if (!live) return;
        hint.reset();
        const p = pieces.filter((q) => !q.placed && q.finger === null)
          .map((q) => ({ q, dx: Math.abs(q.mesh.position.x + q.cx * q.mesh.scale.x - x), dy: Math.abs(q.mesh.position.y - y) }))
          .filter(({ q, dx, dy }) => dx < q.w * q.mesh.scale.x / 2 + 0.4 && dy < q.h * q.mesh.scale.x / 2 + 0.4)
          .sort((a, c) => a.dx + a.dy - c.dx - c.dy)[0]?.q;
        if (!p) return;
        const k = 1 / p.mesh.scale.x;                          // keep the grabbed spot under the finger as it grows
        p.finger = id; p.dx = (p.mesh.position.x - x) * k; p.dy = (p.mesh.position.y - y) * k;
        p.mesh.scale.setScalar(1.04); p.mesh.renderOrder = 200;
        p.mesh.position.set(x + p.dx, y + p.dy, 0);
        sound.sfx.pop();
      },
      move(x, y, id) {
        const p = pieces.find((q) => q.finger === id);
        if (!p) return;
        p.mesh.position.set(x + p.dx, y + p.dy, 0);
        if (gap(p) < 0.3) place(p);
      },
      up(id) {
        const p = pieces.find((q) => q.finger === id);
        if (!p) return;
        if (gap(p) < near) { place(p); return; }
        p.finger = null; p.mesh.renderOrder = 122;
        moveTo(p.mesh, ...p.home, p.small, 0.4, ease.out);
      },
      tick(dt) {
        if (!live || pieces.some((q) => q.finger !== null)) return;
        const p = pieces.find((q) => !q.placed);
        hint.tick(dt, p && { x: p.mesh.position.x + p.cx * p.mesh.scale.x, y: p.mesh.position.y }, { x: spot[0] + (p?.cx || 0), y: spot[1] });
      },
    };
  }

  function halves(def) {
    const b = board(), fig = figureOf(def), SMALL = 0.82;
    const s = b.wide ? Math.min(fit(fig, (b.w - 1.8) / (1 + SMALL), b.h * 0.94), 1.9) : Math.min(fit(fig, b.w * 0.8, b.h * 0.5), 1.6);
    const W = fig.w * s, H = fig.h * s;
    const spot = b.wide ? [b.x, b.y] : [b.x, b.top - H / 2 - 0.2];
    const shadow = picture(fig, s, { look: 'shadow' }, 110), full = picture(fig, s, {}, 125);
    shadow.position.set(...spot, 0); full.position.set(...spot, 0);
    shadow.visible = false;

    const pieces = [-1, 1].map((side) => {
      const w = W / 2 + side * -fig.cut * s, cx = side * (W - w) / 2;
      const mesh = picture(fig, s, { half: side, edge: true }, 122);
      mesh.position.set(...spot, 0); mesh.visible = false;
      const out = b.wide ? W / 2 + 0.45 + w * SMALL / 2 : w * SMALL / 2 + 0.4;
      const home = [b.x + side * out - cx * SMALL, b.wide ? b.y : b.bottom + H * SMALL / 2 + 0.2];
      return { mesh, home, cx, small: SMALL, w, h: H };
    });

    const drag = dragPuzzle(pieces, spot, LINES.split, null, async () => {
      full.visible = true; pieces.forEach((p) => { p.mesh.visible = false; });
      await celebratePicture(full, def, LINES.joined);
      finish();
    });

    (async () => {
      popIn(full); await finished(sayName(def)); await wait(0.2);
      full.visible = false; shadow.visible = true;
      pieces.forEach((p) => { p.mesh.visible = true; });
      sound.sfx.boing(); sound.say(LINES.split);
      await Promise.all(pieces.map((p) => moveTo(p.mesh, ...p.home, p.small, 0.6, ease.back)));
      drag.start();
    })();
    return drag;
  }

  function sticker(def) {
    const b = board(), fig = figureOf(def), SMALL = 0.6;
    const s = b.wide ? Math.min(fit(fig, (b.w - 2) / (1 + SMALL), b.h * 0.94), 1.9) : Math.min(fit(fig, b.w * 0.86, b.h * 0.56), 1.7);
    const W = fig.w * s, H = fig.h * s, full = W * (1 + SMALL) + 0.9;
    const spot = b.wide ? [b.x + full / 2 - W / 2, b.y] : [b.x, b.top - H / 2 - 0.2];
    const ghost = picture(fig, s, { look: 'ghost' }, 109);
    ghost.position.set(...spot, 0);
    const dashes = ribbon(fig.outline.map(([x, y]) => [spot[0] + x * s, spot[1] + y * s]), 0.11, 110, true);
    const mesh = picture(fig, s, { edge: true }, 122);
    const home = b.wide ? [b.x - full / 2 + W * SMALL / 2, b.y] : [b.x, b.bottom + H * SMALL / 2 + 0.3];
    mesh.position.set(...home, 0); mesh.scale.setScalar(0.001);
    let partying = false, since = 0;

    const drag = dragPuzzle([{ mesh, home, cx: 0, small: SMALL, w: W, h: H }], spot, LINES.sticker, () => { ghost.visible = dashes.visible = false; }, async () => {
      sayName(def); bounce(mesh, 1);
      await wait(1.2);
      partying = true;
      showWord(`Yay ${NAME}!`);
      sound.sfx.cheer();
      sound.say(def === all[all.length - 1] ? `Yay ${NAME}! You met all the animals!` : `Yay! Well done, ${NAME}!`, { pitch: 1.3 });
      // Adi hops in to stand by his finished sticker.
      const k = b.wide ? Math.min(1.7, b.h / 4) : 1.35;
      kid.root.visible = true; kid.root.scale.setScalar(k);
      const x = b.wide ? b.x - full / 2 + 1.1 * k : b.x, y = b.bottom + 0.1;
      await tween(0.9, (q) => { kid.root.position.set(b.x - b.w / 2 - 2 + (x - b.x + b.w / 2 + 2) * q, y + Math.abs(Math.sin(q * Math.PI * 2)) * 1.1, 0); }, ease.linear);
    });

    popIn(mesh, SMALL).then(() => { sound.say(LINES.sticker); drag.start(); });
    return {
      ...drag,
      down(x, y, id) { if (partying && since > 2) finish(); else drag.down(x, y, id); },
      tick(dt) {
        if (!partying) { drag.tick(dt); return; }
        since += dt;
        mesh.rotation.z = Math.sin(clock * 6) * 0.05;
        kid.pose(Math.abs(Math.sin(clock * 6)) * 0.4, clock, true);
        party(dt);
        if (since > 7) finish();
      },
    };
  }

  /* ---------- 4. Say ---------- */

  function say(def) {
    const TRIES = 3, b = board(), fig = figureOf(def), mic = $('mic');
    const k = b.wide ? Math.min(1.75, b.h / 3.9) : 1.5, ground = b.bottom + (b.wide ? 0.1 : 0.4);
    const edge = b.w / 2 - 1.15 * k;
    const s = b.wide ? fit(fig, (edge - k) * 2, b.h * 0.6) : fit(fig, b.w * 0.82, b.h * 0.5);
    const pic = picture(fig, s, {}, 112);
    pic.position.set(b.x, b.top - fig.h * s / 2 - 0.2, 0);
    popIn(pic);

    const pal = makeChild(FRIEND, root);
    let palTalks = false, happy = false, state = 'intro', tries = 0, refused = 0;
    kid.root.visible = true; kid.root.scale.setScalar(k); kid.root.position.set(b.x - edge, ground, 0);
    pal.root.scale.setScalar(k);
    $('skip').hidden = false;

    const { signal } = abort;
    const stopped = () => signal.aborted;
    const speak = async (text, opts) => { palTalks = true; await sound.say(text, opts); palTalks = false; };
    const micLook = (look) => { mic.hidden = !look; mic.dataset.look = look || ''; };

    async function listen() {
      if (state === 'listening' || state === 'done') return;
      state = 'listening'; micLook('on');
      const result = await window.Adi.listen({ word: def.name, soundsLike: SOUNDS_LIKE[def.name], signal });
      if (stopped()) return;
      if (result === 'match') { success(); return; }
      if (result === 'blocked') {
        // Some browsers only allow the microphone after a tap, so ask for one before giving up on it.
        if (++refused < 2) { state = 'needs tap'; micLook('tap'); return; }
        tries = TRIES;
      }
      state = 'asking'; micLook('');
      if (++tries >= TRIES) { await speak(def.name, { pitch: 1.5 }); if (!stopped()) success(); return; }   // trying is enough
      await speak(def.name, { pitch: 1.5 });
      if (!stopped()) listen();
    }

    async function success() {
      state = 'done'; happy = true; micLook('');
      $('skip').hidden = true;
      sound.sfx.cheer();
      for (const o of [kid.root, pal.root, pic]) burst(o.position.x, o.position.y + 2, 8);
      bounce(pic, 1);
      speak(`Great job, ${NAME}!`, { pitch: 1.5 });
      await wait(2.6);
      finish();
    }

    (async () => {
      const from = b.x + b.w / 2 + 2;
      await tween(1.2, (q) => { pal.root.position.set(from + (b.x + edge - from) * q, ground + Math.abs(Math.sin(q * Math.PI * 3)) * 0.5, 0); }, ease.linear);
      state = 'asking';
      await speak(`${NAME}, can you say ${def.name}?`, { pitch: 1.5 });
      if (!stopped()) listen();
    })();

    return {
      down() { if (state === 'needs tap') listen(); },
      skip() { if (state !== 'done') { abort.abort(); sound.hush(); finish(); } },
      tick() {
        const hop = happy ? Math.abs(Math.sin(clock * 7)) : 0;
        if (state !== 'intro') pal.root.position.y = ground + hop * 0.5;
        kid.root.position.y = ground + hop * 0.6;
        pal.pose(hop * 0.7, clock, state === 'intro' || state === 'asking');
        kid.pose(hop * 0.7, clock + 1, false);
        pal.wow(palTalks && Math.sin(clock * 20) > -0.2);
        kid.wow(happy);
      },
    };
  }

  /* ---------- Running them ---------- */

  const SCENES = { find, trace, halves, say, sticker };

  function close() {
    abort?.abort();
    tweens = []; active = null;
    for (const id of ['mic', 'skip']) $(id).hidden = true;
    kid.root.scale.setScalar(1); kid.wow(false);
    if (!root) return;
    root.traverse((o) => {
      if (!o.isMesh) return;
      o.geometry.dispose();
      if (o.userData.owned) o.material.map?.dispose();   // shared part textures stay cached
      o.material.dispose();
    });
    scene.remove(root); root = null;
  }

  $('mic').addEventListener('click', () => { sound.unlock(); active?.down?.(); });
  $('skip').addEventListener('click', () => active?.skip?.());

  return {
    names: Object.keys(SCENES),
    open(kind, def) {
      close();
      root = group(); abort = new AbortController();
      kid.root.visible = false; kid.spin.rotation.z = 0;
      showWord(def.name);
      active = SCENES[kind](def);
    },
    close,
    down: (x, y, id) => active?.down?.(x, y, id),
    move: (x, y, id) => active?.move?.(x, y, id),
    up: (id) => active?.up?.(id),
    tick(dt) {
      clock += dt;
      for (const w of [...tweens]) {
        w.t += dt;
        const k = Math.min(1, w.t / w.time);
        w.step(w.curve(k));
        if (k === 1) { tweens.splice(tweens.indexOf(w), 1); w.done(); }
      }
      active?.tick?.(dt);
    },
  };
};
