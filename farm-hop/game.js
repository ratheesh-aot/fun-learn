/**
 * Farm Hop: one animal per stage, six steps each. Step 0 is the hop, run here: tap anywhere and
 * Adi leaps along five animals carrying 1 to 5 stars, then a tractor drives him on.
 * Steps 1 to 5 are the activities in scenes.js.
 *
 * To open a particular step: ?animal=cow&step=3 (0 to 5).
 */
(async () => {
  'use strict';

  const { sound, face, store, name: NAME } = window.Adi;
  const { ANIMALS, PROPS, STRIPS, adi } = window.FarmArt;
  const photo = await face.loadPhoto();
  sound.unlock();      // allowed when he arrives from the hub; otherwise the first line waits for his first tap
  const voiceReady = Promise.race([sound.loadVoice(window.FARM_VOICE), new Promise((r) => setTimeout(r, 2500))]);

  const STAGES = ['Goat', 'Cow', 'Pig', 'Sheep', 'Duck', 'Horse', 'Hen', 'Dog'].map((n) => ANIMALS.find((a) => a.name === n));
  const HERD = 5;            // animals per stage; the nth carries n stars
  const STAGE_KEY = 'adi.farm-hop.stage', STEP_KEY = 'adi.farm-hop.step';
  const SPACING = 5.2;
  const JUMP = { time: 0.85, height: 2.1 };
  const DWELL = 1.35;        // seconds on each animal before the next tap counts, so the word is heard
  const HINT_AFTER = 6;      // idle seconds before a nudge
  const PPU = 160;           // texture pixels per world unit

  const lerp = THREE.MathUtils.lerp;
  const rand = (a, b) => a + Math.random() * (b - a);
  const $ = (id) => document.getElementById(id);

  /* ---------- Renderer ---------- */

  const canvas = $('stage');
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  camera.position.z = 50;
  const view = { w: 0, h: 0 };

  function resize() {
    const { innerWidth: w, innerHeight: h } = window;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(w, h, false);
    view.h = Math.max(10, 9.4 / (w / h));   // portrait phones: always fit Adi plus the next animal
    view.w = view.h * (w / h);
    Object.assign(camera, { left: -view.w / 2, right: view.w / 2, top: view.h / 2, bottom: -view.h / 2 });
    camera.position.y = view.h * 0.27;
    camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize);
  resize();

  /* ---------- Sprites ---------- */

  function texture(w, h, paint, ppu = PPU) {
    const cv = document.createElement('canvas');
    cv.width = Math.ceil(w * ppu); cv.height = Math.ceil(h * ppu);
    const c = cv.getContext('2d');
    c.scale(ppu, ppu);
    paint(c);
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    t.premultiplyAlpha = true;             // avoids dark fringes around the ink lines
    t.anisotropy = 4;
    return t;
  }

  /** Cached per part and state, so a herd of five shares one set of textures. */
  const textures = new Map();
  function partTexture(part, state) {
    if (!textures.has(part)) textures.set(part, new Map());
    const byState = textures.get(part);
    if (!byState.has(state)) {
      const { box: [x0, y0, x1, y1], draw } = part;
      byState.set(state, texture(x1 - x0, y1 - y0, (c) => { c.translate(-x0, -y0); draw(c, state); }));
    }
    return byState.get(state);
  }

  const material = (map) => new THREE.MeshBasicMaterial({ map, transparent: true, premultipliedAlpha: true, depthTest: false, depthWrite: false });

  function quad([x0, y0, x1, y1], map) {
    const geo = new THREE.PlaneGeometry(x1 - x0, y1 - y0);
    geo.translate((x0 + x1) / 2, -(y0 + y1) / 2, 0);   // art is y-down, world is y-up
    return new THREE.Mesh(geo, material(map));
  }

  /** Paint order is explicit: depth testing is off, so renderOrder decides. */
  function sprite(part, order, parent = scene, states = null) {
    const maps = states && Object.fromEntries(states.map((s) => [s, partTexture(part, s)]));
    const mesh = quad(part.box, maps ? maps[states[0]] : partTexture(part));
    mesh.renderOrder = order;
    mesh.userData.show = (s) => { mesh.material.map = maps[s]; };
    parent.add(mesh);
    return mesh;
  }

  const group = (parent = scene) => { const g = new THREE.Group(); parent.add(g); return g; };

  /* ---------- Scenery: each layer scrolls at its own speed ---------- */

  const strips = [
    { ...STRIPS.farHills, top: 4.2, speed: 0.15, order: -90, ppu: 48 },
    { ...STRIPS.nearHills, top: 2.9, speed: 0.35, order: -80, ppu: 64 },
    { ...STRIPS.fence, top: 1.75, speed: 0.8, order: -60, ppu: 128 },
    { ...STRIPS.grass, top: 0.75, speed: 1, order: -50, ppu: 110 },
  ].map(({ w, h, draw, top, speed, order, ppu }) => {
    const width = 80;
    const map = texture(w, h, draw, ppu);
    map.wrapS = THREE.RepeatWrapping;
    map.repeat.x = width / w;
    const mesh = quad([-width / 2, 0, width / 2, h], map);
    mesh.position.y = top; mesh.renderOrder = order;
    scene.add(mesh);
    return { mesh, map, w, speed };
  });
  // Fills whatever shows below the grass strip on tall screens.
  const soil = new THREE.Mesh(new THREE.PlaneGeometry(80, 20), new THREE.MeshBasicMaterial({ color: '#74b84f', depthTest: false }));
  soil.position.y = -18; soil.renderOrder = -51; soil.material.transparent = true; scene.add(soil);

  const scenery = [
    ['sun', 5, 6.1, 0.02, -100, 1], ['cloud', -3, 6.4, 0.08, -95, 0.8], ['cloud', 9, 5.6, 0.1, -95, 0.65], ['cloud', 16, 7, 0.08, -95, 0.9],
    ['tree', -5, 1.5, 0.35, -75, 0.6], ['barn', 6.5, 1.2, 0.5, -70, 0.8], ['tree', 12, 1.2, 0.5, -71, 0.85],
    ['tree', 20, 1.2, 0.5, -71, 0.7], ['barn', 28, 1.2, 0.5, -70, 0.65], ['tree', 33, 1.2, 0.5, -71, 0.9],
  ].map(([key, x, y, speed, order, scale]) => {
    const mesh = sprite(PROPS[key], order);
    mesh.position.y = y; mesh.scale.setScalar(scale);
    return { mesh, key, x, speed };
  });

  function scrollScenery(t) {
    const cx = camera.position.x;
    for (const s of strips) { s.mesh.position.x = cx; s.map.offset.x = ((cx * s.speed) / s.w) % 1; }
    soil.position.x = cx;
    for (const s of scenery) {
      s.mesh.position.x = s.x + cx * (1 - s.speed) + (s.key === 'cloud' ? Math.sin(t * 0.08 + s.x) * 1.5 : 0);
      if (s.key === 'sun') s.mesh.rotation.z = -t * 0.06;
    }
  }

  /* ---------- Things to stand on ---------- */

  /** Springy platform: `bounce` kicks it, then it wobbles back to rest. */
  function platform(top, standX) {
    const root = group();
    const rig = group(root);
    sprite(PROPS.shadow, 0, root);
    const p = {
      root, rig, top, standX, squash: 0, vel: 0,
      bounce(k) { p.vel += k; },
      update(dt) {
        p.vel += (-190 * p.squash - 11 * p.vel) * dt;
        p.squash += p.vel * dt;
        rig.scale.set(1 + p.squash * 0.55, 1 - p.squash, 1);
      },
      get standY() { return top * rig.scale.y; },
    };
    return p;
  }

  function buildAnimal(def, i) {
    const p = platform(def.top, def.bird ? -0.35 : -0.42);
    const base = 10 + i * 10;
    const at = (part, order, states, [x, y] = part.at) => {
      const m = sprite(part, base + order, p.rig, states);
      m.position.set(x, y, 0);
      return m;
    };
    const tail = def.tail && at(def.tail, 0);
    const legs = def.legs.x.map((x, k) => {
      const m = at(def.legs, 1, null, [x, def.legs.y]);
      if (!def.bird && k % 2) m.material.color.set('#cfc6cc');   // far-side legs sit in shade
      return m;
    });
    at(def.body, 2);
    const wing = def.wing && at(def.wing, 3);
    const head = at(def.head, 4, ['open', 'blink', 'talk']);
    const seed = i * 1.7;
    let talkUntil = 0, blinkAt = rand(1, 4), dance = 0;

    // Stars to collect: a gentle arc over the animal's back.
    const count = i + 1, mid = (count - 1) / 2;
    const starGroup = group(p.root);
    starGroup.position.set(0.15, def.top + 1.9, 0);
    const stars = Array.from({ length: count }, (_, k) => {
      const m = sprite(PROPS.star, 350, starGroup);
      m.position.x = (k - mid) * 0.76;
      return m;
    });

    return Object.assign(p, {
      def, count,
      reset() { dance = 0; talkUntil = 0; p.squash = p.vel = 0; starGroup.visible = true; },
      collect() {
        starGroup.visible = false;
        for (const m of stars) burst(p.root.position.x + starGroup.position.x + m.position.x, starGroup.position.y, 4, { speed: 4 });
      },
      /** The next animal's stars pulse; the ones further along just wait. */
      animateStars(t, active) {
        stars.forEach((m, k) => {
          m.position.y = 0.3 - Math.abs(k - mid) * 0.14 + (active ? Math.sin(t * 4 + k * 0.9) * 0.12 : 0);
          m.rotation.z = active ? Math.sin(t * 3 + k) * 0.15 : 0;
          m.scale.setScalar(active ? 1.02 + Math.sin(t * 4 + k) * 0.08 : 0.85);
        });
      },
      talk(t) { talkUntil = t + 1.3; },
      set dancing(on) { dance = on ? 1 : 0; },
      animate(dt, t) {
        p.update(dt);
        const talking = t < talkUntil;
        if (t > blinkAt + 0.14) blinkAt = t + rand(1.8, 5);
        head.userData.show(talking && Math.sin(t * 22) > -0.2 ? 'talk' : t > blinkAt ? 'blink' : 'open');
        const lively = talking || dance;
        head.rotation.z = Math.sin(t * (lively ? 9 : 1.6) + seed) * (lively ? 0.1 : 0.035);
        head.position.y = def.head.at[1] + Math.sin(t * 2 + seed) * 0.025;
        if (tail) tail.rotation.z = Math.sin(t * (lively ? 14 : 3) + seed) * (lively ? 0.35 : 0.14);
        if (wing) wing.rotation.z = lively ? -Math.abs(Math.sin(t * 13)) * 0.8 : Math.sin(t * 2 + seed) * 0.05;
        p.rig.position.y = dance * Math.abs(Math.sin(t * 6 + seed)) * 0.35;
        if (dance) legs.forEach((l, k) => { l.rotation.z = Math.sin(t * 12 + k * 2) * 0.12; });
        else legs.forEach((l) => { l.rotation.z = 0; });
      },
    });
  }

  /** Herds are built the first time their stage comes up, then kept. */
  const herds = new Map();
  function herdOf(def) {
    if (!herds.has(def)) herds.set(def, Array.from({ length: HERD }, (_, i) => buildAnimal(def, i)));
    return herds.get(def);
  }

  const hay = platform(1.5, 0);
  sprite(PROPS.hay, 5, hay.rig);

  const tractor = platform(1.88, -0.5);
  tractor.root.children[0].scale.x = 1.4;
  sprite(PROPS.tractor, 200, tractor.rig);
  const wheels = [[-0.85, 1, 1], [1.55, 0.68, 0.68]].map(([x, y, s]) => {
    const w = sprite(PROPS.wheel, 310, tractor.rig);        // in front of Adi, so he looks seated
    w.position.set(x, y, 0); w.scale.setScalar(s);
    return w;
  });

  /* ---------- Adi ---------- */

  function makeChild(art, parent = scene) {
    const root = group(parent);           // soles of the boots
    const spin = group(root); spin.position.y = 1.15;
    const figure = group(spin); figure.position.y = -1.15;
    const put = (part, order, x, y, states) => { const m = sprite(part, 300 + order, figure, states); m.position.set(x, y, 0); return m; };
    const legs = [put(art.leg, 0, -0.19, 0.6), put(art.leg, 1, 0.19, 0.6)];
    const arms = [put(art.arm, 0, -0.4, 1.35), put(art.arm, 4, 0.4, 1.35)];
    put(art.torso, 2, 0, 0.92);
    const head = put(art.head, 5, 0, 2.12, ['open', 'talk']);

    /** air: 0 standing, 1 full leap pose. */
    function pose(air, t, wave) {
      const sway = Math.sin(t * 2.4) * 0.06;
      arms[0].rotation.z = lerp(-0.25 + sway, -2.5, air);
      arms[1].rotation.z = wave ? 2.4 + Math.sin(t * 13) * 0.35 : lerp(0.25 - sway, 2.5, air);
      legs[0].rotation.z = lerp(0, -0.75, air);
      legs[1].rotation.z = lerp(0, 0.6, air);
      head.rotation.z = Math.sin(t * 1.7) * 0.04 * (1 - air);
      head.position.y = 2.12 + Math.sin(t * 2.4) * 0.02;
    }
    return { root, spin, pose, wow: (on) => head.userData.show(on ? 'talk' : 'open') };
  }
  const kid = makeChild(adi(photo));

  /* ---------- Particles ---------- */

  const starMap = partTexture(PROPS.star), confettiMap = partTexture(PROPS.confetti);
  const particles = Array.from({ length: 90 }, () => {
    const mesh = quad(PROPS.star.box, starMap);
    mesh.visible = false; mesh.renderOrder = 400; scene.add(mesh);
    return { mesh, life: 0 };
  });

  function burst(x, y, count, { speed = 6, size = 1, colors = null, gravity = 9 } = {}) {
    for (const p of particles) {
      if (count <= 0) break;
      if (p.life > 0) continue;
      count--;
      const a = rand(0, Math.PI * 2), v = rand(0.4, 1) * speed;
      const life = rand(0.6, 1.1) * (colors ? 2.2 : 1);
      Object.assign(p, { vx: Math.cos(a) * v, vy: Math.sin(a) * v + speed * 0.35, spin: rand(-6, 6), life, total: life, size: rand(0.5, 1) * size, gravity });
      p.mesh.material.map = colors ? confettiMap : starMap;
      p.mesh.material.color.set(colors ? colors[count % colors.length] : '#fff');
      p.mesh.position.set(x, y, 0); p.mesh.visible = true;
    }
  }

  function updateParticles(dt) {
    for (const p of particles) {
      if (p.life <= 0) continue;
      p.life -= dt;
      p.vy -= p.gravity * dt; p.vx *= 1 - 1.4 * dt;
      p.mesh.position.x += p.vx * dt; p.mesh.position.y += p.vy * dt;
      p.mesh.rotation.z += p.spin * dt;
      p.mesh.scale.setScalar(p.size * Math.min(1, (p.life / p.total) * 3));
      p.mesh.visible = p.life > 0;
    }
  }

  /* ---------- Game flow ---------- */

  const PARTY = ['#d8433f', '#ffcf4a', '#3f78b5', '#79b356', '#f5a0b5', '#fff'];
  let stage = 0, step = 0, herd = [], stops = [], index = 0, phase = 'ready', clock = 0, since = 0, hintAt = HINT_AFTER, jump = null, tractorHop = 0;

  const setPhase = (p) => { phase = p; since = 0; };
  const standOn = (s) => ({ x: s.root.position.x + s.standX, y: s.root.position.y + s.standY });

  const scenes = window.FarmScenes({ scene, camera, view, texture, quad, sprite, group, burst, sound, showWord, name: NAME, all: STAGES, party: confetti, makeChild, kid, finish: nextStep });
  const STEPS = 1 + scenes.names.length;
  $('steps').append(...Array.from({ length: STEPS }, () => document.createElement('i')));

  /** Opens one step of one animal's stage. */
  function open(n, k) {
    stage = n; step = k;
    store.set(STAGE_KEY, String(n)); store.set(STEP_KEY, String(k));   // reopening the game carries on from here
    const inScene = k > 0;
    document.body.classList.toggle('in-scene', inScene);
    [...$('steps').children].forEach((el, i) => el.classList.toggle('done', i <= k));
    for (const s of scenery) s.mesh.visible = !(inScene && ['barn', 'tree'].includes(s.key));   // keep puzzles easy to see
    scenes.close();
    if (!inScene) { startHop(); return; }
    for (const p of [hay, tractor, ...herd]) p.root.visible = false;
    camera.position.x = 3 + k * 4;
    setPhase('scene');
    scenes.open(scenes.names[k - 1], STAGES[n]);
  }

  function startHop() {
    const n = stage;
    herd.forEach((a) => { a.root.visible = false; });
    herd = herdOf(STAGES[n]);
    herd.forEach((a) => { a.root.visible = true; a.reset(); });
    kid.root.visible = hay.root.visible = tractor.root.visible = true;
    stops = [hay, ...herd, tractor];
    stops.forEach((s, i) => { s.root.position.x = i * SPACING; });
    index = 0; hintAt = HINT_AFTER;
    const start = standOn(hay);
    kid.root.position.set(start.x, start.y, 0);
    camera.position.x = cameraGoal();
    markStage();
    showWord(STAGES[n].name);
    setPhase('ready');
  }

  function markStage() {
    [...$('stages').children].forEach((li, i) => {
      li.classList.toggle('done', i < stage);
      li.toggleAttribute('aria-current', i === stage);
    });
  }

  $('stages').append(...STAGES.map(({ name, head }) => {
    const li = document.createElement('li'), cv = document.createElement('canvas'), c = cv.getContext('2d');
    li.setAttribute('aria-label', name);
    cv.width = cv.height = 128;
    c.scale(128 / 2.8, 128 / 2.8); c.translate(1.4, 1.5);
    head.draw(c, 'open');
    li.append(cv);
    return li;
  }));

  const STAR_SVG = '<svg viewBox="-12 -12 24 24"><path d="M0-10 3-3.7 9.6-3 4.8 1.7 6 8.4 0 5.2-6 8.4-4.8 1.7-9.6-3-3-3.7Z" fill="#ffd23f" stroke="#3b2a26" stroke-width="2" stroke-linejoin="round"/></svg>';

  function showWord(text, stars = 0) {
    $('name').replaceChildren(...[...text].map((ch, i) => {
      const s = document.createElement('span');
      s.textContent = ch; s.style.setProperty('--i', i);
      return s;
    }));
    $('count').innerHTML = STAR_SVG.repeat(stars);
    [...$('count').children].forEach((el, i) => el.style.setProperty('--i', i));
  }

  function leap() {
    const from = standOn(stops[index]);
    stops[index].bounce(4.5);
    index++;
    jump = { from, flip: index === 3 || stops[index] === tractor };
    kid.wow(true);
    showWord('');
    sound.sfx.boing();
    setPhase('jump');
  }

  function land() {
    const stop = stops[index], { x, y } = standOn(stop);
    stop.bounce(5.5);
    kid.wow(false); kid.spin.rotation.z = 0;
    burst(x, y + 0.4, 8);
    if (stop === tractor) return celebrate();
    const n = stop.count;
    stop.collect();
    sound.sfx.land(n - 1);
    showWord(stop.def.name, n);
    sound.say(stop.def.name, { delay: 0.3 });   // after the landing chime
    stop.talk(clock);
    setPhase('land');
  }

  function celebrate() {
    showWord(`Yay ${NAME}!`);
    sound.sfx.cheer();
    sound.say(`Yay! Well done, ${NAME}!`, { pitch: 1.3 });
    herd.forEach((a) => { a.dancing = true; });
    setPhase('party');
  }

  function confetti(dt) {
    if (Math.random() < dt * 5) burst(camera.position.x + rand(-0.45, 0.45) * view.w, camera.position.y + view.h * 0.3, 8, { colors: PARTY, speed: 4, gravity: 4, size: 0.45 });
  }

  async function nextStep() {
    if (phase === 'wipe') return;
    setPhase('wipe');
    $('wipe').classList.add('closed');
    await new Promise((r) => setTimeout(r, 650));
    if (step + 1 < STEPS) open(stage, step + 1);
    else open((stage + 1) % STAGES.length, 0);
    $('wipe').classList.remove('closed');
    if (step) return;                        // activities do their own talking
    sound.say(STAGES[stage].name);
    herd[0].talk(clock);
  }

  const toWorld = (e) => [camera.position.x + (e.clientX / innerWidth - 0.5) * view.w, camera.position.y + (0.5 - e.clientY / innerHeight) * view.h];

  function tap(e) {
    sound.unlock();
    // Every touch answers, even when it is not time to jump yet.
    if (e) {
      const [x, y] = toWorld(e);
      burst(x, y, 3, { speed: 3, size: 0.6 });
      if (phase === 'scene') { scenes.down(x, y, e.pointerId); return; }
    }
    if (phase === 'scene') return;
    if (phase === 'ready') leap();
    else if (phase === 'party' && since > 1.8) { setPhase('drive'); sound.sfx.boing(); }
    else sound.sfx.pop();
  }

  const cameraGoal = () => kid.root.position.x + Math.min(view.w * 0.2, SPACING / 2 + 0.2);

  function tick(dt) {
    clock += dt; since += dt;
    if (step) {
      if (phase === 'scene') scenes.tick(dt);
      scrollScenery(clock);
      updateParticles(dt);
      return;
    }
    hay.update(dt); tractor.update(dt);
    herd.forEach((a, i) => {
      a.animate(dt, clock);
      a.animateStars(clock, phase === 'ready' && i === index);   // stop 0 is the hay bale, so herd[index] is next
    });

    let air = 0, wave = false;
    if (phase === 'jump') {
      const k = Math.min(since / JUMP.time, 1), to = standOn(stops[index]);
      kid.root.position.x = lerp(jump.from.x, to.x, k);
      kid.root.position.y = lerp(jump.from.y, to.y, k) + 4 * JUMP.height * k * (1 - k);
      air = Math.min(1, Math.sin(k * Math.PI) * 1.6);
      if (jump.flip) kid.spin.rotation.z = -Math.PI * 2 * THREE.MathUtils.smoothstep(k, 0.12, 0.88);
      if (k === 1) land();
    } else {
      if (phase === 'drive') {
        tractor.root.position.x += Math.min(since * 7, 9) * dt;
        wheels.forEach((w) => { w.rotation.z -= dt * 8; });
        tractor.root.position.y = Math.abs(Math.sin(clock * 16)) * 0.05;
      }
      const { x, y } = standOn(stops[index]);
      kid.root.position.set(x, y, 0);
      if (phase === 'party' || phase === 'drive') {
        wave = true;
        kid.root.position.y += phase === 'party' ? Math.abs(Math.sin(clock * 6)) * 0.3 : 0;
        confetti(dt);
      }
      if (phase === 'land' && since > DWELL) setPhase('ready');
      // No stars on the tractor, so it bounces to say "me next".
      if (phase === 'ready' && index === HERD && clock > tractorHop) { tractorHop = clock + 1.1; tractor.bounce(3.5); }
      if (phase === 'ready' && since > hintAt) {
        hintAt = since + 9;
        stops[index].bounce(3);
        sound.say(`Tap to jump, ${NAME}!`);
      }
      if (phase === 'ready' && since > HINT_AFTER) wave = since % 9 < 5;
      // The tractor leaves by itself if nobody taps, so the game never gets stuck.
      if (phase === 'party' && since > 7) setPhase('drive');
      if (phase === 'drive' && since > 2.4) nextStep();
    }
    kid.pose(air, clock, wave);

    if (phase !== 'drive' && phase !== 'wipe') camera.position.x = THREE.MathUtils.damp(camera.position.x, cameraGoal(), 3.2, dt);
    scrollScenery(clock);
    updateParticles(dt);
  }

  /* ---------- Input ---------- */

  canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); tap(e); });
  canvas.addEventListener('pointermove', (e) => { if (phase === 'scene' && canvas.hasPointerCapture(e.pointerId)) scenes.move(...toWorld(e), e.pointerId); });
  for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, (e) => scenes.up(e.pointerId));
  // iOS only unlocks audio on touchend/click, not pointerdown.
  canvas.addEventListener('click', sound.unlock);
  addEventListener('keydown', (e) => {
    if (e.repeat || e.target !== document.body || !['Space', 'Enter', 'ArrowRight'].includes(e.code)) return;
    e.preventDefault(); tap();
  });
  addEventListener('contextmenu', (e) => e.preventDefault());

  const mute = $('mute');
  mute.setAttribute('aria-pressed', sound.muted);
  mute.addEventListener('click', () => {
    sound.muted = !sound.muted;
    mute.setAttribute('aria-pressed', sound.muted);
    mute.blur();
  });

  await voiceReady;    // the first scene speaks at once, so have the recordings decoded
  const asked = new URLSearchParams(location.search);
  const askedStage = STAGES.findIndex((a) => a.name.toLowerCase() === asked.get('animal')?.toLowerCase());
  if (askedStage >= 0) open(askedStage, (Number(asked.get('step')) || 0) % STEPS);
  else open((Number(store.get(STAGE_KEY)) || 0) % STAGES.length, (Number(store.get(STEP_KEY)) || 0) % STEPS);

  // Activities lay themselves out once, so turning the tablet starts the current one again.
  matchMedia('(orientation: portrait)').addEventListener('change', () => { if (phase === 'scene') { resize(); open(stage, step); } });

  const timer = { last: performance.now() };
  renderer.setAnimationLoop((now) => {
    tick(Math.min((now - timer.last) / 1000, 0.05));
    timer.last = now;
    renderer.render(scene, camera);
  });
})();
