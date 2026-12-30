/* Cinematic opening: cockpit photo -> out through the windshield -> realistic A380 on a Munich-style apron
   -> blueprint (hover a label to highlight cockpit / cabin / tail / wing) -> technical drawing of an airport
   with project drawings and an information board built into the world. GSAP ScrollTrigger drives it. */
(function () {
  const intro = document.getElementById('intro');
  if (!intro) return;
  const nav = document.getElementById('nav');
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
  const V = (x, y, z) => new T.Vector3(x, y, z);
  const rnd = (a, b) => a + Math.random() * (b - a);

  /* ---------- renderer and scene ---------- */
  const small = innerWidth < 760;
  const R = new T.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance' });
  R.setPixelRatio(Math.min(devicePixelRatio, small ? 1.5 : 1.75));
  R.outputEncoding = T.sRGBEncoding;
  R.toneMapping = T.ACESFilmicToneMapping;
  R.shadowMap.enabled = true;
  R.shadowMap.type = T.PCFSoftShadowMap;
  const MAXANI = R.capabilities.getMaxAnisotropy();

  const scene = new T.Scene();
  const cam = new T.PerspectiveCamera(42, 1, 0.08, 1200);
  const SKY = new T.Color('#c9d5e0'), NAVY = new T.Color('#0a1b46');
  const SKYL = lin('#c9d5e0'), NAVYL = lin('#0a1b46'), BLUEL = lin('#4c7cf0'), ORANGEL = lin('#ff6a13');
  const LINE = new T.Color('#d6e4ff'), ORANGE = new T.Color('#ff8a45');
  scene.background = SKY.clone();
  scene.fog = new T.Fog(SKYL.clone(), 60, 420);

  const skyU = { top: { value: new T.Color('#7aa0c8') }, bot: { value: new T.Color('#eef2f5') }, gnd: { value: new T.Color('#8a8e92') }, navy: { value: NAVY }, fade: { value: 0 } };
  const skyMat = new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, fog: false, uniforms: skyU,
    vertexShader: 'varying vec3 p;void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'uniform vec3 top,bot,gnd,navy;uniform float fade;varying vec3 p;void main(){vec3 c=p.y>0.?mix(bot,top,pow(p.y,.55)):mix(bot,gnd,min(1.,-p.y*5.));gl_FragColor=vec4(mix(c,navy,fade),1.);}'
  });
  scene.add(new T.Mesh(new T.SphereGeometry(900, 32, 16), skyMat));

  const hemi = new T.HemisphereLight(0xe3ebf4, 0x7a7d82, 1.0);
  scene.add(hemi);
  const sun = new T.DirectionalLight(0xfff2e0, 2.3);
  sun.position.set(30, 44, 22);
  sun.castShadow = true;
  sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 160 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
  scene.add(sun);

  // sky environment for reflections: a small cube map painted like the Munich sky (blue zenith, hazy horizon, pale ground)
  const envCube = (() => {
    const face = kind => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
      if (kind === 'top') { x.fillStyle = '#6f97c4'; x.fillRect(0, 0, 64, 64); }
      else if (kind === 'bot') { x.fillStyle = '#8d8f90'; x.fillRect(0, 0, 64, 64); }
      else { const g = x.createLinearGradient(0, 0, 0, 64); g.addColorStop(0, '#7aa0c8'); g.addColorStop(0.46, '#dfe7ee'); g.addColorStop(0.5, '#c8cdd0'); g.addColorStop(1, '#8d8f90'); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
        x.fillStyle = 'rgba(255,255,255,.55)'; for (let i = 0; i < 5; i++) { x.beginPath(); x.ellipse(rnd(0, 64), rnd(8, 24), rnd(6, 14), rnd(2, 4), 0, 0, 7); x.fill(); } }
      return c; };
    const t = new T.CubeTexture([face('s'), face('s'), face('top'), face('bot'), face('s'), face('s')]);
    t.encoding = T.sRGBEncoding; t.needsUpdate = true; return t;
  })();
  scene.environment = envCube;
  const GROUND_Y = -1.75;
  const parts = [];       // realistic meshes that turn into blueprint
  const structMats = [];  // blueprint-only line materials
  const realMats = [];    // realistic-only materials that fade away
  const edgeMat = () => new T.LineBasicMaterial({ color: LINE.clone(), transparent: true, opacity: 0, depthWrite: false });
  function part(geo, hex, o = {}) {
    const mat = new T.MeshStandardMaterial({ color: lin(hex), metalness: o.metal ?? 0.1, roughness: o.rough ?? 0.4, side: o.side ?? T.DoubleSide, map: o.map || null });
    const m = new T.Mesh(geo, mat);
    m.castShadow = o.cast !== false; m.receiveShadow = true;
    const e = new T.LineSegments(new T.EdgesGeometry(geo, o.thr ?? 24), edgeMat());
    m.add(e);
    m.userData.grp = o.grp || null; m.userData.part = true; mat.envMapIntensity = 0.4;
    parts.push({ mat, base: mat.color.clone(), edge: e.material, map: mat.map, grp: o.grp || null, metal: mat.metalness, env: 1 });
    return m;
  }
  function realMesh(geo, mat, cast = false) { const m = new T.Mesh(geo, mat); m.receiveShadow = true; m.castShadow = cast; if (!realMats.includes(mat)) { mat.transparent = true; realMats.push(mat); } return m; }
  function lines(pts, op = 0.55, parent) {
    const g = new T.BufferGeometry().setFromPoints(pts);
    const mat = new T.LineBasicMaterial({ color: 0x9ec0ff, transparent: true, opacity: 0, depthWrite: false });
    mat.userData.max = op; structMats.push(mat);
    const l = new T.LineSegments(g, mat);
    if (parent) parent.add(l);
    return l;
  }
  function canvasTex(w, h, draw, rep) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding; t.anisotropy = Math.min(8, MAXANI);
    if (rep) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rep[0], rep[1]); }
    return t;
  }
  const noise = (x, w, h, n, col, a) => { for (let i = 0; i < n; i++) { x.fillStyle = `rgba(${col},${Math.random() * a})`; x.fillRect(Math.random() * w, Math.random() * h, rnd(1, 3), rnd(1, 3)); } };

  /* ---------- realistic environment (fades out in blueprint) ---------- */
  const real = new T.Group(); scene.add(real);
  const flat = (w, d, mat, x, z, y = 0) => { const m = realMesh(new T.PlaneGeometry(w, d), mat); m.rotation.x = -Math.PI / 2; m.position.set(x, GROUND_Y + y, z); real.add(m); return m; };
  // grass everywhere, then concrete apron, asphalt taxiway and runway on top
  const grassMat = new T.MeshStandardMaterial({ map: canvasTex(256, 256, (x, w, h) => { x.fillStyle = '#6d8650'; x.fillRect(0, 0, w, h); noise(x, w, h, 4000, '40,70,30', .25); noise(x, w, h, 1500, '170,190,120', .18); }, [160, 160]), roughness: 1 });
  flat(1600, 1600, grassMat, 0, 0, -0.02);
  const apronTex = canvasTex(1024, 1024, (x, w, h) => {
    const n = 10, s = w / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const v = 158 + Math.random() * 14; x.fillStyle = `rgb(${v + 4},${v + 2},${v - 2})`; x.fillRect(i * s, j * s, s, s); }
    noise(x, w, h, 12000, '255,255,255', .06); noise(x, w, h, 12000, '30,30,30', .07);
    for (let i = 0; i < 26; i++) { x.fillStyle = `rgba(40,38,36,${rnd(.04, .12)})`; x.beginPath(); x.ellipse(rnd(0, w), rnd(0, h), rnd(10, 60), rnd(6, 30), rnd(0, 3), 0, 7); x.fill(); }
    x.strokeStyle = 'rgba(70,68,64,.5)'; x.lineWidth = 2; for (let i = 0; i <= n; i++) { x.beginPath(); x.moveTo(i * s, 0); x.lineTo(i * s, h); x.stroke(); x.beginPath(); x.moveTo(0, i * s); x.lineTo(w, i * s); x.stroke(); }
  }, [18, 14]);
  // procedural height field -> normal map and roughness map (darker = smoother: damp patches that reflect the sky)
  const NM = 256, hgt = new Float32Array(NM * NM);
  for (let o = 0; o < 4; o++) { const f = 4 << o, amp = 1 / (o + 1), g = []; for (let i = 0; i <= f; i++) { g.push([]); for (let j = 0; j <= f; j++) g[i].push(Math.random()); }
    for (let y = 0; y < NM; y++) for (let x = 0; x < NM; x++) { const fx = x / NM * f, fy = y / NM * f, i = fx | 0, j = fy | 0, u = fx - i, v = fy - j, uu = u * u * (3 - 2 * u), vv = v * v * (3 - 2 * v);
      hgt[y * NM + x] += amp * ((g[i][j] * (1 - uu) + g[i + 1][j] * uu) * (1 - vv) + (g[i][j + 1] * (1 - uu) + g[i + 1][j + 1] * uu) * vv); } }
  const apronNormal = canvasTex(NM, NM, (x) => { const d = x.createImageData(NM, NM); for (let y = 0; y < NM; y++) for (let X = 0; X < NM; X++) { const h = (a, b) => hgt[((b + NM) % NM) * NM + (a + NM) % NM]; const dx = (h(X + 1, y) - h(X - 1, y)) * 3, dy = (h(X, y + 1) - h(X, y - 1)) * 3; const l = Math.hypot(dx, dy, 1), k = (y * NM + X) * 4; d.data[k] = (-dx / l * .5 + .5) * 255; d.data[k + 1] = (-dy / l * .5 + .5) * 255; d.data[k + 2] = (1 / l * .5 + .5) * 255; d.data[k + 3] = 255; } x.putImageData(d, 0, 0); }, [18, 14]);
  apronNormal.encoding = T.LinearEncoding;
  const apronRough = canvasTex(512, 512, (x, w, h) => { x.fillStyle = 'rgb(225,225,225)'; x.fillRect(0, 0, w, h); for (let i = 0; i < 14; i++) { const g = x.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(0, 'rgba(70,70,70,.9)'); g.addColorStop(1, 'rgba(70,70,70,0)'); x.save(); x.translate(rnd(0, w), rnd(0, h)); x.scale(rnd(30, 90), rnd(14, 40)); x.fillStyle = g; x.beginPath(); x.arc(0, 0, 1, 0, 7); x.fill(); x.restore(); } noise(x, w, h, 6000, '255,255,255', .08); }, [3, 2.5]);
  apronRough.encoding = T.LinearEncoding;
  const apronMat = new T.MeshStandardMaterial({ map: apronTex, normalMap: apronNormal, normalScale: new T.Vector2(0.6, 0.6), roughnessMap: apronRough, roughness: 1, envMapIntensity: 0.55 });
  flat(180, 140, apronMat, 0, -4, 0.0);
  const asphalt = new T.MeshStandardMaterial({ map: canvasTex(256, 256, (x, w, h) => { x.fillStyle = '#3d4044'; x.fillRect(0, 0, w, h); noise(x, w, h, 6000, '200,200,200', .08); }, [60, 4]), roughness: .95 });
  flat(600, 12, asphalt, 0, -80, 0.01);   // taxiway
  flat(900, 22, asphalt, 0, -110, 0.01);  // runway
  const white = new T.MeshStandardMaterial({ color: lin('#e9eaea'), roughness: .8 });
  const yellow = new T.MeshStandardMaterial({ color: lin('#f0b51e'), roughness: .7 });
  const red = new T.MeshStandardMaterial({ color: lin('#c8202b'), roughness: .7 });
  for (let x = -440; x < 440; x += 14) flat(7, 0.5, white, x, -110, 0.03);
  flat(880, 0.4, white, 0, -120.5, 0.03); flat(880, 0.4, white, 0, -99.5, 0.03);
  flat(600, 0.25, yellow, 0, -80, 0.03);
  // apron markings: lead-in line, stop bars with aircraft types, stand number, red safety lines
  flat(0.25, 42, yellow, 0, 5, 0.03); flat(0.25, 2, yellow, 0, -9, 0.03);
  [[-7.3, 3.2], [-6.3, 2], [-5.4, 2]].forEach(([z, wd]) => flat(wd, 0.22, yellow, 1.6 + wd / 2, z, 0.035));
  const decal = (txt, x, z, w, d, col, rot = 0) => { const tex = canvasTex(512, 256, (c, W, H) => { c.fillStyle = col; c.font = '800 150px Archivo, Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(txt, W / 2, H / 2 + 8); }); const m = realMesh(new T.PlaneGeometry(w, d), new T.MeshStandardMaterial({ map: tex, transparent: true, roughness: .8, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.rotation.z = rot; m.position.set(x, GROUND_Y + 0.04, z); real.add(m); };
  decal('A380', 5.6, -7.3, 2.2, 1.1, '#f0b51e'); decal('B777', 4.3, -6.3, 1.6, 0.8, '#f0b51e'); decal('A350', 4.3, -5.4, 1.6, 0.8, '#f0b51e');
  decal('212', 0, 14, 5, 2.5, '#f0b51e', Math.PI);
  [-11.5, 11.5].forEach(x => flat(0.18, 30, red, x, 2, 0.03)); flat(23, 0.18, red, 0, -13, 0.03);
  // apron floodlight masts
  const mastMat = new T.MeshStandardMaterial({ color: lin('#b9bec4'), metalness: .6, roughness: .4 });
  [[-28, -18], [28, -18], [-28, 22], [28, 22]].forEach(([x, z]) => { const m = realMesh(new T.CylinderGeometry(0.15, 0.25, 22, 8), mastMat, true); m.position.set(x, GROUND_Y + 11, z); real.add(m); const h = realMesh(new T.BoxGeometry(2.4, 0.6, 0.6), mastMat, true); h.position.set(x, GROUND_Y + 22, z); real.add(h); });

  // hangar after the Munich maintenance hangar: white tiled header, glazed sliding doors, one bay open, roof masts with cables
  const hangar = new T.Group(); scene.add(hangar);
  const cladTex = canvasTex(512, 256, (x, w, h) => { x.fillStyle = '#e4e6e8'; x.fillRect(0, 0, w, h); x.strokeStyle = 'rgba(120,126,132,.35)'; x.lineWidth = 1.5; for (let i = 0; i <= w; i += 32) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, h); x.stroke(); } for (let j = 0; j <= h; j += 32) { x.beginPath(); x.moveTo(0, j); x.lineTo(w, j); x.stroke(); } });
  cladTex.wrapS = cladTex.wrapT = T.RepeatWrapping; cladTex.repeat.set(8, 2);
  const glazTex = canvasTex(512, 512, (x, w, h) => {
    x.fillStyle = '#b9c7c6'; x.fillRect(0, 0, w, h);
    const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, 'rgba(255,255,255,.25)'); g.addColorStop(.5, 'rgba(120,140,140,.1)'); g.addColorStop(1, 'rgba(255,255,255,.18)'); x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.strokeStyle = 'rgba(80,96,100,.35)'; x.lineWidth = 2; for (let i = 0; i < 8; i++) { x.beginPath(); x.moveTo(i * 64 + 10, 0); x.lineTo(i * 64 + 40, h); x.stroke(); }
    x.fillStyle = '#f4f5f6'; for (let i = 0; i <= 4; i++) x.fillRect(i * 128 - 5, 0, 10, h); for (let i = 0; i <= 4; i++) x.fillRect(0, i * 128 - 5, w, 10);
    x.fillStyle = '#eef0f1'; x.fillRect(0, 0, 18, h); x.fillRect(w - 18, 0, 18, h);
    x.fillStyle = '#d9dee0'; x.fillRect(0, h - 60, w, 60);
  });
  glazTex.wrapS = glazTex.wrapT = T.RepeatWrapping;
  const HZ = -32;
  { const HW = 66, HH = 21, HD = 36, DH = 15.5;
    const shell = part(new T.BoxGeometry(HW, HH, HD), '#ffffff', { map: cladTex, rough: .7, metal: .05, side: T.FrontSide });
    shell.position.set(0, GROUND_Y + HH / 2, HZ - HD / 2 - 0.3); hangar.add(shell);
    // glazed door leaves either side of the open bay
    const OPEN = 22, leafW = (HW - 4 - OPEN) / 2;
    [-1, 1].forEach(sd => {
      const t = glazTex.clone(); t.needsUpdate = true; t.repeat.set(leafW / 4.2, DH / 4.2);
      const d = part(new T.BoxGeometry(leafW, DH, 0.5), '#ffffff', { map: t, rough: .25, metal: .2 });
      d.position.set(sd * (OPEN / 2 + leafW / 2), GROUND_Y + DH / 2, HZ + 0.05); hangar.add(d);
    });
    const inside = part(new T.PlaneGeometry(OPEN, DH), '#2a3037', { rough: .9, cast: false, side: T.FrontSide });
    inside.position.set(0, GROUND_Y + DH / 2, HZ - 0.6); hangar.add(inside);
    const tr = []; const zz = HZ - 0.55;
    for (let x = -OPEN / 2; x < OPEN / 2; x += 2.75) tr.push(V(x, GROUND_Y + 12, zz), V(x + 1.375, GROUND_Y + 15, zz), V(x + 1.375, GROUND_Y + 15, zz), V(x + 2.75, GROUND_Y + 12, zz));
    tr.push(V(-OPEN / 2, GROUND_Y + 12, zz), V(OPEN / 2, GROUND_Y + 12, zz), V(-OPEN / 2, GROUND_Y + 15, zz), V(OPEN / 2, GROUND_Y + 15, zz));
    for (let x = -OPEN / 2 + 5.5; x < OPEN / 2; x += 5.5) tr.push(V(x, GROUND_Y, zz), V(x, GROUND_Y + 12, zz), V(x - 5.5, GROUND_Y + 1, zz), V(x, GROUND_Y + 11, zz));
    const trm = new T.LineBasicMaterial({ color: 0x8995a3, transparent: true }); realMats.push(trm);
    real.add(new T.LineSegments(new T.BufferGeometry().setFromPoints(tr), trm));
    // roof masts with stay cables, as on the real hangar
    const mm = new T.MeshStandardMaterial({ color: lin('#c9cdd1'), metalness: .5, roughness: .4 });
    const cab = [];
    [-18, 18].forEach(x => { const m = realMesh(new T.BoxGeometry(0.7, 9, 0.7), mm, true); m.position.set(x, GROUND_Y + HH + 4.5, HZ - HD / 2); real.add(m);
      const top = V(x, GROUND_Y + HH + 9, HZ - HD / 2); [[-12, 0], [12, 0], [0, 14], [0, -14]].forEach(([dx, dz]) => cab.push(top, V(x + dx, GROUND_Y + HH, HZ - HD / 2 + dz))); });
    const cm = new T.LineBasicMaterial({ color: 0x59616a, transparent: true }); realMats.push(cm);
    real.add(new T.LineSegments(new T.BufferGeometry().setFromPoints(cab), cm));
    const winTex = canvasTex(256, 128, (x, w, h) => { x.fillStyle = '#e8eaec'; x.fillRect(0, 0, w, h); x.fillStyle = '#6d8290'; for (let r = 0; r < 3; r++) x.fillRect(0, 14 + r * 40, w, 18); x.fillStyle = '#e8eaec'; for (let c = 0; c < w; c += 32) x.fillRect(c, 0, 3, h); });
    [-44, 44].forEach(x => { const a = part(new T.BoxGeometry(20, 9, 26), '#ffffff', { map: winTex, rough: .7, side: T.FrontSide }); a.position.set(x, GROUND_Y + 4.5, HZ - 13); hangar.add(a); });
  }
  // mountains far behind the runway (the Alps on a clear day)
  { const g = new T.PlaneGeometry(1600, 140, 160, 14), pos = g.attributes.position, col = [];
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), base = (y + 70) / 140;
      const ridge = 38 + 26 * Math.sin(x * 0.011) + 18 * Math.sin(x * 0.031 + 1.3) + 9 * Math.sin(x * 0.083 + 0.4) + 5 * Math.sin(x * 0.19);
      const hgt = 0.9 * base * ridge * (1 - 0.3 * Math.abs(x) / 800); pos.setY(i, hgt); pos.setZ(i, -base * 40);
      const snow = hgt > 50 ? 1 : 0; const c = snow ? [0.95, 0.96, 0.99] : [0.42 + 0.1 * base, 0.48 + 0.1 * base, 0.58 + 0.08 * base]; col.push(...c);
    }
    g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
    const m = realMesh(g, new T.MeshBasicMaterial({ vertexColors: true, fog: false }));
    m.position.set(0, GROUND_Y - 1, -560); real.add(m);
    const m2 = m.clone(); m2.rotation.y = Math.PI / 2; m2.position.set(-560, GROUND_Y - 1, 0); real.add(m2);
  }
  // distant, low-detail airport buildings and control tower (kept simple so the plane stays the focus)
  const farMat = new T.MeshStandardMaterial({ color: lin('#c7ccd2'), roughness: .9 });
  const glassMat = new T.MeshStandardMaterial({ color: lin('#7f93a6'), roughness: .3, metalness: .4 });
  [[120, -60, 90, 10, 24], [-130, -55, 60, 8, 20], [210, -70, 50, 14, 30], [-60, -150, 120, 6, 16]].forEach(([x, z, w, h, d]) => { const b = realMesh(new T.BoxGeometry(w, h, d), farMat, true); b.position.set(x, GROUND_Y + h / 2, z); real.add(b); const g = realMesh(new T.BoxGeometry(w * .96, h * .35, d + .1), glassMat); g.position.set(x, GROUND_Y + h * .6, z); real.add(g); });
  { const t = realMesh(new T.CylinderGeometry(1.6, 2.2, 34, 12), farMat, true); t.position.set(-95, GROUND_Y + 17, -70); real.add(t); const c = realMesh(new T.CylinderGeometry(4.2, 3.2, 4, 12), glassMat, true); c.position.set(-95, GROUND_Y + 36, -70); real.add(c); }

  // ambient occlusion under the aircraft and along the hangar base: soft dark gradients on the ground
  const blob = canvasTex(256, 256, (x, w, h) => { const g = x.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); g.addColorStop(0, 'rgba(0,0,0,.55)'); g.addColorStop(.55, 'rgba(0,0,0,.22)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, w, h); });
  { const m = realMesh(new T.PlaneGeometry(9, 17), new T.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.set(0, GROUND_Y + 0.02, -0.3); real.add(m);
    const m2 = realMesh(new T.PlaneGeometry(17, 4.5), m.material); m2.rotation.x = -Math.PI / 2; m2.position.set(0, GROUND_Y + 0.021, -2.6); real.add(m2);
    const band = canvasTex(8, 64, (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(0,0,0,.35)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, w, h); });
    const m3 = realMesh(new T.PlaneGeometry(70, 3), new T.MeshBasicMaterial({ map: band, transparent: true, depthWrite: false })); m3.rotation.x = -Math.PI / 2; m3.position.set(0, GROUND_Y + 0.022, -30.6); real.add(m3); }
  // dust motes drifting in the sunlight
  const dust = (() => { const n = small ? 220 : 420, pos = new Float32Array(n * 3); for (let i = 0; i < n; i++) { pos[i * 3] = rnd(-22, 30); pos[i * 3 + 1] = GROUND_Y + rnd(0.2, 9); pos[i * 3 + 2] = rnd(-30, 18); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3));
    const spr = canvasTex(32, 32, (x) => { const r = x.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, 'rgba(255,248,230,1)'); r.addColorStop(1, 'rgba(255,248,230,0)'); x.fillStyle = r; x.fillRect(0, 0, 32, 32); });
    const mat = new T.PointsMaterial({ map: spr, size: 0.09, transparent: true, opacity: .55, depthWrite: false, blending: T.AdditiveBlending }); realMats.push(mat); mat.userData.max = .55;
    const pts = new T.Points(g, mat); real.add(pts); return pts; })();
  // volumetric light: soft additive shafts slanting down from the sun across the apron
  { const sh = canvasTex(64, 256, (x, w, h) => { const g = x.createLinearGradient(0, 0, w, 0); g.addColorStop(0, 'rgba(255,240,215,0)'); g.addColorStop(.5, 'rgba(255,240,215,1)'); g.addColorStop(1, 'rgba(255,240,215,0)'); x.fillStyle = g; x.fillRect(0, 0, w, h); const v = x.createLinearGradient(0, 0, 0, h); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(.35, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,1)'); x.globalCompositeOperation = 'destination-out'; x.fillStyle = v; x.fillRect(0, 0, w, h); });
    const mat = new T.MeshBasicMaterial({ map: sh, transparent: true, opacity: .07, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, fog: false }); realMats.push(mat); mat.userData.max = .07;
    [[-14, -14, 5], [-4, -18, 7], [8, -16, 4], [18, -10, 6], [-20, 2, 5]].forEach(([x, z, w]) => { const m = new T.Mesh(new T.PlaneGeometry(w, 40), mat); m.position.set(x + 9, GROUND_Y + 16, z + 6); m.rotation.set(0.35, 0.6, 0.5); real.add(m); }); }
  // tree line around the airfield (low detail, far away)
  { const n = small ? 500 : 900, geo = new T.DodecahedronGeometry(4, 0), mat = new T.MeshStandardMaterial({ color: lin('#34502e'), roughness: 1, flatShading: true }); realMats.push(mat);
    const im = new T.InstancedMesh(geo, mat, n), d = new T.Object3D();
    for (let i = 0; i < n; i++) { const side = i % 3; let x, z; if (side === 0) { x = rnd(-420, 420); z = rnd(-330, -270); } else if (side === 1) { x = rnd(-330, -270); z = rnd(-300, 200); } else { x = rnd(150, 420); z = rnd(-330, -150); }
      const sc = rnd(0.8, 1.5); d.position.set(x, GROUND_Y + 3.6 * sc, z); d.scale.set(sc * rnd(0.8, 1.2), sc * rnd(1, 1.4), sc * rnd(0.8, 1.2)); d.rotation.y = rnd(0, 6); d.updateMatrix(); im.setMatrixAt(i, d.matrix); }
    real.add(im); }
  // Munich-style terminal centre with a white tensile membrane roof, far in the background
  { const mm = new T.MeshStandardMaterial({ color: lin('#f4f5f6'), roughness: .5, side: T.DoubleSide }); realMats.push(mm);
    for (let k = 0; k < 5; k++) { const g = new T.CylinderGeometry(9, 9, 16, 18, 1, true, -Math.PI / 2, Math.PI); const m = new T.Mesh(g, mm); m.rotation.z = Math.PI / 2; m.scale.set(0.45, 1, 1); m.position.set(150 + k * 17, GROUND_Y + 13, -95); real.add(m); }
    const base = realMesh(new T.BoxGeometry(92, 13, 22), glassMat0(), true); base.position.set(184, GROUND_Y + 6.5, -95); real.add(base); }
  function glassMat0() { const m = new T.MeshStandardMaterial({ color: lin('#8fa3b4'), roughness: .2, metalness: .5 }); return m; }

  /* ---------- A380 in Lufthansa-style colours (generic, no logo) ---------- */
  const ac = new T.Group(); scene.add(ac);
  const L = 14, RAD = 0.74, YS = 1.2;
  const ftex = canvasTex(1024, 1024, (x, W, H) => {
    x.fillStyle = '#f5f6f7'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#b8bec5'; x.fillRect(0, 0, W * 0.1, H); x.fillRect(W * 0.9, 0, W * 0.1, H);
    const row = (u, v0, v1, step, w, h) => { for (let v = v0; v < v1; v += step) x.fillRect(u * W - w / 2, (1 - v) * H - h / 2, w, h); };
    x.fillStyle = '#1b222b';
    [0.236, 0.764].forEach(u => row(u, 0.17, 0.735, 0.0085, 5, 4));
    [0.336, 0.664].forEach(u => row(u, 0.19, 0.72, 0.0085, 5, 4));
    x.strokeStyle = '#a9b0b7'; x.lineWidth = 2;
    [0.2, 0.33, 0.47, 0.6, 0.71].forEach(v => [0.236, 0.764].forEach(u => x.strokeRect(u * W - 9, (1 - v) * H - 10, 18, 16)));
    [0.24, 0.5, 0.68].forEach(v => [0.336, 0.664].forEach(u => x.strokeRect(u * W - 8, (1 - v) * H - 9, 16, 14)));
    x.fillStyle = '#121820';
    [[0.392, 0.462], [0.538, 0.608]].forEach(([a, b]) => { x.beginPath(); x.moveTo(a * W, (1 - 0.06) * H); x.lineTo(b * W, (1 - 0.06) * H); x.lineTo(b * W - 7, (1 - 0.079) * H); x.lineTo(a * W + 7, (1 - 0.079) * H); x.fill(); });
    x.fillRect(0.466 * W, (1 - 0.075) * H, 0.068 * W, 0.013 * H);
    // navy rear fuselage sweeping up from the belly to the fin, as on the current livery
    x.fillStyle = '#0b1f52'; x.beginPath(); x.moveTo(0, 0);
    for (let k = 0; k <= 64; k++) { const u = k / 64, d = Math.min(u, 1 - u) / 0.5, v = 0.77 + 0.12 * d; x.lineTo(u * W, (1 - v) * H); }
    x.lineTo(W, 0); x.closePath(); x.fill();
  });
  ftex.anisotropy = Math.min(16, MAXANI);
  const prof = [];
  for (let i = 0; i <= 72; i++) {
    const u = i / 72; let r;
    if (u < 0.13) r = RAD * Math.pow(Math.sin((u / 0.13) * Math.PI / 2), 0.6);
    else if (u < 0.7) r = RAD;
    else r = RAD * (1 - Math.pow((u - 0.7) / 0.3, 1.6)) * 0.9 + 0.08;
    prof.push(new T.Vector2(Math.max(r, 0.002), u * L - L / 2));
  }
  // three fuselage sections so the blueprint can highlight cockpit, cabin and tail separately
  const fsec = (i0, i1, grp) => {
    const g = new T.LatheGeometry(prof.slice(i0, i1 + 1), 56);
    const uv = g.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setY(k, (i0 + uv.getY(k) * (i1 - i0)) / 72);
    const m = part(g, '#ffffff', { map: ftex, side: T.FrontSide, rough: .28, thr: 35, grp });
    m.rotation.x = Math.PI / 2; m.scale.set(1, 1, YS); ac.add(m); return m;
  };
  const nose = fsec(0, 10, 'cockpit'), cabin = fsec(10, 52, 'cabin'), tail = fsec(52, 72, 'tail');
  { const f = part(new T.SphereGeometry(1, 28, 14), '#e9ecef', { rough: .35, thr: 60, grp: 'cabin' }); f.scale.set(1.0, 0.45, 3.6); f.position.set(0, -0.62, 0.2); ac.add(f); }
  // windows and doors drawn on the skin (blueprint only)
  { const p = [], radAt = z => { const u = (z + L / 2) / L; let r; if (u < 0.13) r = RAD * Math.pow(Math.sin((u / 0.13) * Math.PI / 2), 0.6); else if (u < 0.7) r = RAD; else r = RAD * (1 - Math.pow((u - 0.7) / 0.3, 1.6)) * 0.9 + 0.08; return r; };
    const on = (z, a, k = 1.004) => { const r = radAt(z) * k; return V(Math.sin(a) * r, Math.cos(a) * r * YS, z); };
    const sq = (z, a, dz, da) => { const c = [on(z - dz, a - da), on(z + dz, a - da), on(z + dz, a + da), on(z - dz, a + da)]; for (let q = 0; q < 4; q++) p.push(c[q], c[(q + 1) % 4]); };
    for (const sd of [1, -1]) {
      for (let z = -5.0; z < 3.5; z += 0.17) sq(z, sd * 1.68, 0.035, sd * 0.04);       // main deck windows
      for (let z = -4.2; z < 3.1; z += 0.17) sq(z, sd * 1.04, 0.032, sd * 0.035);      // upper deck windows
      [-5.35, -3.3, -0.45, 2.15, 3.75].forEach(z => sq(z, sd * 1.72, 0.1, sd * 0.15));  // main deck doors
      [-3.75, 0.15, 3.05].forEach(z => sq(z, sd * 1.06, 0.09, sd * 0.13));           // upper deck doors
    }
    for (let k = 0; k < 4; k++) p.push(on(-6.1, -0.45 + k * 0.22, 1.003), on(-6.1, -0.45 + (k + 1) * 0.22, 1.003)); // cockpit windscreen line
    lines(p, 0.75, ac); }

  function planform(pts, th, bev) {
    const sh = new T.Shape(); sh.moveTo(pts[0][0], pts[0][1]); pts.slice(1).forEach(q => sh.lineTo(q[0], q[1])); sh.closePath();
    const g = new T.ExtrudeGeometry(sh, { depth: th, bevelEnabled: !!bev, bevelThickness: bev, bevelSize: bev, bevelSegments: 2 });
    g.rotateX(-Math.PI / 2); return g;
  }
  function sideShape(pts, th, bev) {
    const sh = new T.Shape(); sh.moveTo(pts[0][0], pts[0][1]); pts.slice(1).forEach(q => sh.lineTo(q[0], q[1])); sh.closePath();
    const g = new T.ExtrudeGeometry(sh, { depth: th, bevelEnabled: !!bev, bevelThickness: bev, bevelSize: bev, bevelSegments: 2 });
    g.rotateY(Math.PI / 2); return g;
  }
  const mirror = g => { const c = g.clone(); c.scale(-1, 1, 1); return c; };
  const WING = [[0, 0], [7.5, -4.0], [7.5, -4.85], [2.7, -4.55], [0, -4.6]];
  const wingGeo = planform(WING, 0.12, 0.05);
  const wings = [];
  [1, -1].forEach(sd => {
    const w = part(sd > 0 ? wingGeo : mirror(wingGeo), '#eef0f2', { rough: .32, grp: 'wing' });
    w.position.set(sd * 0.55, -0.42, -1.7); w.rotation.z = sd * 0.075;
    ac.add(w); wings.push(w);
    // wingtip fence above and below the tip (planform y -> -z after rotateX)
    const up = part(sideShape([[0, 0], [0.85, 0], [0.5, 0.78], [0.22, 0.78]], 0.04), '#eef0f2', { grp: 'wing' }); up.position.set(sd * 7.5 - 0.02, 0.16, 4.85); w.add(up);
    const dn = part(sideShape([[0, 0], [0.6, 0], [0.38, -0.42], [0.16, -0.42]], 0.04), '#eef0f2', { grp: 'wing' }); dn.position.set(sd * 7.5 - 0.02, 0.0, 4.85); w.add(dn);
    [1.8, 3.6, 5.3].forEach(s => { const f = part(new T.ConeGeometry(0.09, 1.1, 8), '#dfe3e7', { grp: 'wing', thr: 50 }); f.rotation.x = Math.PI / 2; const te = s < 2.7 ? 4.6 : 4.55 + 0.3 * (s - 2.7) / 4.8; f.position.set(sd * s, -0.04, te - 0.1); w.add(f); });
    // slats along the leading edge, flaps and aileron along the trailing edge (blueprint only)
    const p = [], th = 0.13, at = (sx, f) => { const le = -4.0 * sx / 7.5, te = sx < 2.7 ? -4.6 + 0.05 * sx / 2.7 : -4.55 - 0.3 * (sx - 2.7) / 4.8; return V(sd * sx, th, -(le + (te - le) * f)); };
    const strip = (s0, s1, f) => { p.push(at(s0, f), at(s1, f)); };
    [[0.9, 2.4], [2.6, 4.1], [4.3, 5.7], [5.9, 7.3]].forEach(([a, b]) => { strip(a, b, 0.1); p.push(at(a, 0), at(a, 0.1), at(b, 0), at(b, 0.1)); });          // slats
    [[0.7, 2.6], [2.8, 4.5], [4.7, 6.0]].forEach(([a, b]) => { strip(a, b, 0.72); p.push(at(a, 0.72), at(a, 1), at(b, 0.72), at(b, 1)); });                // flaps
    strip(6.2, 7.3, 0.76); p.push(at(6.2, 0.76), at(6.2, 1), at(7.3, 0.76), at(7.3, 1));                                                                // aileron
    [[3.0, 4.0], [4.6, 5.6]].forEach(([a, b]) => { strip(a, b, 0.62); p.push(at(a, 0.62), at(a, 0.72), at(b, 0.62), at(b, 0.72)); });                    // spoilers
    lines(p, 0.75, w);
  });
  const nprof = [[0.36, 0], [0.47, 0.22], [0.5, 0.9], [0.45, 1.75], [0.31, 2.3]].map(q => new T.Vector2(q[0], q[1]));
  const nacGeo = new T.LatheGeometry(nprof, 32); nacGeo.rotateX(-Math.PI / 2); nacGeo.rotateY(Math.PI);
  const lipGeo = new T.TorusGeometry(0.4, 0.045, 8, 32);
  const engines = [];
  [[2.75, 1], [4.85, 1], [2.75, -1], [4.85, -1]].forEach(([x, sd]) => {
    const g = new T.Group();
    g.add(part(nacGeo, '#eceef0', { metal: .2, rough: .3, thr: 40, grp: 'wing' }));
    g.add(part(lipGeo, '#aab1b9', { metal: .7, rough: .25, thr: 60, grp: 'wing' }));
    const fan = new T.Mesh(new T.CircleGeometry(0.37, 28), new T.MeshStandardMaterial({ color: lin('#1d2229'), metalness: .6, roughness: .45 }));
    fan.position.z = 0.03; fan.rotation.y = Math.PI; g.add(fan);
    parts.push({ mat: fan.material, base: fan.material.color.clone(), edge: null, grp: 'wing', metal: .6 });
    const cone = part(new T.ConeGeometry(0.2, 0.5, 18), '#7d858e', { metal: .6, grp: 'wing' }); cone.rotation.x = Math.PI / 2; cone.position.z = 2.45; g.add(cone);
    const py = part(new T.BoxGeometry(0.12, 0.6, 1.9), '#e6e9ec', { grp: 'wing' }); py.position.set(0, 0.42, 0.95); g.add(py);
    const le = -1.7 + 4.0 * x / 7.5;
    g.position.set(sd * x, -0.42 + 0.075 * x - 0.95, le - 1.05);
    ac.add(g); engines.push(g);
    { const p = []; for (let k = 0; k < 22; k++) { const a = k / 22 * 6.283, b = a + 0.18; p.push(V(Math.cos(a) * 0.1, Math.sin(a) * 0.1, 0.015), V(Math.cos(b) * 0.355, Math.sin(b) * 0.355, 0.015)); }   // fan blades
      for (let k = 0; k < 16; k++) { const a = k / 16 * 6.283, b = (k + 1) / 16 * 6.283; p.push(V(Math.cos(a) * 0.1, Math.sin(a) * 0.1, 0.012), V(Math.cos(b) * 0.1, Math.sin(b) * 0.1, 0.012)); }   // spinner
      lines(p, 0.8, g); }
  });
  const stabGeo = planform([[0, 0], [3.3, -1.9], [3.3, -2.6], [0, -2.5]], 0.07, 0.03);
  [1, -1].forEach(sd => { const s = part(sd > 0 ? stabGeo : mirror(stabGeo), '#eef0f2', { grp: 'tail' }); s.position.set(sd * 0.2, 0.15, 4.25); s.rotation.z = sd * 0.06; ac.add(s); });
  const fin = part(sideShape([[0, 0], [3.2, 0], [1.45, 3.5], [0.35, 3.5]], 0.12, 0.03), '#0b1f52', { rough: .3, metal: .2, grp: 'tail' });
  fin.position.set(-0.06, 0.62, 6.65); ac.add(fin);
  lines([V(0.07, 0.4, -0.5), V(0.07, 3.2, -1.6), V(0.07, 0.4, -2.4), V(0.07, 3.2, -2.1), V(0.07, 1.2, -0.7), V(0.07, 1.2, -2.8), V(0.07, 2.2, -1.1), V(0.07, 2.2, -2.5)], 0.6, fin);
  const wheel = new T.CylinderGeometry(0.19, 0.19, 0.16, 16); wheel.rotateZ(Math.PI / 2);
  const addGear = (x, z, n) => {
    const leg = part(new T.CylinderGeometry(0.05, 0.05, 0.75, 8), '#b8bec5', { metal: .6 }); leg.position.set(x, -1.2, z); ac.add(leg);
    for (let i = 0; i < n; i++) for (const dx of [-0.1, 0.1]) { const w = part(wheel, '#2f343a', { rough: .8 }); w.position.set(x + dx, GROUND_Y + 0.19, z + (i - (n - 1) / 2) * 0.42); ac.add(w); }
  };
  addGear(0, -5.3, 1); addGear(0.5, 0.9, 3); addGear(-0.5, 0.9, 3); addGear(1.5, 0.3, 2); addGear(-1.5, 0.3, 2);

  const occMat = new T.MeshBasicMaterial({ colorWrite: false, depthWrite: true, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 4, side: T.DoubleSide });
  const occluders = [], pickables = [];
  { const list = []; ac.traverse(o => { if (o.isMesh) list.push(o); });
    list.forEach(o => { if (o.geometry.type === 'CircleGeometry' && !o.userData.part) o.userData.grp = 'wing'; else if (!o.userData.part) return;
      const c = new T.Mesh(o.geometry, occMat); c.visible = false; o.add(c); occluders.push(c); if (o.userData.grp) pickables.push(o); }); }

  /* ---------- technical drawing of the airport and the project drawings ---------- */
  const airport = new T.Group(); scene.add(airport);
  const draws = [];
  function drawing(pts, color = 0xd6e4ff, op = 0.9) {
    const g = new T.BufferGeometry().setFromPoints(pts);
    const l = new T.LineSegments(g, new T.LineBasicMaterial({ color, transparent: true, opacity: op, depthWrite: false }));
    l.visible = false; airport.add(l); draws.push({ g, n: pts.length, l });
    return l;
  }
  const Y = GROUND_Y + 0.02;
  const rect = (x0, z0, x1, z1, y = Y) => [V(x0, y, z0), V(x1, y, z0), V(x1, y, z0), V(x1, y, z1), V(x1, y, z1), V(x0, y, z1), V(x0, y, z1), V(x0, y, z0)];
  const box = (x, z, w, d, h, y0 = Y) => { const a = rect(x - w / 2, z - d / 2, x + w / 2, z + d / 2, y0), b = rect(x - w / 2, z - d / 2, x + w / 2, z + d / 2, y0 + h); const v = []; [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([i, j]) => v.push(V(x + i * w / 2, y0, z + j * d / 2), V(x + i * w / 2, y0 + h, z + j * d / 2))); return a.concat(b, v); };
  const ring = (c, r, axis, n = 32) => { const p = []; for (let k = 0; k < n; k++) { const a = k / n * 6.283, b = (k + 1) / n * 6.283; const f = t => axis === 'y' ? V(c.x + Math.cos(t) * r[0], c.y, c.z + Math.sin(t) * r[1]) : axis === 'x' ? V(c.x, c.y + Math.sin(t) * r[1], c.z + Math.cos(t) * r[0]) : V(c.x + Math.cos(t) * r[0], c.y + Math.sin(t) * r[1], c.z); p.push(f(a), f(b)); } return p; };
  const circle = (x, z, r, y = Y, n = 40) => ring(V(x, y, z), [r, r], 'y', n);
  const ellipsoid = (c, rx, ry, rz) => ring(c, [rx, rz], 'y').concat(ring(c, [rz, ry], 'x'), ring(c, [rx, ry], 'z'));

  // runway, taxiway and apron
  { const p = rect(-220, -121, 220, -99); for (let x = -210; x < 210; x += 14) p.push(V(x, Y, -110), V(x + 7, Y, -110)); for (const s of [-1, 1]) for (let z = -119; z <= -101; z += 1.6) p.push(V(s * 216, Y, z), V(s * 206, Y, z)); drawing(p, 0xffffff, .95); }
  drawing([V(-200, Y, -86), V(200, Y, -86), V(-200, Y, -74), V(200, Y, -74), V(-60, Y, -74), V(-60, Y, -40), V(60, Y, -74), V(60, Y, -40), V(-140, Y, -86), V(-140, Y, -99), V(140, Y, -86), V(140, Y, -99)], 0xffd166, .8);
  { const p = rect(-90, -74, 90, 66); for (const x of [-12, 12]) p.push(V(x, Y, -13), V(x, Y, 17)); p.push(V(0, Y, -10), V(0, Y, 26)); drawing(p, 0xffd166, .55); }
  drawing([V(-22, Y + 19, HZ - 6), V(-22, Y + 14.2, HZ - 1.5), V(22, Y + 19, HZ - 6), V(22, Y + 14.2, HZ - 1.5)], 0xffd23f, .8);
  // the hangar (the information board stands on its roof)
  drawing(box(0, -49, 64, 34, 19).concat(box(-43, -45, 20, 26, 9), box(43, -45, 20, 26, 9), [V(-24, Y, -31.9), V(-24, Y + 15, -31.9), V(24, Y, -31.9), V(24, Y + 15, -31.9), V(-24, Y + 15, -31.9), V(24, Y + 15, -31.9)]), 0xd6e4ff, .75);

  function helicopter(o, s, rot = 0) {
    const p = [], add = a => a.forEach(v => p.push(v));
    add(ellipsoid(V(0, 1.1, 0), 0.9, 0.85, 1.7));
    add([V(0, 1.4, 1.4), V(0, 1.35, 5.2), V(0, 0.95, 1.5), V(0, 1.15, 5.2), V(0.25, 1.2, 1.5), V(0.05, 1.3, 5.2), V(-0.25, 1.2, 1.5), V(-0.05, 1.3, 5.2)]);
    add([V(0, 1.25, 5.2), V(0, 2.4, 5.6), V(0, 2.4, 5.6), V(0, 2.3, 6.0), V(0, 2.3, 6.0), V(0, 1.2, 5.6)]);
    add(ring(V(0.15, 2.1, 5.65), [0.75, 0.75], 'x', 24));
    add([V(0, 1.95, 0), V(0, 2.4, 0)]);
    add(ring(V(0, 2.4, 0), [4.6, 4.6], 'y', 48));
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + 0.4; add([V(0, 2.4, 0), V(Math.cos(a) * 4.6, 2.4, Math.sin(a) * 4.6)]); }
    add([V(-0.75, 0, -1.4), V(-0.75, 0, 1.5), V(0.75, 0, -1.4), V(0.75, 0, 1.5), V(-0.75, 0, -1.4), V(-0.75, 0.15, -1.7), V(0.75, 0, -1.4), V(0.75, 0.15, -1.7), V(-0.75, 0, -0.7), V(-0.5, 0.45, -0.7), V(0.75, 0, -0.7), V(0.5, 0.45, -0.7), V(-0.75, 0, 0.8), V(-0.5, 0.45, 0.8), V(0.75, 0, 0.8), V(0.5, 0.45, 0.8)]);
    add(box(0, -0.2, 0.9, 1.0, 0.45, 1.55));
    const m = new T.Matrix4().makeRotationY(rot);
    return p.map(v => v.clone().applyMatrix4(m).multiplyScalar(s).add(o));
  }
  // helicopter on a helipad, right of the plane (PT Pertamina Hulu Energi)
  const HELI = V(26, Y, 2);
  drawing(circle(HELI.x, HELI.z, 7.5).concat(circle(HELI.x, HELI.z, 6.6), [V(HELI.x - 1.5, Y, HELI.z - 2.2), V(HELI.x - 1.5, Y, HELI.z + 2.2), V(HELI.x + 1.5, Y, HELI.z - 2.2), V(HELI.x + 1.5, Y, HELI.z + 2.2), V(HELI.x - 1.5, Y, HELI.z), V(HELI.x + 1.5, Y, HELI.z)]), 0xffffff, .8);
  drawing(helicopter(HELI, 1.25, -0.6), 0xd6e4ff, .95);
  // terminal pier after Munich T2 satellite: long flat roof with solar panels, glass facade, jet bridges with gate boxes, plus the tower
  { const x0 = 50, x1 = 62, z0 = -52, z1 = -2, h = 8, p = box((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, h);
    for (let z = z0; z <= z1; z += 2.5) p.push(V(x0, Y, z), V(x0, Y + h, z));
    for (let z = z0 + 2; z < z1 - 2; z += 4) p.push(...rect(x0 + 1.5, z, x1 - 1.5, z + 3, Y + h + 0.05));
    p.push(V(x0, Y + 3, z0), V(x0, Y + 3, z1), V(x0, Y + 5.5, z0), V(x0, Y + 5.5, z1));
    [-46, -34, -22, -10].forEach(z => {
      p.push(...box(x0 - 3, z, 4, 4, 5));                        // gate box
      p.push(V(x0 - 5, Y + 3.6, z - 0.8), V(x0 - 16, Y + 3.6, z - 0.8), V(x0 - 5, Y + 3.6, z + 0.8), V(x0 - 16, Y + 3.6, z + 0.8), V(x0 - 5, Y + 5, z - 0.8), V(x0 - 16, Y + 5, z - 0.8), V(x0 - 5, Y + 5, z + 0.8), V(x0 - 16, Y + 5, z + 0.8));
      p.push(V(x0 - 16, Y + 3.6, z), V(x0 - 16, Y, z), V(x0 - 16.5, Y, z - 0.8), V(x0 - 15.5, Y, z + 0.8));
    });
    const tx = 74, tz = -40; p.push(...ring(V(tx, Y, tz), [1.4, 1.4], 'y', 20), V(tx - 1.4, Y, tz), V(tx - 1.1, Y + 24, tz), V(tx + 1.4, Y, tz), V(tx + 1.1, Y + 24, tz), V(tx, Y, tz - 1.4), V(tx, Y + 24, tz - 1.1), V(tx, Y, tz + 1.4), V(tx, Y + 24, tz + 1.1));
    p.push(...ring(V(tx, Y + 24, tz), [3, 3], 'y', 24), ...ring(V(tx, Y + 27.5, tz), [3.6, 3.6], 'y', 24), ...ring(V(tx, Y + 28.5, tz), [2.4, 2.4], 'y', 24));
    for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283; p.push(V(tx + Math.cos(a) * 3, Y + 24, tz + Math.sin(a) * 3), V(tx + Math.cos(a) * 3.6, Y + 27.5, tz + Math.sin(a) * 3.6)); }
    drawing(p, 0xd6e4ff, .95); }
  // office building (Air Transport Scenario 2035+)
  { const p = box(46, 16, 14, 10, 12); for (let fl = 1; fl < 4; fl++) p.push(...rect(39, 11, 53, 21, Y + fl * 3)); for (let x = 40; x <= 52; x += 2) p.push(V(x, Y, 21), V(x, Y + 12, 21)); drawing(p, 0xd6e4ff, .95); }
  // hydrogen tanks (DLR)
  { const p = [], c = V(18, Y + 2.2, 30);
    for (let x = -5; x <= 5; x += 2.5) p.push(...ring(V(c.x + x, c.y, c.z), [2, 2], 'x', 28));
    p.push(V(c.x - 5, c.y + 2, c.z), V(c.x + 5, c.y + 2, c.z), V(c.x - 5, c.y - 2, c.z), V(c.x + 5, c.y - 2, c.z), V(c.x - 5, c.y, c.z + 2), V(c.x + 5, c.y, c.z + 2), V(c.x - 5, c.y, c.z - 2), V(c.x + 5, c.y, c.z - 2));
    p.push(...ellipsoid(V(c.x - 5, c.y, c.z), 1.4, 2, 2), ...ellipsoid(V(c.x + 5, c.y, c.z), 1.4, 2, 2));
    [-3, 3].forEach(x => p.push(V(c.x + x, Y, c.z - 1.6), V(c.x + x, c.y - 1.5, c.z - 1.6), V(c.x + x, Y, c.z + 1.6), V(c.x + x, c.y - 1.5, c.z + 1.6)));
    p.push(...ellipsoid(V(29, Y + 3.5, 32), 3.4, 3.4, 3.4), V(26, Y, 32), V(27, Y + 1.2, 32), V(32, Y, 32), V(31, Y + 1.2, 32));
    drawing(p, 0x9ef0c4, .95); }
  // small unmanned helicopter (certification project)
  drawing(helicopter(V(34, Y, -24), 0.7, 0.8), 0x9ec0ff, .9);
  function garage(x, z, w, d, h) { const p = [], hw = w / 2, hd = d / 2; [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([i, j]) => p.push(V(x + i * hw, Y, z + j * hd), V(x + i * hw, Y + h + (j < 0 ? 1.2 : 0), z + j * hd))); p.push(V(x - hw, Y + h + 1.2, z - hd), V(x + hw, Y + h + 1.2, z - hd), V(x - hw, Y + h, z + hd), V(x + hw, Y + h, z + hd), V(x - hw, Y + h + 1.2, z - hd), V(x - hw, Y + h, z + hd), V(x + hw, Y + h + 1.2, z - hd), V(x + hw, Y + h, z + hd), V(x - hw, Y, z - hd), V(x + hw, Y, z - hd)); for (let k = 1; k < 4; k++) p.push(V(x - hw, Y, z - hd + d * k / 4), V(x - hw, Y + h, z - hd + d * k / 4)); return p; }
  // garage with the electric motorcycle (left)
  { const gx = -30, gz = 16, p = garage(gx, gz, 14, 10, 6), o = V(gx, Y, gz + 0.5), mb = [], wr = 1.0;
    mb.push(...ring(V(-2.2, wr, 0), [wr, wr], 'z', 28), ...ring(V(2.2, wr, 0), [wr, wr], 'z', 28), ...ring(V(-2.2, wr, 0), [0.35, 0.35], 'z', 12), ...ring(V(2.2, wr, 0), [0.35, 0.35], 'z', 12));
    mb.push(V(2.2, wr, 0), V(1.5, 2.9, 0), V(1.5, 2.9, 0), V(1.9, 3.3, 0), V(1.5, 2.9, 0), V(-0.4, 2.4, 0), V(-0.4, 2.4, 0), V(-2.2, wr, 0), V(-0.4, 2.4, 0), V(-1.6, 2.7, 0), V(-1.6, 2.7, 0), V(-2.8, 2.6, 0), V(0.9, 2.7, 0), V(-0.2, 1.4, 0), V(-0.2, 1.4, 0), V(-2.2, wr, 0), V(-0.2, 1.4, 0), V(1.1, 1.6, 0), V(1.1, 1.6, 0), V(1.5, 2.9, 0));
    mb.push(...box(0.2, 0, 1.6, 0.9, 0.9, 1.3));
    p.push(...mb.map(v => v.clone().multiplyScalar(0.95).add(o)));
    drawing(p, 0xd6e4ff, .95); }
  // garage with the hyperloop pod and its tube
  { const gx = -34, gz = -12, p = garage(gx, gz, 16, 10, 6);
    p.push(...ellipsoid(V(gx, Y + 1.6, gz + 1), 4.6, 1.3, 1.3), ...ring(V(gx - 2, Y + 1.6, gz + 1), [1.3, 1.3], 'x', 24), ...ring(V(gx + 2, Y + 1.6, gz + 1), [1.3, 1.3], 'x', 24));
    for (let x = gx - 8; x > -170; x -= 12) p.push(V(x, Y, gz + 1), V(x, Y + 3.2, gz + 1));
    p.push(V(gx - 8, Y + 3.2, gz - 0.2), V(-170, Y + 3.2, gz - 0.2), V(gx - 8, Y + 5.6, gz - 0.2), V(-170, Y + 5.6, gz - 0.2), V(gx - 8, Y + 3.2, gz + 2.2), V(-170, Y + 3.2, gz + 2.2), V(gx - 8, Y + 5.6, gz + 2.2), V(-170, Y + 5.6, gz + 2.2));
    drawing(p, 0x9ec0ff, .95); }
  // TUM building with the letters on its roof
  { const bx = -38, bz = 40, p = box(bx, bz, 26, 10, 7); for (let x = bx - 12; x <= bx + 12; x += 2) p.push(V(x, Y, bz + 5), V(x, Y + 7, bz + 5));
    const yy = Y + 7.05, s = 2.2, L0 = V(bx - 7, yy, bz - 2.5);
    [[0, 0, 3, 0], [1.5, 0, 1.5, 3], [4, 0, 4, 3], [4, 3, 6, 3], [6, 3, 6, 0], [7.5, 3, 7.5, 0], [7.5, 0, 8.75, 1.5], [8.75, 1.5, 10, 0], [10, 0, 10, 3]]
      .forEach(([a, b, c, d]) => p.push(V(L0.x + a * s * 0.62, yy, L0.z + b * s * 0.8), V(L0.x + c * s * 0.62, yy, L0.z + d * s * 0.8)));
    drawing(p, 0xffffff, .95); }
  // start-up office with the dual-mode generator on its roof: vertical-axis turbine, two curved vanes, solar sheet arc, base
  const SU = V(-60, Y, -24);
  { const p = box(SU.x, SU.z, 14, 10, 6); for (let x = SU.x - 6; x <= SU.x + 6; x += 2) p.push(V(x, Y + 1, SU.z + 5), V(x, Y + 5, SU.z + 5));
    const b = Y + 6, c = V(SU.x, b + 7, SU.z);
    p.push(...box(SU.x, SU.z, 6, 3, 0.8, b), ...box(SU.x, SU.z, 3.5, 2, 0.6, b + 0.8));   // stepped base
    p.push(V(c.x, b + 1.4, c.z), V(c.x, b + 12.5, c.z));                                  // shaft
    for (const sd of [-1, 1]) { for (let k = 0; k < 10; k++) { const a0 = k / 10 * Math.PI, a1 = (k + 1) / 10 * Math.PI; for (const yy of [b + 2, b + 7, b + 12]) { const sc = yy === b + 7 ? 1 : 0.8; p.push(V(c.x + sd * Math.sin(a0) * 1.6 * sc, yy, c.z + sd * (1 - Math.cos(a0)) * 1.2 * sc), V(c.x + sd * Math.sin(a1) * 1.6 * sc, yy, c.z + sd * (1 - Math.cos(a1)) * 1.2 * sc)); } }
      p.push(V(c.x + sd * 1.6, b + 2, c.z + sd * 1.2), V(c.x + sd * 1.6, b + 12, c.z + sd * 1.2)); }
    const R0 = 5.2; for (let k = 0; k < 12; k++) { const a0 = Math.PI * (0.05 + 0.9 * k / 12), a1 = Math.PI * (0.05 + 0.9 * (k + 1) / 12);  // polygon frame arc
      const P = a => V(c.x - Math.cos(a) * R0, b + 1.6 + Math.sin(a) * R0 * 1.9, c.z); p.push(P(a0), P(a1));
      if (k > 1 && k < 10) { const Q = a => V(c.x - Math.cos(a) * (R0 - 0.7), b + 1.6 + Math.sin(a) * (R0 - 0.7) * 1.9, c.z); p.push(Q(a0), Q(a1), P(a0), Q(a0)); } }  // solar sheet band
    p.push(V(c.x - R0 * Math.cos(Math.PI * 0.05), b + 1.6, c.z), V(c.x - 3, b + 0.8, c.z), V(c.x + R0 * Math.cos(Math.PI * 0.05), b + 1.6, c.z), V(c.x + 3, b + 0.8, c.z));
    drawing(p, 0x9ef0c4, .95); }
  // University of Indonesia building with the letters on its roof
  { const bx = -56, bz = 24, p = box(bx, bz, 18, 10, 8); for (let x = bx - 8; x <= bx + 8; x += 2) p.push(V(x, Y, bz + 5), V(x, Y + 8, bz + 5));
    p.push(V(bx, Y + 8, bz - 2), V(bx, Y + 14, bz - 2), ...box(bx, bz - 2, 2.4, 2.4, 4, Y + 8));
    const yy = Y + 8.05, L0 = V(bx - 6, yy, bz - 1); [[0, 3, 0, 0], [0, 0, 2.4, 0], [2.4, 0, 2.4, 3], [4, 0, 4, 3]].forEach(([a, b2, c2, d]) => p.push(V(L0.x + a * 1.3, yy, L0.z + b2 * 1.3), V(L0.x + c2 * 1.3, yy, L0.z + d * 1.3)));
    drawing(p, 0xffffff, .95); }
  // mountain ridge outline behind the runway
  { const p = [], z = -200, f = x => Y + 18 + 14 * Math.sin(x * 0.02) + 9 * Math.sin(x * 0.055 + 1.3) + 5 * Math.sin(x * 0.13 + 0.4);
    for (let x = -260; x < 260; x += 6) { p.push(V(x, f(x), z), V(x + 6, f(x + 6), z)); if ((x / 6) % 4 === 0) p.push(V(x, f(x), z), V(x + 8, Y + 4, z + 10)); }
    for (let x = -260; x < 260; x += 6) { const g = x2 => Y + 8 + 8 * Math.sin(x2 * 0.03 + 2) ; p.push(V(x, g(x), z + 25), V(x + 6, g(x + 6), z + 25)); }
    drawing(p, 0xb8d0ff, .7); }

  const grid = new T.GridHelper(500, 100, 0x3d63c4, 0x1c3478);
  grid.position.y = GROUND_Y + 0.005; grid.material.transparent = true; grid.material.opacity = 0; grid.material.depthWrite = false;
  scene.add(grid);

  /* ---------- information board on the hangar front ---------- */
  const boardTex = canvasTex(1600, 560, () => {});
  function drawBoard() {
    const c = boardTex.image, x = c.getContext('2d'), W = c.width, H = c.height;
    x.textAlign = 'left';
    x.fillStyle = '#05070c'; x.fillRect(0, 0, W, H);
    x.strokeStyle = '#2b3244'; x.lineWidth = 6; x.strokeRect(3, 3, W - 6, H - 6);
    x.fillStyle = '#ffd23f'; x.font = '800 74px Archivo, Arial, sans-serif'; x.textBaseline = 'middle'; x.fillText('Information', 50, 70);
    x.fillStyle = '#9aa4ba'; x.font = '600 44px Inter, Arial, sans-serif'; x.textAlign = 'right'; x.fillText('STR · Stuttgart Airport', W - 50, 74); x.textAlign = 'left';
    x.fillStyle = '#2b3244'; x.fillRect(40, 128, W - 80, 4);
    [['Based in', 'Stuttgart, Germany', 'Ready to Depart', '#3ee08f'], ['Relocation', 'Germany, UK, and Europe', 'Boarding', '#ffc533'], ['Right to Work', 'Germany, UK, and Indonesia', 'Checked In', '#3ee08f']].forEach((r, i) => {
      const y = 205 + i * 125;
      x.fillStyle = '#ffd23f'; x.font = '700 50px Inter, Arial, sans-serif'; x.fillText(r[0], 50, y);
      x.fillStyle = '#e6ebf5'; x.font = '500 50px Inter, Arial, sans-serif'; x.fillText(r[1], 420, y);
      x.font = '700 44px Inter, Arial, sans-serif'; const tw = x.measureText(r[2]).width;
      x.fillStyle = r[3] + '33'; x.fillRect(W - 80 - tw - 30, y - 38, tw + 60, 76);
      x.fillStyle = r[3]; x.fillText(r[2], W - 80 - tw, y + 2);
      if (i < 2) { x.fillStyle = '#161b27'; x.fillRect(40, y + 62, W - 80, 3); }
    });
    boardTex.needsUpdate = true;
  }
  drawBoard();
  const boardMat = new T.MeshBasicMaterial({ map: boardTex, transparent: true, opacity: 0, fog: false, toneMapped: false, side: T.DoubleSide, depthTest: false });
  const board = new T.Mesh(new T.PlaneGeometry(60, 21), boardMat);
  board.position.set(0, GROUND_Y + 24, HZ - 2);
  board.rotation.x = -0.42;
  board.renderOrder = 5;
  scene.add(board);

  /* ---------- labels ---------- */
  const TAGS = [
    { obj: nose, p: [0, -6.1, -0.85], ph: 'p', grp: 'cockpit', href: '#p-thesis', b: 'Airbus Defence and Space GmbH', sh: 'Airbus DS', s: "Internship and Master's Thesis · Human Factors Engineering", o: [-1, -1] },
    { obj: cabin, p: [0, 0.6, -0.95], ph: 'p', grp: 'cabin', href: '#p-sisal', b: 'Safran Challenge, Paris', sh: 'Safran', s: 'Winner · Make Your Flight Sustainable Challenge', o: [0.1, -1.3] },
    { obj: fin, p: [0.1, 3.2, -1.6], ph: 'p', grp: 'tail', href: '#experience', b: 'Mubea Aerostructures GmbH', sh: 'Mubea', s: 'Working Student · Configuration Management', o: [1, -1] },
    { obj: wings[0], p: [7.3, 0.2, 4.4], ph: 'p', grp: 'wing', href: '#p-dbf', b: 'UAV Teams (TUM and UI)', sh: 'UAV Teams', s: 'Aerodynamics and Winglets', o: [1.1, 0.4] },
    { w: [HELI.x, Y + 2, HELI.z], ph: 'a', href: '#experience', b: 'PT Pertamina Hulu Energi', sh: 'Pertamina', s: 'Engineering Intern · Engine Maintenance', o: [0.7, -0.9] },
    { w: [18, Y + 4.2, 30], ph: 'a', href: '#p-dlr', b: 'German Aerospace Center (DLR)', sh: 'DLR', s: 'Student Researcher · Sustainable Aviation Fuel', o: [0.3, 0.9] },
    { w: [56, Y + 8, -30], ph: 'a', href: '#p-airport', b: 'Airport Intelligence Platform', sh: 'Airport Challenge', s: 'Airport Innovation Challenge, Doha', o: [0.4, -0.9] },
    { w: [46, Y + 12, 16], ph: 'a', href: '#education', b: 'Air Transport Scenario 2035+', sh: 'Air Transport 2035+', s: 'With Airbus Operations · Accessibility Scenarios', o: [0.5, 0.8] },
    { w: [34, Y + 1.7, -24], ph: 'a', href: '#p-cert', b: 'Unmanned Helicopter Certification', sh: 'UAS Certification', s: 'Independent Project', o: [0.5, -0.9] },
    { w: [-30, Y + 3, 16.5], ph: 'a', href: '#p-fork', b: 'TUfast Moto Electric', sh: 'TUfast Moto Electric', s: 'Front Fork Foot Design', o: [-0.5, 0.9] },
    { w: [-34, Y + 2.9, -11], ph: 'a', href: '#p-hyperloop', b: 'UI Hyperloop Team', sh: 'UI Hyperloop Team', s: 'Co-Team Lead', o: [-0.6, -0.9] },
    { w: [-38, Y + 7, 40], ph: 'a', href: '#education', b: 'Technical University of Munich', sh: 'TUM', s: 'M.Sc. Aerospace Engineering', o: [-0.5, 0.8] },
    { w: [SU.x, Y + 19, SU.z], ph: 'a', href: '#p-wind', b: 'Wind Turbine Start-up', sh: 'Start-up', s: "Founder · Dual-Mode Wind and Solar Generator", o: [-0.6, -0.6] },
    { w: [-56, Y + 14, 22], ph: 'a', href: '#education', b: 'University of Indonesia', sh: 'UI', s: 'B.Eng. Mechanical Engineering · Most Outstanding Student #1', o: [-0.5, 0.8] },
    { w: [-120, Y + 30, -200], ph: 'a', href: '#contact', b: 'Hobbies', sh: 'Hobbies', s: 'Aircraft Spotting · Hiking · Snowboarding', o: [0, -0.7] }
  ];
  // keep only links that exist on the page; fall back to the projects section
  TAGS.forEach(t => { if (!document.querySelector(t.href)) t.href = document.querySelector('#projects') ? '#projects' : '#top'; });
  const NS = 'http://www.w3.org/2000/svg';
  let hl = null;
  TAGS.forEach(t => {
    const a = document.createElement('a'); a.className = 'tg ' + t.ph; a.href = t.href;
    const b = document.createElement('b'), lg = document.createElement('span'), sh = document.createElement('span');
    lg.className = 'lg'; lg.textContent = t.b; sh.className = 'sh'; sh.textContent = t.sh; b.append(lg, sh);
    const s = document.createElement('small'); s.textContent = t.s; a.append(b, s);
    const d = document.createElement('i'); d.className = 'dot ' + t.ph;
    tagsEl.append(d, a);
    const ln = document.createElementNS(NS, 'line'); ln.setAttribute('class', t.ph); wires.append(ln);
    t.el = a; t.dot = d; t.ln = ln; t.v = new T.Vector3(...(t.p || t.w));
    if (t.grp) {
      const on = () => { hl = t.grp; a.classList.add('on'); apply(); }, off = () => { hl = null; a.classList.remove('on'); apply(); };
      a.addEventListener('mouseenter', on); a.addEventListener('mouseleave', off); a.addEventListener('focus', on); a.addEventListener('blur', off);
    }
  });

  const ray = new T.Raycaster(), mp = new T.Vector2();
  let hoverGrp = null;
  intro.addEventListener('pointermove', e => {
    if (e.target.closest && e.target.closest('.tg')) return;
    const ok = S.blue > 0.6 && S.shrink < 0.3 && e.pointerType !== 'touch';
    let g = null;
    if (ok) { const r = cv.getBoundingClientRect(); mp.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); ray.setFromCamera(mp, cam); const hit = ray.intersectObjects(pickables, false)[0]; g = hit ? hit.object.userData.grp : null; }
    if (g === hoverGrp) return; hoverGrp = g; hl = g;
    TAGS.forEach(t => t.el.classList.toggle('on', !!g && t.grp === g));
    cv.style.cursor = g ? 'pointer' : ''; apply();
  });
  intro.addEventListener('click', e => { if (!hoverGrp || (e.target.closest && e.target.closest('a,button'))) return; const t = TAGS.find(t => t.grp === hoverGrp); if (t) location.hash = t.href; });

  /* ---------- camera path ---------- */
  const KP = [V(0, 0.62, -6.05), V(0, 0.75, -9.5), V(24, 3.2, 6), V(15, 4.2, -12), V(19, 7.5, 9), V(4, 68, 100)];
  const KL = [V(0, 0.35, -40), V(2, 0.4, -40), V(-2, 1.2, -12), V(0, -0.2, -0.5), V(0, -0.4, 0.5), V(0, -2, -30)];
  const cpos = new T.CatmullRomCurve3(KP, false, 'centripetal'), clook = new T.CatmullRomCurve3(KL, false, 'centripetal');

  /* ---------- state ---------- */
  const S = { zoom: 1, photo: 1, cam: 0, blue: 0, shrink: 0, air: 0, boards: 0 };
  let lastCam = 0, lastT = performance.now(), blurT = 0;
  let W = 1, H = 1, portrait = false;
  const tv = new T.Vector3(), la = new T.Vector3();

  function apply() {
    const b = ease(S.blue);
    cpos.getPoint(S.cam, cam.position); clook.getPoint(S.cam, la);
    if (portrait) { const back = la.clone().sub(cam.position).multiplyScalar(-0.35 * seg(S.cam, 0.35, 1)); cam.position.add(back); }
    cam.lookAt(la);
    parts.forEach(p => {
      const lit = hl && p.grp === hl && b > 0.5;
      p.mat.color.copy(p.base).lerp(lit ? ORANGEL : BLUEL, b);
      p.mat.transparent = b > 0.001; p.mat.opacity = lit ? 0.55 : 1 - 0.86 * b; p.mat.depthWrite = b < 0.5;
      p.mat.map = b > 0.6 ? null : p.map; p.mat.needsUpdate = p.mat.map !== p.lastMap; p.lastMap = p.mat.map;
      p.mat.metalness = p.metal * (1 - b);
      if (p.edge) { p.edge.opacity = b; p.edge.color.copy(lit ? ORANGE : LINE); }
    });
    structMats.forEach(m => { m.opacity = m.userData.max * seg(S.blue, 0.45, 1); });
    scene.background.copy(SKY).lerp(NAVY, b);
    scene.fog.color.copy(SKYL).lerp(NAVYL, b);
    scene.fog.near = 60 + 220 * b; scene.fog.far = 420 + 400 * b;
    skyU.fade.value = b;
    realMats.forEach(m => { m.opacity = (m.userData.max ?? 1) * (1 - b); });
    scene.environment = b < 0.5 ? envCube : null;
    occluders.forEach(o => { o.visible = b > 0.35; });
    // motion blur while the camera moves fast, and a warm cinematic grade in the realistic phase
    const now = performance.now(), v = Math.abs(S.cam - lastCam) / Math.max(16, now - lastT) * 1000; lastCam = S.cam; lastT = now;
    const blur = Math.min(2.2, v * 14) * (1 - b) * (S.photo < 0.5 ? 1 : 0);
    cv.style.filter = `blur(${blur.toFixed(2)}px) contrast(${(1 + 0.07 * (1 - b)).toFixed(3)}) saturate(${(1 + 0.12 * (1 - b)).toFixed(3)}) sepia(${(0.06 * (1 - b)).toFixed(3)})`;
    clearTimeout(blurT); if (blur > 0.05) blurT = setTimeout(() => { lastCam = S.cam; cv.style.filter = cv.style.filter.replace(/blur\([^)]*\)/, 'blur(0px)'); }, 140);
    intro.style.setProperty('--vg', (1 - b) * (1 - S.photo));
    real.visible = b < 0.999;
    grid.material.opacity = 0.5 * b;
    sun.intensity = 2.3 * (1 - b) + 0.3; hemi.intensity = 1.0 + 0.4 * b;
    R.toneMappingExposure = 0.78 + 0.47 * b;
    const s = 1 - 0.35 * ease(S.shrink);
    ac.scale.setScalar(s); ac.position.set(0, GROUND_Y * (1 - s), 0);
    const n = draws.length;
    draws.forEach((d, i) => { const st = i / n * 0.6, k = seg(S.air, st, st + 0.4); d.l.visible = k > 0; d.g.setDrawRange(0, Math.floor(d.n * k / 2) * 2); });
    boardMat.opacity = ease(S.boards);
    board.visible = S.boards > 0.001;
    photo.style.opacity = S.photo; photo.style.visibility = S.photo < 0.01 ? 'hidden' : 'visible';
    photo.firstElementChild.style.transform = `scale(${S.zoom})`;
    intro.style.setProperty('--b0', 1 - seg(S.zoom, 1, 1.5));
    intro.style.setProperty('--b1', Math.min(seg(S.cam, 0.05, 0.15), 1 - seg(S.blue, 0.05, 0.3)));
    intro.style.setProperty('--b2', Math.min(seg(S.blue, 0.45, 0.85), 1 - seg(S.shrink, 0, 0.3)));
    render();
  }

  function render() {
    R.render(scene, cam);
    const showP = seg(S.blue, 0.55, 0.9), showA = seg(S.air, 0.7, 1), compact = portrait || S.shrink > 0.5;
    intro.classList.toggle('compact', compact);
    const k = portrait ? 0.5 : (compact ? 0.7 : 1);
    TAGS.forEach(t => {
      const op = t.ph === 'p' ? showP : showA;
      if (op <= 0) { t.el.style.opacity = 0; t.el.style.pointerEvents = 'none'; t.dot.style.opacity = 0; t.ln.style.opacity = 0; return; }
      if (t.obj) { t.obj.updateMatrixWorld(); tv.copy(t.v); t.obj.localToWorld(tv); } else tv.copy(t.v);
      tv.project(cam);
      const x = (tv.x * .5 + .5) * W, y = (-tv.y * .5 + .5) * H;
      const ew = t.el.offsetWidth, eh = t.el.offsetHeight;
      let lx = x + t.o[0] * 120 * k, ly = y + t.o[1] * 70 * k;
      lx = clamp(lx, ew / 2 + 10, W - ew / 2 - 10); ly = clamp(ly, eh / 2 + 14, H - eh / 2 - 44);
      const o = tv.z > 1 ? 0 : op;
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
    const img = photo.firstElementChild, iw = 1200, ih = 1600, sc = Math.max(W / iw, H / ih);
    img.style.transformOrigin = `${(W - iw * sc) / 2 + 0.42 * iw * sc}px ${(H - ih * sc) / 2 + 0.44 * ih * sc}px`;
    apply();
  }

  gsap.registerPlugin(ScrollTrigger);
  // always open on the cockpit photo, even when the browser or viewer restores an old scroll position
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  if (!location.hash) { scrollTo(0, 0); const top = () => { scrollTo(0, 0); ScrollTrigger.update(); }; if (document.readyState === 'complete') setTimeout(top, 0); else addEventListener('load', () => setTimeout(top, 0)); }
  // the top menu stays hidden while the intro plays (intro height includes the pin spacer once pinned)
  const navCheck = () => { if (nav) nav.classList.toggle('away', scrollY < intro.getBoundingClientRect().bottom + scrollY - 90); };
  addEventListener('scroll', navCheck, { passive: true }); ScrollTrigger.addEventListener('refresh', navCheck);
  if (reduce) {
    Object.assign(S, { zoom: 1, photo: 0, cam: 1, blue: 1, shrink: 1, air: 1, boards: 1 });
    intro.classList.add('still');
    addEventListener('resize', size); size();
  } else {
    const tl = gsap.timeline({ defaults: { ease: 'none' }, onUpdate: apply, scrollTrigger: { trigger: intro, start: 'top top', end: () => '+=' + Math.round(innerHeight * 7), scrub: 0.6, pin: '.pin', anticipatePin: 1, invalidateOnRefresh: true } });
    tl.to(S, { zoom: 2.8, duration: 1.3, ease: 'power2.in' }, 0)
      .to(S, { photo: 0, duration: 0.55 }, 0.75)
      .to(S, { cam: 0.6, duration: 3.1, ease: 'power1.inOut' }, 0.8)
      .to(S, { blue: 1, duration: 1.1 }, 3.3)
      .to(S, { cam: 1, duration: 1.8, ease: 'power1.inOut' }, 5.4)
      .to(S, { shrink: 1, duration: 1.4 }, 5.5)
      .to(S, { air: 1, duration: 2.0 }, 5.9)
      .to(S, { boards: 1, duration: 0.6 }, 7.6)
      .to({}, { duration: 1.0 }, 8.2);
    addEventListener('resize', size);
    size();
  }
  intro.classList.add('ready');
  navCheck();
  if (document.fonts) document.fonts.ready.then(() => { drawBoard(); render(); });
})();
