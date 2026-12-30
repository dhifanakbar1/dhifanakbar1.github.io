/* Cinematic opening: cockpit photo -> fly out through the windshield -> realistic A380 on the apron
   -> blueprint with structure breakdown -> Stuttgart airport drawing with relocation boards.
   Scroll-driven with GSAP ScrollTrigger; renders only when the scroll position changes. */
(function () {
  const intro = document.getElementById('intro');
  if (!intro) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let hasGL = false;
  try { const c = document.createElement('canvas'); hasGL = !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) {}
  if (!hasGL || !window.THREE || !window.gsap || !window.ScrollTrigger) { intro.classList.add('nogl'); return; }

  const T = THREE;
  const $ = s => intro.querySelector(s);
  const cv = $('#gl'), photo = $('#photo'), tagsEl = $('#tags'), wires = $('#wires');
  const lin = h => new T.Color(h).convertSRGBToLinear();
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const seg = (x, a, b) => clamp((x - a) / (b - a));
  const ease = t => t * t * (3 - 2 * t);

  /* ---------- renderer, scene ---------- */
  const small = innerWidth < 760;
  const R = new T.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance' });
  R.setPixelRatio(Math.min(devicePixelRatio, small ? 1.5 : 1.75));
  R.outputEncoding = T.sRGBEncoding;
  R.toneMapping = T.ACESFilmicToneMapping;
  R.toneMappingExposure = 0.9;
  R.shadowMap.enabled = true;
  R.shadowMap.type = T.PCFSoftShadowMap;

  const scene = new T.Scene();
  const cam = new T.PerspectiveCamera(42, 1, 0.08, 900);
  const SKY = new T.Color('#c3d1de'), NAVY = new T.Color('#0a1b46');
  const SKYL = lin('#c3d1de'), NAVYL = lin('#0a1b46'), BLUEL = lin('#4c7cf0');
  scene.background = SKY.clone();
  scene.fog = new T.Fog(SKYL.clone(), 70, 340);

  // sky dome (also used to build the reflection map)
  const skyU = { top: { value: new T.Color('#6f98c4') }, bot: { value: new T.Color('#e9eef2') }, gnd: { value: new T.Color('#7d8186') }, navy: { value: NAVY }, fade: { value: 0 } };
  const skyMat = new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, fog: false, uniforms: skyU,
    vertexShader: 'varying vec3 p;void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'uniform vec3 top,bot,gnd,navy;uniform float fade;varying vec3 p;void main(){vec3 c=p.y>0.?mix(bot,top,pow(p.y,.55)):mix(bot,gnd,min(1.,-p.y*5.));gl_FragColor=vec4(mix(c,navy,fade),1.);}'
  });
  const envScene = new T.Scene();
  envScene.add(new T.Mesh(new T.SphereGeometry(50, 32, 16), skyMat));
  const dome = new T.Mesh(new T.SphereGeometry(600, 32, 16), skyMat);
  scene.add(dome);

  const hemi = new T.HemisphereLight(0xdfe8f2, 0x7a7d82, 1.0);
  scene.add(hemi);
  const sun = new T.DirectionalLight(0xfff4e6, 2.4);
  sun.position.set(28, 42, 18);
  sun.castShadow = true;
  sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 140 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  scene.add(sun);

  const GROUND_Y = -1.75;
  const parts = [];       // {mat, base, edge}
  const structMats = [];  // blueprint-only line materials
  const edgeMat = () => new T.LineBasicMaterial({ color: 0xd6e4ff, transparent: true, opacity: 0, depthWrite: false });
  function part(geo, hex, o = {}) {
    const mat = new T.MeshStandardMaterial({ color: lin(hex), metalness: o.metal ?? 0.12, roughness: o.rough ?? 0.38, side: o.side ?? T.DoubleSide, map: o.map || null, envMapIntensity: o.env ?? 0.9 });
    const m = new T.Mesh(geo, mat);
    m.castShadow = o.cast !== false; m.receiveShadow = true;
    const e = new T.LineSegments(new T.EdgesGeometry(geo, o.thr ?? 24), edgeMat());
    m.add(e);
    parts.push({ mat, base: mat.color.clone(), edge: e.material, map: mat.map });
    return m;
  }
  function lines(pts, op = 0.55, parent) {
    const g = new T.BufferGeometry().setFromPoints(pts);
    const mat = new T.LineBasicMaterial({ color: 0x9ec0ff, transparent: true, opacity: 0, depthWrite: false });
    mat.userData.max = op;
    structMats.push(mat);
    const l = new T.LineSegments(g, mat);
    if (parent) parent.add(l);
    return l;
  }
  const V = (x, y, z) => new T.Vector3(x, y, z);

  /* ---------- ground, apron, hangar ---------- */
  const gc = document.createElement('canvas'); gc.width = gc.height = 512;
  { const x = gc.getContext('2d'); x.fillStyle = '#8c9094'; x.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 2600; i++) { x.fillStyle = `rgba(${Math.random() < .5 ? '255,255,255' : '40,40,40'},${Math.random() * .05})`; x.fillRect(Math.random() * 512, Math.random() * 512, 2, 2); }
    x.strokeStyle = 'rgba(60,60,60,.35)'; x.lineWidth = 2; for (let i = 0; i <= 512; i += 128) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 512); x.stroke(); x.beginPath(); x.moveTo(0, i); x.lineTo(512, i); x.stroke(); } }
  const gtex = new T.CanvasTexture(gc); gtex.wrapS = gtex.wrapT = T.RepeatWrapping; gtex.repeat.set(70, 70); gtex.encoding = T.sRGBEncoding; gtex.anisotropy = 4;
  const groundMat = new T.MeshStandardMaterial({ color: 0xffffff, map: gtex, roughness: 0.92, metalness: 0, transparent: true });
  const ground = new T.Mesh(new T.PlaneGeometry(700, 700), groundMat);
  ground.rotation.x = -Math.PI / 2; ground.position.y = GROUND_Y; ground.receiveShadow = true;
  scene.add(ground);

  const real = new T.Group(); scene.add(real); // things that only exist in the realistic phase
  const yellow = new T.MeshStandardMaterial({ color: lin('#e8b31c'), roughness: .6, transparent: true });
  const strip = (x, z, w, d) => { const m = new T.Mesh(new T.PlaneGeometry(w, d), yellow); m.rotation.x = -Math.PI / 2; m.position.set(x, GROUND_Y + 0.01, z); m.receiveShadow = true; real.add(m); };
  strip(0, -12, 0.12, 40); strip(0, 8, 0.12, 14); strip(-6, -6.5, 12, 0.12);

  const hangar = new T.Group(); scene.add(hangar);
  { const body = part(new T.BoxGeometry(48, 15, 22), '#dfe3e7', { rough: .7, metal: .05, side: T.FrontSide });
    body.position.set(0, GROUND_Y + 7.5, -40); hangar.add(body);
    const door = part(new T.PlaneGeometry(40, 11.5), '#56616d', { rough: .5, metal: .4, cast: false });
    door.position.set(0, GROUND_Y + 5.75, -28.95); hangar.add(door);
    const roof = part(new T.CylinderGeometry(11, 11, 48, 24, 1, false, 0, Math.PI), '#cfd4d9', { rough: .6, side: T.FrontSide });
    roof.rotation.z = Math.PI / 2; roof.rotation.y = Math.PI / 2; roof.scale.set(1, 1, 0.28); roof.position.set(0, GROUND_Y + 15, -40); hangar.add(roof);
    const seams = []; for (let i = -16; i <= 16; i += 8) seams.push(V(i, GROUND_Y, -28.9), V(i, GROUND_Y + 11.5, -28.9));
    const sl = new T.LineSegments(new T.BufferGeometry().setFromPoints(seams), new T.LineBasicMaterial({ color: 0x3a434d })); real.add(sl);
    const side = part(new T.BoxGeometry(18, 6, 12), '#c9ced3', { rough: .8, side: T.FrontSide }); side.position.set(36, GROUND_Y + 3, -36); hangar.add(side);
  }

  /* ---------- A380 ---------- */
  const ac = new T.Group(); scene.add(ac);
  const L = 14, RAD = 0.74, YS = 1.2;
  // fuselage livery texture: white body, grey belly, two decks of windows, cockpit glazing
  const fc = document.createElement('canvas'); fc.width = 1024; fc.height = 1024;
  { const x = fc.getContext('2d'); const W = 1024, H = 1024;
    x.fillStyle = '#f4f5f6'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#9aa1a8'; x.fillRect(0, 0, W * 0.13, H); x.fillRect(W * 0.87, 0, W * 0.13, H);
    const row = (u, v0, v1, step, w, h) => { for (let v = v0; v < v1; v += step) { x.fillRect(u * W - w / 2, (1 - v) * H - h / 2, w, h); } };
    x.fillStyle = '#1d2530';
    [0.235, 0.765].forEach(u => row(u, 0.17, 0.74, 0.0085, 5, 4));
    [0.335, 0.665].forEach(u => row(u, 0.19, 0.72, 0.0085, 5, 4));
    // doors
    x.strokeStyle = '#b9bfc5'; x.lineWidth = 2;
    [0.2, 0.33, 0.47, 0.6, 0.71].forEach(v => [0.235, 0.765].forEach(u => x.strokeRect(u * W - 9, (1 - v) * H - 9, 18, 14)));
    // cockpit windows near the nose, upper sides
    x.fillStyle = '#141a22';
    [[0.395, 0.462], [0.538, 0.605]].forEach(([a, b]) => { x.beginPath(); x.moveTo(a * W, (1 - 0.062) * H); x.lineTo(b * W, (1 - 0.062) * H); x.lineTo(b * W - 6, (1 - 0.078) * H); x.lineTo(a * W + 6, (1 - 0.078) * H); x.fill(); });
    x.fillRect(0.466 * W, (1 - 0.074) * H, 0.068 * W, 0.012 * H);
  }
  const ftex = new T.CanvasTexture(fc); ftex.encoding = T.sRGBEncoding; ftex.anisotropy = 8;
  const prof = [];
  for (let i = 0; i <= 60; i++) {
    const u = i / 60; let r;
    if (u < 0.13) r = RAD * Math.pow(Math.sin((u / 0.13) * Math.PI / 2), 0.62);
    else if (u < 0.7) r = RAD;
    else r = RAD * (1 - Math.pow((u - 0.7) / 0.3, 1.6)) * 0.9 + 0.08;
    prof.push(new T.Vector2(Math.max(r, 0.002), u * L - L / 2));
  }
  const fus = part(new T.LatheGeometry(prof, 48), '#ffffff', { map: ftex, side: T.FrontSide, rough: .3, thr: 35 });
  fus.rotation.x = Math.PI / 2; fus.scale.set(1, 1, YS);
  ac.add(fus);
  // frames and stringers (blueprint)
  { const p = []; for (let z = -4.8; z <= 4.6; z += 0.8) { const n = 28; for (let k = 0; k < n; k++) { const a = k / n * 6.283, b = (k + 1) / n * 6.283; p.push(V(Math.sin(a) * RAD * 1.002, Math.cos(a) * RAD * YS * 1.002, z), V(Math.sin(b) * RAD * 1.002, Math.cos(b) * RAD * YS * 1.002, z)); } }
    for (let k = 0; k < 16; k++) { const a = k / 16 * 6.283; p.push(V(Math.sin(a) * RAD, Math.cos(a) * RAD * YS, -5.2), V(Math.sin(a) * RAD, Math.cos(a) * RAD * YS, 4.8)); }
    p.push(V(-RAD, 0.05, -5.2), V(RAD, 0.05, -5.2), V(-RAD, 0.05, 4.8), V(RAD, 0.05, 4.8), V(-RAD * .98, 0.05, -5.2), V(-RAD * .98, 0.05, 4.8), V(RAD * .98, 0.05, -5.2), V(RAD * .98, 0.05, 4.8));
    lines(p, 0.45, ac); }

  function planform(pts, th, bev) {
    const sh = new T.Shape(); sh.moveTo(pts[0][0], pts[0][1]); pts.slice(1).forEach(q => sh.lineTo(q[0], q[1])); sh.closePath();
    const g = new T.ExtrudeGeometry(sh, { depth: th, bevelEnabled: !!bev, bevelThickness: bev, bevelSize: bev, bevelSegments: 2 });
    g.rotateX(-Math.PI / 2); return g;
  }
  const mirror = g => { const c = g.clone(); c.scale(-1, 1, 1); return c; };
  const WING = [[0, 0], [7.5, -4.0], [7.5, -4.85], [2.7, -4.55], [0, -4.6]];
  const wingGeo = planform(WING, 0.12, 0.05);
  const wings = [];
  [1, -1].forEach(sd => {
    const w = part(sd > 0 ? wingGeo : mirror(wingGeo), '#eef0f2', { rough: .32 });
    w.position.set(sd * 0.55, -0.42, -1.7); w.rotation.z = sd * 0.075;
    ac.add(w); wings.push(w);
    // spars and ribs
    const p = [], th = 0.1;
    const at = (sx, sy) => V(sd * sx, th, -sy);
    const le = s => -4.0 * s / 7.5, te = s => (s < 2.7 ? -4.6 + 0.05 * s / 2.7 : -4.55 - 0.3 * (s - 2.7) / 4.8);
    for (const f of [0.15, 0.62]) { for (let s = 0; s < 7.4; s += 0.5) { const s2 = Math.min(7.4, s + 0.5); p.push(at(s, le(s) + (te(s) - le(s)) * f), at(s2, le(s2) + (te(s2) - le(s2)) * f)); } }
    for (let s = 0.4; s < 7.4; s += 0.45) p.push(at(s, le(s) + (te(s) - le(s)) * 0.12), at(s, le(s) + (te(s) - le(s)) * 0.7));
    lines(p, 0.6, w);
  });
  // engines
  const nprof = [[0.36, 0], [0.47, 0.25], [0.5, 0.9], [0.44, 1.8], [0.3, 2.3]].map(q => new T.Vector2(q[0], q[1]));
  const nacGeo = new T.LatheGeometry(nprof, 28); nacGeo.rotateX(-Math.PI / 2); // front at z=0 going -> +z? (rotate: y -> -z) so front at 0, back at -2.3; flip:
  nacGeo.rotateY(Math.PI);
  const engines = [];
  [[2.75, 1], [4.85, 1], [2.75, -1], [4.85, -1]].forEach(([x, sd]) => {
    const g = new T.Group();
    const n = part(nacGeo, '#d7dbe0', { metal: .35, rough: .28, thr: 40 }); g.add(n);
    const fan = new T.Mesh(new T.CircleGeometry(0.37, 28), new T.MeshStandardMaterial({ color: lin('#20252c'), metalness: .6, roughness: .4 }));
    fan.position.z = 0.02; fan.rotation.y = Math.PI; g.add(fan);
    parts.push({ mat: fan.material, base: fan.material.color.clone(), edge: null });
    const cone = part(new T.ConeGeometry(0.2, 0.5, 18), '#8b929a', { metal: .5 }); cone.rotation.x = Math.PI / 2; cone.position.z = 2.45; g.add(cone);
    const py = part(new T.BoxGeometry(0.12, 0.6, 1.9), '#e6e9ec'); py.position.set(0, 0.42, 0.95); g.add(py);
    const le = -1.7 + 4.0 * x / 7.5;
    g.position.set(sd * x, -0.42 + 0.075 * x - 0.95, le - 1.05);
    g.userData.base = g.position.clone(); g.userData.sd = sd;
    ac.add(g); engines.push(g);
    lines([V(0, 0, 0.3), V(0, 0, 2.2), V(0.47, 0, 0.3), V(-0.47, 0, 0.3), V(0, 0.47, 0.3), V(0, -0.47, 0.3)], 0.5, g);
  });
  // tail
  const stabGeo = planform([[0, 0], [3.3, -1.9], [3.3, -2.6], [0, -2.5]], 0.07, 0.03);
  const stabs = [];
  [1, -1].forEach(sd => { const s = part(sd > 0 ? stabGeo : mirror(stabGeo), '#eef0f2'); s.position.set(sd * 0.2, 0.15, 4.25); s.rotation.z = sd * 0.06; ac.add(s); stabs.push(s); });
  const finGeo = (() => { const sh = new T.Shape(); [[0, 0], [3.2, 0], [1.45, 3.5], [0.35, 3.5]].forEach((q, i) => i ? sh.lineTo(q[0], q[1]) : sh.moveTo(q[0], q[1])); sh.closePath(); const g = new T.ExtrudeGeometry(sh, { depth: 0.12, bevelEnabled: true, bevelThickness: .03, bevelSize: .03, bevelSegments: 2 }); g.rotateY(Math.PI / 2); return g; })();
  const fin = part(finGeo, '#0c1f52', { rough: .3, metal: .2 });
  fin.position.set(-0.06, 0.62, 6.65); ac.add(fin);
  lines([V(0.07, 0.4, -0.5), V(0.07, 3.2, -1.6), V(0.07, 0.4, -2.4), V(0.07, 3.2, -2.1), V(0.07, 1.2, -0.7), V(0.07, 1.2, -2.8), V(0.07, 2.2, -1.1), V(0.07, 2.2, -2.5)], 0.6, fin);
  // landing gear
  const gearMat = '#3a3f46';
  const wheel = new T.CylinderGeometry(0.19, 0.19, 0.16, 16); wheel.rotateZ(Math.PI / 2);
  const gear = new T.Group(); ac.add(gear);
  const addGear = (x, z, n) => {
    const leg = part(new T.CylinderGeometry(0.05, 0.05, 0.75, 8), '#b8bec5', { metal: .6 }); leg.position.set(x, -1.2, z); gear.add(leg);
    for (let i = 0; i < n; i++) for (const dx of [-0.1, 0.1]) { const w = part(wheel, gearMat, { rough: .8 }); w.position.set(x + dx, GROUND_Y + 0.19, z + (i - (n - 1) / 2) * 0.42); gear.add(w); }
  };
  addGear(0, -5.3, 1); addGear(0.5, 0.9, 3); addGear(-0.5, 0.9, 3); addGear(1.5, 0.3, 2); addGear(-1.5, 0.3, 2);

  /* ---------- Stuttgart airport drawing ---------- */
  const airport = new T.Group(); scene.add(airport);
  const draws = []; // {geo,count,mat}
  function drawing(pts, color = 0xd6e4ff, op = 0.9) {
    const g = new T.BufferGeometry().setFromPoints(pts);
    const mat = new T.LineBasicMaterial({ color, transparent: true, opacity: op, depthWrite: false });
    const l = new T.LineSegments(g, mat); l.visible = false;
    airport.add(l); draws.push({ g, n: pts.length, l });
    return l;
  }
  const Y = GROUND_Y + 0.02;
  const rect = (x0, z0, x1, z1, y = Y) => [V(x0, y, z0), V(x1, y, z0), V(x1, y, z0), V(x1, y, z1), V(x1, y, z1), V(x0, y, z1), V(x0, y, z1), V(x0, y, z0)];
  const box = (x, z, w, d, h) => { const a = rect(x - w / 2, z - d / 2, x + w / 2, z + d / 2), b = rect(x - w / 2, z - d / 2, x + w / 2, z + d / 2, Y + h); const v = []; [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([i, j]) => v.push(V(x + i * w / 2, Y, z + j * d / 2), V(x + i * w / 2, Y + h, z + j * d / 2))); return a.concat(b, v); };
  const circle = (x, z, r, y = Y, n = 40) => { const p = []; for (let k = 0; k < n; k++) { const a = k / n * 6.283, b = (k + 1) / n * 6.283; p.push(V(x + Math.cos(a) * r, y, z + Math.sin(a) * r), V(x + Math.cos(b) * r, y, z + Math.sin(b) * r)); } return p; };
  const cyl = (x, z, r, h) => { const p = circle(x, z, r).concat(circle(x, z, r, Y + h)); for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283; p.push(V(x + Math.cos(a) * r, Y, z + Math.sin(a) * r), V(x + Math.cos(a) * r, Y + h, z + Math.sin(a) * r)); } return p; };
  // runway 07/25 with centreline, thresholds and numbers-like bars
  { const p = rect(-150, -86, 150, -78); for (let x = -140; x < 140; x += 8) p.push(V(x, Y, -82), V(x + 4, Y, -82)); for (const s of [-1, 1]) for (let z = -85; z <= -79; z += 1) p.push(V(s * 147, Y, z), V(s * 141, Y, z)); drawing(p, 0xffffff, .95); }
  // taxiway and links
  drawing([V(-130, Y, -62), V(130, Y, -62), V(-130, Y, -66), V(130, Y, -66), V(-90, Y, -66), V(-90, Y, -78), V(90, Y, -66), V(90, Y, -78), V(-20, Y, -62), V(-20, Y, -20), V(20, Y, -62), V(20, Y, -20)], 0xffd166, .8);
  // apron outline and stand lead-in lines
  { const p = rect(-60, -20, 60, 20); for (let x = -45; x <= 45; x += 15) p.push(V(x, Y, -8), V(x, Y, 20)); drawing(p, 0xffd166, .7); }
  // terminal with piers
  drawing(box(0, 30, 92, 12, 4.5).concat(box(-30, 22, 6, 6, 3.5), box(30, 22, 6, 6, 3.5)), 0xd6e4ff, .95);
  // hangar (the one from the photo)
  drawing(box(0, -40, 48, 22, 15).concat(box(36, -36, 18, 12, 6)), 0xd6e4ff, .9);
  // control tower
  drawing(cyl(62, 8, 1.4, 16).concat(cyl(62, 8, 2.6, 0.01).map(v => v.clone().setY(v.y + 16)), cyl(62, 8, 2.6, 0.01).map(v => v.clone().setY(v.y + 19)), [V(59.4, Y + 16, 8), V(59.4, Y + 19, 8), V(64.6, Y + 16, 8), V(64.6, Y + 19, 8)]), 0xd6e4ff, .95);
  // helipad
  drawing(circle(-62, 14, 5).concat(circle(-62, 14, 4), [V(-63.2, Y, 12.2), V(-63.2, Y, 15.8), V(-60.8, Y, 12.2), V(-60.8, Y, 15.8), V(-63.2, Y, 14), V(-60.8, Y, 14)]), 0xffffff, .9);
  // workshop
  drawing(box(-48, -36, 16, 12, 7), 0xd6e4ff, .9);
  // fuel farm
  drawing(cyl(70, -30, 3, 4).concat(cyl(78, -30, 3, 4), cyl(74, -38, 3, 4)), 0xd6e4ff, .85);
  // wind turbine on the hill
  { const x = -92, z = -20, h = 24; const p = [V(x, Y, z), V(x, Y + h, z)]; for (let k = 0; k < 3; k++) { const a = k / 3 * 6.283 + 0.3; p.push(V(x, Y + h, z), V(x + Math.cos(a) * 10, Y + h + Math.sin(a) * 10, z + 0.5)); } drawing(p.concat(circle(x, z, 2)), 0xd6e4ff, .95); }
  // hyperloop tube on pylons
  { const p = []; for (let x = 52; x < 150; x += 12) { p.push(V(x, Y, 46), V(x, Y + 4, 46)); } p.push(V(52, Y + 4.6, 45.2), V(150, Y + 4.6, 45.2), V(52, Y + 4.6, 46.8), V(150, Y + 4.6, 46.8), V(52, Y + 4.6, 45.2), V(52, Y + 4.6, 46.8)); drawing(p, 0x9ec0ff, .9); }
  // road and car park
  drawing(rect(-50, 42, 50, 56).concat([V(-150, Y, 60), V(150, Y, 60), V(-150, Y, 64), V(150, Y, 64)]), 0x6f8fd6, .6);
  const grid = new T.GridHelper(400, 80, 0x3d63c4, 0x1c3478);
  grid.position.y = GROUND_Y + 0.005; grid.material.transparent = true; grid.material.opacity = 0; grid.material.depthWrite = false;
  scene.add(grid);

  /* ---------- labels ---------- */
  const TAGS = [
    { obj: fus, p: [0, -6.0, -0.85], ph: 'p', href: '#p-thesis', b: 'Airbus Defence and Space GmbH', sh: 'Airbus DS', s: "Master's thesis and internship · Human factors engineering", o: [-1, -1] },
    { obj: fus, p: [0, 0.8, -0.95], ph: 'p', href: '#p-sisal', b: 'Safran challenge, Paris', sh: 'Safran', s: 'Winner · Sisal-fibre cabin composite', o: [0.15, -1.25] },
    { obj: engines[2], p: [0, -0.5, 0.6], ph: 'p', href: '#p-dlr', b: 'German Aerospace Center (DLR)', sh: 'DLR', s: 'Student researcher · Sustainable aviation fuel, techno-economics', o: [-1.1, 0.75] },
    { obj: engines[1], p: [0, -0.5, 0.6], ph: 'p', href: '#experience', b: 'PT Pertamina Hulu Energi', sh: 'Pertamina', s: 'Engineering intern · Engine maintenance', o: [1.05, 0.8] },
    { obj: fin, p: [0.1, 3.2, -1.6], ph: 'p', href: '#experience', b: 'Mubea Aerostructures GmbH', sh: 'Mubea', s: 'Working student · A320 configuration management', o: [1, -1] },
    { obj: wings[0], p: [7.4, 0.5, 4.2], ph: 'p', href: '#p-dbf', b: 'UAV teams, TUM and Univ. of Indonesia', sh: 'UAV', s: 'Winglets (+15% range) · Aerodynamics', o: [1.15, -0.15] },
    { w: [0, Y + 4.5, 30], ph: 'a', href: '#p-airport', b: 'Airport intelligence platform', sh: 'Terminal', s: 'Passenger flow forecasting', o: [0.2, 0.9] },
    { w: [30, Y + 3.5, 20], ph: 'a', href: '#education', b: 'TUM with Airbus Operations', sh: 'Air Transport 2035+', s: 'Accessible air travel scenarios', o: [0.9, 0.6] },
    { w: [62, Y + 19, 8], ph: 'a', href: '#education', b: 'Technical University of Munich', sh: 'TUM', s: 'M.Sc. Aerospace Engineering', o: [0.6, -0.8] },
    { w: [-62, Y, 14], ph: 'a', href: '#p-cert', b: 'Independent project', sh: 'Helipad', s: 'Certification basis · 650 kg unmanned helicopter', o: [-0.7, 0.8] },
    { w: [-48, Y + 7, -36], ph: 'a', href: '#p-fork', b: 'TUfast Moto Electric', sh: 'TUfast', s: 'Front fork foot · CATIA V5 and ANSYS', o: [-0.6, -0.8] },
    { w: [-92, Y + 24, -20], ph: 'a', href: '#p-wind', b: 'Wind turbine start-up', sh: 'Start-up', s: 'Founder · €20,000 raised', o: [-0.3, -0.9] },
    { w: [100, Y + 4.6, 46], ph: 'a', href: '#p-hyperloop', b: 'UInfiniti hyperloop team', sh: 'Hyperloop', s: 'Co-team lead of 30', o: [0.3, 0.9] }
  ];
  const NS = 'http://www.w3.org/2000/svg';
  TAGS.forEach(t => {
    const a = document.createElement('a'); a.className = 'tg ' + t.ph; a.href = t.href;
    const b = document.createElement('b'); const lg = document.createElement('span'); lg.className = 'lg'; lg.textContent = t.b; const sh = document.createElement('span'); sh.className = 'sh'; sh.textContent = t.sh; b.append(lg, sh);
    const s = document.createElement('small'); s.textContent = t.s; a.append(b, s);
    const d = document.createElement('i'); d.className = 'dot ' + t.ph;
    tagsEl.append(d, a);
    const ln = document.createElementNS(NS, 'line'); ln.setAttribute('class', t.ph); wires.append(ln);
    t.el = a; t.dot = d; t.ln = ln; t.v = new T.Vector3(...(t.p || t.w));
  });

  /* ---------- camera path ---------- */
  const KP = [V(0, 0.62, -6.05), V(0, 0.75, -9.5), V(5, 1.6, -17), V(15, 4.2, -12), V(19, 7.5, 9), V(6, 72, 88)];
  const KL = [V(0, 0.35, -40), V(2, 0.4, -40), V(3, 0.2, -6), V(0, -0.2, -0.5), V(0, -0.4, 0.5), V(0, -2, -22)];
  const cpos = new T.CatmullRomCurve3(KP, false, 'centripetal'), clook = new T.CatmullRomCurve3(KL, false, 'centripetal');

  /* ---------- state ---------- */
  const S = { zoom: 1, photo: 1, cam: 0, blue: 0, explode: 0, shrink: 0, air: 0, boards: 0 };
  let W = 1, H = 1, portrait = false;
  const tv = new T.Vector3(), la = new T.Vector3();

  function apply() {
    const b = ease(S.blue);
    // camera
    cpos.getPoint(S.cam, cam.position); clook.getPoint(S.cam, la);
    if (portrait) { const back = la.clone().sub(cam.position).multiplyScalar(-0.35 * seg(S.cam, 0.35, 1)); cam.position.add(back); }
    cam.lookAt(la);
    // realistic -> blueprint
    parts.forEach(p => {
      p.mat.color.copy(p.base).lerp(BLUEL, b);
      p.mat.transparent = b > 0.001; p.mat.opacity = 1 - 0.86 * b; p.mat.depthWrite = b < 0.5;
      p.mat.map = b > 0.6 ? null : p.map;
      p.mat.envMapIntensity = 0.9 * (1 - b); p.mat.metalness = 0.12 * (1 - b);
      if (p.edge) p.edge.opacity = b;
    });
    structMats.forEach(m => { m.opacity = m.userData.max * seg(S.blue, 0.45, 1); });
    scene.background.copy(SKY).lerp(NAVY, b);
    scene.fog.color.copy(SKYL).lerp(NAVYL, b);
    scene.fog.near = 70 + 200 * b; scene.fog.far = 340 + 400 * b;
    skyU.fade.value = b;
    groundMat.opacity = 1 - b; ground.visible = b < 0.999;
    yellow.opacity = 1 - b; real.visible = b < 0.999;
    grid.material.opacity = 0.55 * b;
    sun.intensity = 2.4 * (1 - b) + 0.3; hemi.intensity = 1.0 + 0.4 * b;
    sun.castShadow = b < 0.98;
    R.toneMappingExposure = 0.9 + 0.35 * b;
    // explode
    const e = ease(S.explode);
    wings.forEach((w, i) => { w.position.x = (i ? -1 : 1) * (0.55 + 1.6 * e); });
    engines.forEach(g => { g.position.copy(g.userData.base); g.position.y -= 1.1 * e; g.position.x += g.userData.sd * 1.6 * e; });
    stabs.forEach((s, i) => { s.position.set((i ? -1 : 1) * (0.2 + 0.6 * e), 0.15 + 0.4 * e, 4.25 + 1.6 * e); });
    fin.position.set(-0.06, 0.62 + 1.6 * e, 6.65 + 0.8 * e);
    gear.position.y = -0.9 * e;
    // shrink and airport
    const s = 1 - 0.35 * ease(S.shrink);
    ac.scale.setScalar(s); ac.position.set(0, GROUND_Y * (1 - s), 0);
    hangar.visible = S.shrink < 0.5;
    const n = draws.length;
    draws.forEach((d, i) => { const st = i / n * 0.6, k = seg(S.air, st, st + 0.4); d.l.visible = k > 0; const c = Math.floor(d.n * k / 2) * 2; d.g.setDrawRange(0, c); });
    // photo
    photo.style.opacity = S.photo; photo.style.visibility = S.photo < 0.01 ? 'hidden' : 'visible';
    photo.firstElementChild.style.transform = `scale(${S.zoom})`;
    intro.style.setProperty('--b0', 1 - seg(S.zoom, 1, 1.5));
    intro.style.setProperty('--b1', Math.min(seg(S.cam, 0.05, 0.15), 1 - seg(S.blue, 0.05, 0.3)));
    intro.style.setProperty('--b2', Math.min(seg(S.blue, 0.45, 0.85), 1 - seg(S.shrink, 0, 0.4)));
    intro.style.setProperty('--bd', ease(S.boards));
    render();
  }

  function render() {
    R.render(scene, cam);
    // labels
    const showP = seg(S.blue, 0.55, 0.9), showA = seg(S.air, 0.75, 1), compact = portrait || S.shrink > 0.5;
    intro.classList.toggle('compact', compact);
    const k = portrait ? 0.5 : (compact ? 0.75 : 1);
    TAGS.forEach(t => {
      const op = t.ph === 'p' ? showP : showA;
      if (op <= 0) { t.el.style.opacity = 0; t.el.style.pointerEvents = 'none'; t.dot.style.opacity = 0; t.ln.style.opacity = 0; return; }
      if (t.obj) { t.obj.updateMatrixWorld(); tv.copy(t.v); t.obj.localToWorld(tv); } else tv.copy(t.v);
      tv.project(cam);
      const behind = tv.z > 1;
      const x = (tv.x * .5 + .5) * W, y = (-tv.y * .5 + .5) * H;
      const ew = t.el.offsetWidth, eh = t.el.offsetHeight;
      let lx = x + t.o[0] * 120 * k, ly = y + t.o[1] * 70 * k;
      lx = clamp(lx, ew / 2 + 10, W - ew / 2 - 10); ly = clamp(ly, eh / 2 + 70, H - eh / 2 - 12);
      const o = behind ? 0 : op;
      t.dot.style.transform = `translate(${x}px,${y}px)`; t.dot.style.opacity = o;
      t.el.style.transform = `translate(${lx - ew / 2}px,${ly - eh / 2}px)`; t.el.style.opacity = o; t.el.style.pointerEvents = o > 0.5 ? 'auto' : 'none';
      t.ln.setAttribute('x1', x); t.ln.setAttribute('y1', y); t.ln.setAttribute('x2', lx); t.ln.setAttribute('y2', ly); t.ln.style.opacity = o * 0.8;
    });
  }

  function size() {
    W = intro.clientWidth || innerWidth; H = innerHeight;
    portrait = W / H < 0.9;
    R.setSize(W, H, false);
    cam.aspect = W / H;
    cam.fov = portrait ? Math.min(72, 40 / Math.max(cam.aspect, 0.45) * 0.8) : 42;
    cam.updateProjectionMatrix();
    wires.setAttribute('viewBox', `0 0 ${W} ${H}`);
    // zoom into the windshield of the photo (image point 0.42, 0.44)
    const img = photo.firstElementChild, iw = 1200, ih = 1600, sc = Math.max(W / iw, H / ih);
    const ox = (W - iw * sc) / 2 + 0.42 * iw * sc, oy = (H - ih * sc) / 2 + 0.44 * ih * sc;
    img.style.transformOrigin = `${ox}px ${oy}px`;
    apply();
  }

  gsap.registerPlugin(ScrollTrigger);
  if (reduce) {
    Object.assign(S, { zoom: 1, photo: 0, cam: 1, blue: 1, explode: 0, shrink: 1, air: 1, boards: 1 });
    intro.classList.add('still');
    addEventListener('resize', size); size();
  } else {
    const tl = gsap.timeline({ defaults: { ease: 'none' }, onUpdate: apply, scrollTrigger: { trigger: intro, start: 'top top', end: () => '+=' + Math.round(innerHeight * 7.5), scrub: 0.6, pin: '.pin', anticipatePin: 1, invalidateOnRefresh: true } });
    tl.to(S, { zoom: 2.8, duration: 1.3, ease: 'power2.in' }, 0)
      .to(S, { photo: 0, duration: 0.55 }, 0.75)
      .to(S, { cam: 0.6, duration: 3.1, ease: 'power1.inOut' }, 0.8)
      .to(S, { blue: 1, duration: 1.1 }, 3.3)
      .to(S, { explode: 1, duration: 0.9, ease: 'power2.out' }, 4.5)
      .to(S, { explode: 0, duration: 0.8, ease: 'power2.in' }, 5.6)
      .to(S, { cam: 1, duration: 1.7, ease: 'power1.inOut' }, 6.3)
      .to(S, { shrink: 1, duration: 1.4 }, 6.4)
      .to(S, { air: 1, duration: 2.0 }, 6.8)
      .to(S, { boards: 1, duration: 0.6 }, 8.6)
      .to({}, { duration: 0.8 }, 9.2);
    addEventListener('resize', () => { size(); });
    size();
  }
  intro.classList.add('ready');
  document.fonts && document.fonts.ready.then(() => render());
})();
