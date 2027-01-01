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
  // keep the pixel count modest: large, high-DPI screens were the main cause of scroll lag
  const pr = () => Math.min(devicePixelRatio || 1, small ? 1.5 : 1.25, Math.sqrt(2.3e6 / Math.max(1, innerWidth * innerHeight)));
  R.setPixelRatio(pr());
  R.outputEncoding = T.sRGBEncoding;
  R.toneMapping = T.ACESFilmicToneMapping;
  R.shadowMap.enabled = true;
  R.shadowMap.type = T.PCFSoftShadowMap;
  R.shadowMap.autoUpdate = false;   // the scene is static, so shadows are rendered once, not every frame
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
  [[-5.3, 3.2], [-7.0, 2], [-8.0, 2]].forEach(([z, wd]) => flat(wd, 0.22, yellow, 1.6 + wd / 2, z, 0.035));
  const decal = (txt, x, z, w, d, col, rot = 0) => { const tex = canvasTex(512, 256, (c, W, H) => { c.fillStyle = col; c.font = '800 150px Archivo, Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(txt, W / 2, H / 2 + 8); }); const m = realMesh(new T.PlaneGeometry(w, d), new T.MeshStandardMaterial({ map: tex, transparent: true, roughness: .8, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.rotation.z = rot; m.position.set(x, GROUND_Y + 0.04, z); real.add(m); };
  decal('A380', 5.6, -5.3, 2.2, 1.1, '#f0b51e'); decal('B777', 4.3, -7.0, 1.6, 0.8, '#f0b51e'); decal('A350', 4.3, -8.0, 1.6, 0.8, '#f0b51e');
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
    // side annexes only in the realistic view; in the drawing their place goes to the UI tower and the Air Transport office
    { const am = new T.MeshStandardMaterial({ color: 0xffffff, map: winTex, roughness: .7 }); [-44, 44].forEach(x => { const a = realMesh(new T.BoxGeometry(20, 9, 26), am, true); a.position.set(x, GROUND_Y + 4.5, HZ - 13); real.add(a); }); }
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
  // the A380 nose droops: its tip sits well below the fuselage axis, so the crown slopes down to it
  const DROOP = 0.3 * RAD * YS, droop = z => { const u = (z + L / 2) / L; return u < 0.24 ? DROOP * (1 - u / 0.24) ** 2 : 0; };
  // three fuselage sections so the blueprint can highlight cockpit, cabin and tail separately
  const fsec = (i0, i1, grp) => {
    const g = new T.LatheGeometry(prof.slice(i0, i1 + 1), 56);
    const uv = g.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setY(k, (i0 + uv.getY(k) * (i1 - i0)) / 72);
    const pos = g.attributes.position; for (let k = 0; k < pos.count; k++) pos.setZ(k, pos.getZ(k) + droop(pos.getY(k)) / YS);
    g.computeVertexNormals();
    const m = part(g, '#ffffff', { map: ftex, side: T.FrontSide, rough: .28, thr: 35, grp });
    // drop the outline rings where one section meets the next, so the drawing reads as one fuselage
    { const e = m.children[0], a = e.geometry.attributes.position.array, keep = [], cut = [prof[i0].y, prof[i1].y].filter(y => Math.abs(Math.abs(y) - L / 2) > 1e-3);
      for (let k = 0; k < a.length; k += 6) { if (cut.some(y => Math.abs(a[k + 1] - y) < 1e-4 && Math.abs(a[k + 4] - y) < 1e-4)) continue; keep.push(a[k], a[k + 1], a[k + 2], a[k + 3], a[k + 4], a[k + 5]); }
      e.geometry.setAttribute('position', new T.Float32BufferAttribute(keep, 3)); }
    m.rotation.x = Math.PI / 2; m.scale.set(1, 1, YS); ac.add(m); return m;
  };
  const nose = fsec(0, 10, 'cockpit'), cabin = fsec(10, 52, 'cabin'), tail = fsec(52, 72, 'tail');
  { const f = part(new T.SphereGeometry(1, 28, 14), '#e9ecef', { rough: .35, thr: 60, grp: 'cabin' }); f.scale.set(1.0, 0.45, 3.6); f.position.set(0, -0.62, 0.2); ac.add(f); }
  // windows and doors drawn on the skin (blueprint only)
  { const p = [], radAt = z => { const u = (z + L / 2) / L; let r; if (u < 0.13) r = RAD * Math.pow(Math.sin((u / 0.13) * Math.PI / 2), 0.6); else if (u < 0.7) r = RAD; else r = RAD * (1 - Math.pow((u - 0.7) / 0.3, 1.6)) * 0.9 + 0.08; return r; };
    const on = (z, a, k = 1.004) => { const r = radAt(z) * k; return V(Math.sin(a) * r, Math.cos(a) * r * YS - droop(z), z); };
    const sq = (z, a, dz, da) => { const c = [on(z - dz, a - da), on(z + dz, a - da), on(z + dz, a + da), on(z - dz, a + da)]; for (let q = 0; q < 4; q++) p.push(c[q], c[(q + 1) % 4]); };
    for (const sd of [1, -1]) {
      for (let z = -5.0; z < 3.5; z += 0.17) sq(z, sd * 1.68, 0.035, sd * 0.04);       // main deck windows
      for (let z = -4.2; z < 3.1; z += 0.17) sq(z, sd * 1.04, 0.032, sd * 0.035);      // upper deck windows
      [-5.35, -3.3, -0.45, 2.15, 3.75].forEach(z => sq(z, sd * 1.72, 0.1, sd * 0.15));  // main deck doors
      [-3.75, 0.15, 3.05].forEach(z => sq(z, sd * 1.06, 0.09, sd * 0.13));           // upper deck doors
    }
    // cockpit windows: two windscreen panels plus two side windows each side, just above the nose
    { const hAt = (z, a) => Math.cos(a) * radAt(z) * YS - droop(z);
      const zAt = (a, h) => { let lo = -L / 2, hi = -3.5; if (hAt(hi, a) < h) return null; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (hAt(m, a) < h) lo = m; else hi = m; } return hi; };
      const pt = (a, h) => { const z = zAt(a, h); return z === null ? null : on(z, a, 1.006); };
      // six panes: two windscreens, then two side windows each side, the band sloping down towards the sides
      const edges = [0, 0.36, 0.7, 0.98], win = [];
      for (const sd of [1, -1]) for (let i = 0; i < 3; i++) {
        const a0 = sd * (edges[i] + 0.02), a1 = sd * (edges[i + 1] - 0.02), n = 5;
        const ht = a => 0.2 - 0.07 * Math.abs(a), hb = a => 0.075 - 0.06 * Math.abs(a);
        const T0 = [], B0 = []; for (let k = 0; k <= n; k++) { const a = a0 + (a1 - a0) * k / n; T0.push(pt(a, ht(a))); B0.push(pt(a, hb(a))); }
        if (T0.some(v => !v) || B0.some(v => !v)) continue;
        for (let k = 0; k < n; k++) p.push(T0[k], T0[k + 1], B0[k], B0[k + 1]);
        for (const [a, T1, B1] of [[a0, T0[0], B0[0]], [a1, T0[n], B0[n]]]) { const m = pt(a, (ht(a) + hb(a)) / 2); p.push(B1, m, m, T1); }
        win.push([T0, B0]);
      }
      // dark glass for the realistic view, sitting just proud of the skin
      { const pos = [];
        win.forEach(([T0, B0]) => { for (let k = 0; k < T0.length - 1; k++) { const q = [B0[k], B0[k + 1], T0[k + 1], T0[k]].map(v => v.clone().multiply(V(1.004, 1, 1))); pos.push(...q[0].toArray(), ...q[1].toArray(), ...q[2].toArray(), ...q[0].toArray(), ...q[2].toArray(), ...q[3].toArray()); } });
        const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
        const glass = realMesh(g, new T.MeshStandardMaterial({ color: lin('#141b24'), roughness: .15, metalness: .4, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); ac.add(glass); }
      }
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
  [1, -1].forEach(sd => { const s = part(sd > 0 ? stabGeo : mirror(stabGeo), '#eef0f2', { grp: 'tail' }); s.position.set(sd * 0.2, 0.15, 4.25); s.rotation.z = sd * 0.06; ac.add(s);
    // elevators along the trailing edge, split in two
    lines([V(sd * 0.25, 0.09, 1.78), V(sd * 3.25, 0.09, 2.12), V(sd * 1.7, 0.09, 1.95), V(sd * 1.7, 0.09, 2.55), V(sd * 0.25, 0.09, 1.78), V(sd * 0.25, 0.09, 2.5)], 0.8, s); });
  const fin = part(sideShape([[0, 0], [3.2, 0], [1.45, 3.5], [0.35, 3.5]], 0.12, 0.03), '#0b1f52', { rough: .3, metal: .2, grp: 'tail' });
  fin.position.set(-0.06, 0.62, 6.65); ac.add(fin);
  // rudder: hinge line about 30% chord from the trailing edge, split into upper and lower rudder
  { const p = []; for (const x of [0.15, -0.03]) { p.push(V(x, 0.1, -0.95), V(x, 3.45, -0.68), V(x, 1.75, -0.18), V(x, 1.75, -0.82), V(x, 0.1, -0.95), V(x, 0.1, -0.02)); } lines(p, 0.8, fin); }
  const wheel = new T.CylinderGeometry(0.19, 0.19, 0.16, 16); wheel.rotateZ(Math.PI / 2);
  const addGear = (x, z, n) => {
    const leg = part(new T.CylinderGeometry(0.05, 0.05, 0.75, 8), '#b8bec5', { metal: .6 }); leg.position.set(x, -1.2, z); ac.add(leg);
    for (let i = 0; i < n; i++) for (const dx of [-0.1, 0.1]) { const w = part(wheel, '#2f343a', { rough: .8 }); w.position.set(x + dx, GROUND_Y + 0.19, z + (i - (n - 1) / 2) * 0.42); ac.add(w); }
  };
  addGear(0, -5.3, 1); addGear(0.5, 0.9, 3); addGear(-0.5, 0.9, 3); addGear(1.5, 0.3, 2); addGear(-1.5, 0.3, 2);

  const acFly = ac.clone(true);   // realistic copy for the flight scene (no edges, gear up)
  { const drop = []; acFly.traverse(o => { if (o.isLineSegments || o.isLine) drop.push(o); else if (o.isMesh) { o.material = o.material.clone(); o.material.transparent = false; o.material.opacity = 1; o.castShadow = o.receiveShadow = false; } });
    acFly.children.forEach(o => { if (o.position.y < -0.95) drop.push(o); }); drop.forEach(o => o.parent && o.parent.remove(o)); }
  const occMat = new T.MeshBasicMaterial({ colorWrite: false, depthWrite: true, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 4, side: T.DoubleSide });
  const occluders = [], pickables = [];
  { const list = []; ac.traverse(o => { if (o.isMesh) list.push(o); });
    list.forEach(o => { if (o.geometry.type === 'CircleGeometry' && !o.userData.part) o.userData.grp = 'wing'; else if (!o.userData.part) return;
      const c = new T.Mesh(o.geometry, occMat); c.visible = false; o.add(c); occluders.push(c); if (o.userData.grp) pickables.push(o); }); }

  /* ---------- technical drawing of the airport and the project drawings ---------- */
  // Every drawing has invisible solids that write depth only, so lines hidden behind a building are not drawn,
  // and the solids double as hover targets (id links a drawing to its label).
  const airport = new T.Group(); scene.add(airport);
  const draws = [], solids = [];
  const occAir = new T.MeshBasicMaterial({ colorWrite: false, depthWrite: true, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 4, side: T.DoubleSide });
  function drawing(pts, color = 0xd6e4ff, op = 0.9, id = null) {
    const g = new T.BufferGeometry().setFromPoints(pts);
    const l = new T.LineSegments(g, new T.LineBasicMaterial({ color, transparent: true, opacity: op, depthWrite: false }));
    l.visible = false; airport.add(l);
    const d = { g, n: pts.length, l, id, occ: [], base: new T.Color(color) }; draws.push(d); return d;
  }
  function solid(d, geo, x, y, z, ry = 0) { const m = new T.Mesh(geo, occAir); m.position.set(x, y, z); m.rotation.y = ry; m.visible = false; m.userData.id = d.id; airport.add(m); d.occ.push(m); if (d.id) solids.push(m); return m; }
  const sBox = (d, x, z, w, dd, h, y0 = Y) => solid(d, new T.BoxGeometry(w, h, dd), x, y0 + h / 2, z);
  const sSq = (d, x, z, s0, s1, h, y0) => solid(d, new T.CylinderGeometry(s1 / Math.SQRT2, s0 / Math.SQRT2, h, 4, 1), x, y0 + h / 2, z, Math.PI / 4);
  const Y = GROUND_Y + 0.02;
  const rect = (x0, z0, x1, z1, y = Y) => [V(x0, y, z0), V(x1, y, z0), V(x1, y, z0), V(x1, y, z1), V(x1, y, z1), V(x0, y, z1), V(x0, y, z1), V(x0, y, z0)];
  const box = (x, z, w, d, h, y0 = Y) => { const a = rect(x - w / 2, z - d / 2, x + w / 2, z + d / 2, y0), b = rect(x - w / 2, z - d / 2, x + w / 2, z + d / 2, y0 + h); const v = []; [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([i, j]) => v.push(V(x + i * w / 2, y0, z + j * d / 2), V(x + i * w / 2, y0 + h, z + j * d / 2))); return a.concat(b, v); };
  const sq = (x, z, s, y) => rect(x - s / 2, z - s / 2, x + s / 2, z + s / 2, y);
  const ring = (c, r, axis, n = 32) => { const p = []; for (let k = 0; k < n; k++) { const a = k / n * 6.283, b = (k + 1) / n * 6.283; const f = t => axis === 'y' ? V(c.x + Math.cos(t) * r[0], c.y, c.z + Math.sin(t) * r[1]) : axis === 'x' ? V(c.x, c.y + Math.sin(t) * r[1], c.z + Math.cos(t) * r[0]) : V(c.x + Math.cos(t) * r[0], c.y + Math.sin(t) * r[1], c.z); p.push(f(a), f(b)); } return p; };
  const circle = (x, z, r, y = Y, n = 40) => ring(V(x, y, z), [r, r], 'y', n);
  const ellipsoid = (c, rx, ry, rz) => ring(c, [rx, rz], 'y').concat(ring(c, [rz, ry], 'x'), ring(c, [rx, ry], 'z'));
  // garage with an open front facing the camera; solids only for back, sides and roof so what is inside stays visible
  function garage(d, x, z, w, dd, h) {
    const p = box(x, z, w, dd, h), hw = w / 2, hd = dd / 2;
    for (let k = 1; k < 4; k++) p.push(V(x - hw + w * k / 4, Y + h, z - hd), V(x - hw + w * k / 4, Y + h, z + hd));
    sBox(d, x, z - hd, w, 0.2, h); sBox(d, x - hw, z, 0.2, dd, h); sBox(d, x + hw, z, 0.2, dd, h); sBox(d, x, z, w, dd, 0.2, Y + h - 0.2);
    return p;
  }

  // runway, taxiway and apron
  { const p = rect(-220, -121, 220, -99); for (let x = -210; x < 210; x += 14) p.push(V(x, Y, -110), V(x + 7, Y, -110)); for (const s of [-1, 1]) for (let z = -119; z <= -101; z += 1.6) p.push(V(s * 216, Y, z), V(s * 206, Y, z)); drawing(p, 0xffffff, .95); }
  drawing([V(-200, Y, -86), V(200, Y, -86), V(-200, Y, -74), V(200, Y, -74), V(-60, Y, -74), V(-60, Y, -40), V(60, Y, -74), V(60, Y, -40), V(-140, Y, -86), V(-140, Y, -99), V(140, Y, -86), V(140, Y, -99)], 0xffd166, .8);
  { const p = rect(-90, -74, 90, 66); for (const x of [-12, 12]) p.push(V(x, Y, -13), V(x, Y, 17)); p.push(V(0, Y, -10), V(0, Y, 26)); drawing(p, 0xffd166, .55); }
  // hangar (the information board stands on its roof) and the annex on its right
  { const d = drawing(box(0, -50.3, 66, 36, 21).concat([V(-11, Y, -31.9), V(-11, Y + 15.5, -31.9), V(11, Y, -31.9), V(11, Y + 15.5, -31.9), V(-11, Y + 15.5, -31.9), V(11, Y + 15.5, -31.9), V(-22, Y + 21, HZ - 6), V(-22, Y + 15, HZ - 1.5), V(22, Y + 21, HZ - 6), V(22, Y + 15, HZ - 1.5)]), 0xd6e4ff, .75);
    sBox(d, 0, -50.3, 66, 36, 21); }

  // helicopters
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
  function heliSolids(d, o, s, rot) {
    const c = solid(d, new T.SphereGeometry(1, 16, 10), o.x, o.y + 1.1 * s, o.z, rot); c.scale.set(0.88 * s, 0.83 * s, 1.66 * s);
    const g = new T.CylinderGeometry(0.12, 0.28, 3.8, 8); g.rotateX(Math.PI / 2); g.translate(0, 1.25, 3.3);
    const b = solid(d, g, o.x, o.y, o.z, rot); b.scale.setScalar(s);
  }
  const HELI = V(26, Y, 2);
  { const d = drawing(circle(HELI.x, HELI.z, 7.5).concat(circle(HELI.x, HELI.z, 6.6), [V(HELI.x - 1.5, Y, HELI.z - 2.2), V(HELI.x - 1.5, Y, HELI.z + 2.2), V(HELI.x + 1.5, Y, HELI.z - 2.2), V(HELI.x + 1.5, Y, HELI.z + 2.2), V(HELI.x - 1.5, Y, HELI.z), V(HELI.x + 1.5, Y, HELI.z)]), 0xffffff, .8, 'heli');
    const d2 = drawing(helicopter(HELI, 1.25, -0.6), 0xd6e4ff, .95, 'heli'); heliSolids(d2, HELI, 1.25, -0.6);
    solid(d, new T.CylinderGeometry(7.5, 7.5, 0.05, 24), HELI.x, Y, HELI.z); }
  // small unmanned helicopter (certification project), next to the big one
  { const o = V(38, Y, 13), d = drawing(helicopter(o, 0.7, 0.8), 0x9ec0ff, .95, 'uas'); heliSolids(d, o, 0.7, 0.8); d.occ[0].scale.multiplyScalar(1.6); }
  // hydrogen tank trailer (DLR): rounded tank on a chassis with three axles
  { const c = V(17, Y + 2.6, 17), L2 = 4.6, r = 1.5, p = [];
    for (let x = -L2; x <= L2 + 0.01; x += L2 / 3) p.push(...ring(V(c.x + x, c.y, c.z), [r, r], 'x', 28));
    for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283; p.push(V(c.x - L2, c.y + Math.sin(a) * r, c.z + Math.cos(a) * r), V(c.x + L2, c.y + Math.sin(a) * r, c.z + Math.cos(a) * r)); }
    for (const sd of [-1, 1]) { for (let k = 0; k < 8; k++) { const a0 = k / 8 * Math.PI / 2, a1 = (k + 1) / 8 * Math.PI / 2; for (const ph of [0, Math.PI / 2, Math.PI, 1.5 * Math.PI]) { const f = a => V(c.x + sd * (L2 + Math.sin(a) * r * 0.6), c.y + Math.cos(a) * r * Math.sin(ph), c.z + Math.cos(a) * r * Math.cos(ph)); p.push(f(a0), f(a1)); } } }
    p.push(...box(c.x, c.z, L2 * 2 + 1, 1.6, 0.35, Y + 0.9));                                  // chassis
    [1.2, 2.4, 3.6].forEach(x => { for (const sd of [-1, 1]) p.push(...ring(V(c.x + x, Y + 0.55, c.z + sd * 1.1), [0.55, 0.55], 'z', 16)); });
    p.push(V(c.x - L2 - 0.5, Y + 0.9, c.z), V(c.x - L2 - 0.5, Y, c.z), V(c.x - L2 + 1, c.y + r + 0.4, c.z - 0.8), V(c.x + L2 - 1, c.y + r + 0.4, c.z - 0.8)); // landing leg, rail
    const d = drawing(p, 0x9ef0c4, .95, 'h2');
    const tg = new T.CylinderGeometry(r, r, L2 * 2, 16); tg.rotateZ(Math.PI / 2); solid(d, tg, c.x, c.y, c.z);
    for (const sd of [-1, 1]) { const e = solid(d, new T.SphereGeometry(r, 12, 8), c.x + sd * L2, c.y, c.z); e.scale.x = 0.6; }
    sBox(d, c.x, c.z, L2 * 2 + 1, 1.6, 0.35, Y + 0.9); }
  // Munich-style terminal pier with jet bridges and gate boxes, plus the tower, set apart from the hangar
  { const x0 = 70, x1 = 82, z0 = -56, z1 = -6, h = 8, p = box((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, h);
    for (let z = z0; z <= z1; z += 2.5) p.push(V(x0, Y, z), V(x0, Y + h, z));
    for (let z = z0 + 2; z < z1 - 2; z += 4) p.push(...rect(x0 + 1.5, z, x1 - 1.5, z + 3, Y + h + 0.05));
    p.push(V(x0, Y + 3, z0), V(x0, Y + 3, z1), V(x0, Y + 5.5, z0), V(x0, Y + 5.5, z1));
    const d = drawing(p, 0xd6e4ff, .95, 'airport'); sBox(d, (x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, h);
    const q = [];
    [-48, -36, -24, -12].forEach(z => {
      q.push(...box(x0 - 3, z, 4, 4, 5)); sBox(d, x0 - 3, z, 4, 4, 5);
      q.push(V(x0 - 5, Y + 3.6, z - 0.8), V(x0 - 13, Y + 3.6, z - 0.8), V(x0 - 5, Y + 3.6, z + 0.8), V(x0 - 13, Y + 3.6, z + 0.8), V(x0 - 5, Y + 5, z - 0.8), V(x0 - 13, Y + 5, z - 0.8), V(x0 - 5, Y + 5, z + 0.8), V(x0 - 13, Y + 5, z + 0.8), V(x0 - 13, Y + 3.6, z - 0.8), V(x0 - 13, Y + 5, z - 0.8), V(x0 - 13, Y + 3.6, z + 0.8), V(x0 - 13, Y + 5, z + 0.8));
      q.push(V(x0 - 13, Y + 3.6, z), V(x0 - 13, Y, z)); sBox(d, x0 - 9, z, 8, 1.6, 1.4, Y + 3.6);
    });
    const tx = 92, tz = -46; q.push(V(tx - 1.4, Y, tz), V(tx - 1.1, Y + 24, tz), V(tx + 1.4, Y, tz), V(tx + 1.1, Y + 24, tz), V(tx, Y, tz + 1.4), V(tx, Y + 24, tz + 1.1));
    q.push(...ring(V(tx, Y + 24, tz), [3, 3], 'y', 24), ...ring(V(tx, Y + 27.5, tz), [3.6, 3.6], 'y', 24), ...ring(V(tx, Y + 28.5, tz), [2.4, 2.4], 'y', 24), ...ring(V(tx, Y + 30.5, tz), [2.4, 2.4], 'y', 24));
    for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283; q.push(V(tx + Math.cos(a) * 3, Y + 24, tz + Math.sin(a) * 3), V(tx + Math.cos(a) * 3.6, Y + 27.5, tz + Math.sin(a) * 3.6)); }
    d.g.dispose(); const all = p.concat(q); d.g = new T.BufferGeometry().setFromPoints(all); d.l.geometry = d.g; d.n = all.length;
    solid(d, new T.CylinderGeometry(1.2, 1.4, 24, 10), tx, Y + 12, tz); solid(d, new T.CylinderGeometry(3.6, 3, 3.5, 16), tx, Y + 25.75, tz); solid(d, new T.CylinderGeometry(2.4, 2.4, 3, 16), tx, Y + 29, tz); }
  // small curved office (Air Transport Scenario 2035+): four angled facade segments, five floors, roof sign
  { const cx = 46, cz = -28, R0 = 16, segs = 4, h = 10, dep = 4, p = [], d = drawing([], 0xd6e4ff, .95, 'ats');
    for (let i = 0; i < segs; i++) { const a = -0.55 + i * 0.28, x = cx + Math.sin(a) * R0, z = cz - Math.cos(a) * R0, wseg = R0 * 0.29;
      const m = new T.Matrix4().makeRotationY(-a).setPosition(x, 0, z), pts = box(0, 0, wseg, dep, h); for (let f = 2; f < h; f += 2) pts.push(...rect(-wseg / 2, -dep / 2, wseg / 2, dep / 2, Y + f));
      for (let k = -1; k <= 1; k++) pts.push(V(k * wseg / 4, Y, dep / 2), V(k * wseg / 4, Y + h, dep / 2));
      pts.forEach(v => p.push(v.clone().applyMatrix4(m))); const s = sBox(d, 0, 0, wseg, dep, h); s.position.set(x, Y + h / 2, z); s.rotation.y = -a; }
    p.push(...box(cx - 1, cz - R0 + 0.5, 5, 1.4, 2.2, Y + h));
    d.g = new T.BufferGeometry().setFromPoints(p); d.l.geometry = d.g; d.n = p.length; sBox(d, cx - 1, cz - R0 + 0.5, 5, 1.4, 2.2, Y + h); }

  // University of Indonesia rectorate tower: stacked floors with sloping roof skirts under a tall pyramid roof
  const UI = V(-46, Y, -44);
  { const p = [], d = drawing([], 0xffffff, .95, 'ui'), s0 = 15, s1 = 12, fh = 1.9, n = 8, y0 = Y + 1.6;
    p.push(...box(UI.x, UI.z, s1 - 2, s1 - 2, 1.6)); sBox(d, UI.x, UI.z, s1 - 2, s1 - 2, 1.6);
    for (let i = 0; i < n; i++) { const y = y0 + i * fh;
      p.push(...sq(UI.x, UI.z, s0, y), ...sq(UI.x, UI.z, s1, y + 0.55)); [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b]) => p.push(V(UI.x + a * s0 / 2, y, UI.z + b * s0 / 2), V(UI.x + a * s1 / 2, y + 0.55, UI.z + b * s1 / 2), V(UI.x + a * s1 / 2, y + 0.55, UI.z + b * s1 / 2), V(UI.x + a * s1 / 2, y + fh, UI.z + b * s1 / 2)));
      for (let k = -2; k <= 2; k++) { p.push(V(UI.x + k * 2.2, y + 0.75, UI.z + s1 / 2), V(UI.x + k * 2.2, y + fh - 0.1, UI.z + s1 / 2), V(UI.x + s1 / 2, y + 0.75, UI.z + k * 2.2), V(UI.x + s1 / 2, y + fh - 0.1, UI.z + k * 2.2)); }
      sSq(d, UI.x, UI.z, s0, s1, 0.55, y); sBox(d, UI.x, UI.z, s1, s1, fh - 0.55, y + 0.55); }
    const yt = y0 + n * fh, s2 = 8, ht = 2.4;
    p.push(...box(UI.x, UI.z, s2, s2, ht, yt)); sBox(d, UI.x, UI.z, s2, s2, ht, yt);
    const yr = yt + ht, sr = 13, ap = V(UI.x, yr + 9, UI.z);
    p.push(...sq(UI.x, UI.z, sr, yr)); [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b]) => p.push(V(UI.x + a * sr / 2, yr, UI.z + b * sr / 2), ap)); p.push(ap, V(ap.x, ap.y + 1.2, ap.z));
    solid(d, new T.ConeGeometry(sr / Math.SQRT2, 9, 4, 1), UI.x, yr + 4.5, UI.z, Math.PI / 4);
    d.g = new T.BufferGeometry().setFromPoints(p); d.l.geometry = d.g; d.n = p.length; }
  // hyperloop garage in front of the UI tower, with the pod inside and the tube leaving to the left
  { const gx = -46, gz = -24, d = drawing([], 0x9ec0ff, .95, 'hyper'), p = garage(d, gx, gz, 15, 8, 5);
    const c = V(gx + 1, Y + 1.3, gz + 0.5), Lp = 4.4, rp = 1.05;
    for (let k = -3; k <= 3; k++) { const t = k / 3.6, x = c.x + t * Lp, rr = rp * Math.sqrt(1 - t * t * (t < 0 ? 1 : 0.85)); p.push(...ring(V(x, c.y, c.z), [rr, rr * 0.8], 'x', 24)); }
    for (let k = 0; k < 6; k++) { const a = k / 6 * 6.283; for (let j = -4; j < 4; j++) { const t0 = j / 4.4, t1 = (j + 1) / 4.4, f = t => { const rr = rp * Math.sqrt(Math.max(0, 1 - t * t * (t < 0 ? 1 : 0.85))); return V(c.x + t * Lp * 1.2, c.y + Math.sin(a) * rr * 0.8, c.z + Math.cos(a) * rr); }; p.push(f(t0), f(t1)); } }
    const ty = Y + 2.2, tr = 1.6, x0 = gx - 7.5;
    for (let x = x0; x > -190; x -= 9) { p.push(...ring(V(x, ty, gz), [tr, tr], 'x', 20)); p.push(V(x - 4.5, Y, gz - 1), V(x - 4.5, ty - tr, gz), V(x - 4.5, Y, gz + 1), V(x - 4.5, ty - tr, gz)); }
    for (let k = 0; k < 4; k++) { const a = k / 4 * 6.283 + 0.785; p.push(V(x0, ty + Math.sin(a) * tr, gz + Math.cos(a) * tr), V(-190, ty + Math.sin(a) * tr, gz + Math.cos(a) * tr)); }
    d.g = new T.BufferGeometry().setFromPoints(p); d.l.geometry = d.g; d.n = p.length;
    const pod = solid(d, new T.SphereGeometry(1, 14, 10), c.x, c.y, c.z); pod.scale.set(Lp * 1.1, rp * 0.75, rp * 0.95);
    const tg = new T.CylinderGeometry(tr, tr, 190 + x0, 14); tg.rotateZ(Math.PI / 2); solid(d, tg, (x0 - 190) / 2, ty, gz); }
  // dual-mode wind and solar generator (start-up), next to the UI tower
  { const c = V(-70, Y, -36), k = 1.5, d = drawing([], 0x9ef0c4, .95, 'wind'), p = [], P = (x, y, z) => V(c.x + x * k, c.y + y * k, c.z + z * k);
    for (const sd of [-1, 1]) { const fx = sd * 2.3; p.push(...box(c.x + fx * k, c.z, 2.2 * k, 3.2 * k, 0.5 * k), ...box(c.x + fx * k, c.z, 1.3 * k, 1.8 * k, 0.5 * k, Y + 0.5 * k)); sBox(d, c.x + fx * k, c.z, 2.2 * k, 3.2 * k, 0.5 * k); }
    p.push(...box(c.x, c.z, 3.6 * k, 0.9 * k, 0.3 * k, Y + 0.7 * k)); sBox(d, c.x, c.z, 3.6 * k, 0.9 * k, 0.3 * k, Y + 0.7 * k);
    p.push(P(0, 1, 0), P(0, 6.6, 0));
    for (const sd of [-1, 1]) { for (let i = 0; i < 10; i++) { const a0 = i / 10 * Math.PI, a1 = (i + 1) / 10 * Math.PI; for (const yy of [1.4, 6.2]) p.push(P(sd * Math.sin(a0) * 1.1, yy, sd * (1 - Math.cos(a0)) * 0.7 - sd * 0.7), P(sd * Math.sin(a1) * 1.1, yy, sd * (1 - Math.cos(a1)) * 0.7 - sd * 0.7)); }
      p.push(P(sd * 0.001, 1.4, sd * 0.7), P(sd * 0.001, 6.2, sd * 0.7), P(0, 1.4, -sd * 0.7), P(0, 6.2, -sd * 0.7));
      const vg = new T.CylinderGeometry(0.7 * k, 0.7 * k, 4.8 * k, 10, 1, true, sd > 0 ? 0 : Math.PI, Math.PI); const v = solid(d, vg, c.x, Y + 3.8 * k, c.z); v.scale.x = 1.57; }
    const R1 = 3.4, cy = 3.7, frame = [];
    for (let i = 0; i <= 10; i++) { const a = Math.PI * (1.25 + i / 10 * 2.5) / 2 * 0.8 - 0.1; }
    const pts = []; for (let i = 0; i <= 10; i++) { const a = -Math.PI * 0.9 + i / 10 * Math.PI * 1.8; pts.push([Math.sin(a) * R1, cy + Math.cos(a) * R1 * 1.05]); }
    for (let i = 0; i < 10; i++) p.push(P(pts[i][0], pts[i][1], 0), P(pts[i + 1][0], pts[i + 1][1], 0));
    p.push(P(pts[0][0], pts[0][1], 0), P(-0.6, 1.0, 0), P(pts[10][0], pts[10][1], 0), P(0.6, 1.0, 0));
    for (const range of [[1, 4], [6, 9]]) for (let i = range[0]; i < range[1]; i++) { const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], o = 1.0; p.push(P(x0, y0, -o), P(x1, y1, -o), P(x0, y0, o), P(x1, y1, o), P(x0, y0, -o), P(x0, y0, o)); if (i === range[1] - 1) p.push(P(x1, y1, -o), P(x1, y1, o)); }
    d.g = new T.BufferGeometry().setFromPoints(p); d.l.geometry = d.g; d.n = p.length; }
  // TUM main building clock tower, below the hyperloop garage
  { const tx = -55, tz = 0, d = drawing([], 0xffffff, .95, 'tum'), p = [];
    p.push(...box(tx, tz, 13, 13, 5)); sBox(d, tx, tz, 13, 13, 5);
    for (let k = -5; k <= 5; k += 2) p.push(V(tx + k, Y + 4, tz + 6.5), V(tx + k + 1, Y + 5, tz + 6.5), V(tx + k + 1, Y + 4, tz + 6.5), V(tx + k, Y + 5, tz + 6.5));
    p.push(...box(tx, tz, 9, 9, 8, Y + 5)); sBox(d, tx, tz, 9, 9, 8, Y + 5);
    p.push(...box(tx, tz, 10, 10, 0.6, Y + 13)); sBox(d, tx, tz, 10, 10, 0.6, Y + 13);
    p.push(...box(tx, tz, 8.4, 8.4, 4.4, Y + 13.6)); sBox(d, tx, tz, 8.4, 8.4, 4.4, Y + 13.6);
    p.push(...sq(tx, tz, 8.4, Y + 18.6)); [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b]) => p.push(V(tx + a * 4.2, Y + 18, tz + b * 4.2), V(tx + a * 4.2, Y + 18.6, tz + b * 4.2)));
    for (const [fz, rotx] of [[tz + 4.5, 'z']]) { p.push(...ring(V(tx, Y + 9.6, fz + 0.02), [1.7, 1.7], 'z', 32), ...ring(V(tx, Y + 9.6, fz + 0.02), [1.2, 1.2], 'z', 24), V(tx, Y + 9.6, fz + 0.03), V(tx, Y + 10.8, fz + 0.03), V(tx, Y + 9.6, fz + 0.03), V(tx + 0.8, Y + 9.9, fz + 0.03));
      for (const sx of [-3, 3]) p.push(...ring(V(tx + sx, Y + 9.6, fz + 0.02), [0.7, 0.7], 'z', 20));
      for (const sx of [-2.8, 0, 2.8]) p.push(...rect(tx + sx - 0.6, fz + 0.02, tx + sx + 0.6, fz + 0.02, Y + 5.6).slice(0, 0), V(tx + sx - 0.6, Y + 5.6, fz + 0.02), V(tx + sx - 0.6, Y + 7.8, fz + 0.02), V(tx + sx + 0.6, Y + 5.6, fz + 0.02), V(tx + sx + 0.6, Y + 7.8, fz + 0.02), V(tx + sx - 0.6, Y + 7.8, fz + 0.02), V(tx + sx + 0.6, Y + 7.8, fz + 0.02));
      for (const sx of [-2.7, -0.9, 0.9, 2.7]) p.push(V(tx + sx - 0.4, Y + 15, tz + 4.22), V(tx + sx - 0.4, Y + 16.8, tz + 4.22), V(tx + sx + 0.4, Y + 15, tz + 4.22), V(tx + sx + 0.4, Y + 16.8, tz + 4.22), V(tx + sx - 0.4, Y + 16.8, tz + 4.22), V(tx + sx + 0.4, Y + 16.8, tz + 4.22), V(tx + sx - 0.4, Y + 15, tz + 4.22), V(tx + sx + 0.4, Y + 15, tz + 4.22)); }
    d.g = new T.BufferGeometry().setFromPoints(p); d.l.geometry = d.g; d.n = p.length; }
  // TUfast garage with the electric race bike, next to the TUM tower
  { const gx = -31, gz = 4, d = drawing([], 0xd6e4ff, .95, 'tufast'), p = garage(d, gx, gz, 13, 8, 5), o = V(gx, Y, gz + 0.5), mb = [], wr = 1.0;
    mb.push(...ring(V(-2.2, wr, 0), [wr, wr], 'z', 28), ...ring(V(2.2, wr, 0), [wr, wr], 'z', 28), ...ring(V(-2.2, wr, 0), [0.6, 0.6], 'z', 20), ...ring(V(2.2, wr, 0), [0.55, 0.55], 'z', 20));
    mb.push(V(2.2, wr, 0), V(1.6, 2.8, 0), V(1.6, 2.8, 0), V(2.4, 3.4, 0), V(2.4, 3.4, 0), V(1.2, 3.5, 0), V(1.2, 3.5, 0), V(0.2, 2.9, 0), V(0.2, 2.9, 0), V(-1.0, 2.9, 0), V(-1.0, 2.9, 0), V(-1.6, 3.2, 0), V(-1.6, 3.2, 0), V(-2.9, 2.9, 0), V(-2.9, 2.9, 0), V(-2.4, 2.4, 0), V(-2.4, 2.4, 0), V(-0.6, 2.2, 0), V(1.6, 2.8, 0), V(1.4, 1.2, 0), V(1.4, 1.2, 0), V(-0.4, 1.0, 0), V(-0.4, 1.0, 0), V(-2.2, wr, 0), V(-0.4, 1.0, 0), V(-0.6, 2.2, 0));
    p.push(...mb.map(v => v.clone().add(o)), ...mb.map(v => v.clone().add(o).add(V(0, 0, 0.5))));
    d.g = new T.BufferGeometry().setFromPoints(p); d.l.geometry = d.g; d.n = p.length; }
  // University of Twente: two brick wings with pitched roofs and the tall curved glass sail between them
  { const cx = -44, cz = 22, d = drawing([], 0xd6e4ff, .95, 'twente'), p = [];
    for (const sd of [-1, 1]) { const wx = cx + sd * 8.5, w = 12, dd = 8, h = 9;
      p.push(...box(wx, cz, w, dd, h)); sBox(d, wx, cz, w, dd, h);
      const r0 = Y + h, rr = r0 + 3; p.push(V(wx - w / 2, rr, cz), V(wx + w / 2, rr, cz), V(wx - w / 2, r0, cz + dd / 2), V(wx - w / 2, rr, cz), V(wx + w / 2, r0, cz + dd / 2), V(wx + w / 2, rr, cz), V(wx - w / 2, r0, cz - dd / 2), V(wx - w / 2, rr, cz), V(wx + w / 2, r0, cz - dd / 2), V(wx + w / 2, rr, cz));
      const rg = new T.CylinderGeometry(dd / 2 * 1.06, dd / 2 * 1.06, w, 3, 1); rg.rotateZ(Math.PI / 2); rg.rotateX(Math.PI); const rm = solid(d, rg, wx, r0 + 1.4, cz); rm.scale.y = 1.4;
      for (let f = 1; f < 4; f++) for (let k = -2; k <= 2; k++) p.push(...rect(wx + k * 2.2 - 0.5, cz + dd / 2 + 0.02, wx + k * 2.2 + 0.5, cz + dd / 2 + 0.02, Y + f * 2.4).slice(0, 2), V(wx + k * 2.2 - 0.5, Y + f * 2.4, cz + dd / 2 + 0.02), V(wx + k * 2.2 - 0.5, Y + f * 2.4 + 1.4, cz + dd / 2 + 0.02), V(wx + k * 2.2 + 0.5, Y + f * 2.4, cz + dd / 2 + 0.02), V(wx + k * 2.2 + 0.5, Y + f * 2.4 + 1.4, cz + dd / 2 + 0.02), V(wx + k * 2.2 - 0.5, Y + f * 2.4 + 1.4, cz + dd / 2 + 0.02), V(wx + k * 2.2 + 0.5, Y + f * 2.4 + 1.4, cz + dd / 2 + 0.02)); }
    // the sail: front edge curves up and forward to a point, glazing ribs across it
    const sf = t => V(cx + 0.6 * t * t, Y + t * 18, cz + 3.4 + 1.6 * Math.sin(t * Math.PI * 0.8)), sb = t => V(cx - 1.2 + 1.8 * t * t, Y + t * 15, cz - 2.5);
    for (let k = 0; k < 12; k++) { const a = k / 12, b = (k + 1) / 12; p.push(sf(a), sf(b), sb(a), sb(b), sf(a).add(V(-2.2 * (1 - a), 0, 0)), sf(b).add(V(-2.2 * (1 - b), 0, 0))); if (k % 2 === 0) p.push(sf(a), sf(a).add(V(-2.2 * (1 - a), 0, 0))); }
    p.push(sf(1), sb(1));
    const sail = solid(d, new T.BoxGeometry(2.6, 16, 5.6), cx - 0.4, Y + 8, cz + 0.4);
    // small satellite beside it (GIS and remote sensing)
    const o = V(cx + 18, Y + 7, cz + 4);
    p.push(V(o.x, Y, o.z), V(o.x, o.y - 1.2, o.z), V(o.x - 1, Y, o.z + 1), V(o.x, o.y - 1.2, o.z), V(o.x + 1, Y, o.z + 1), V(o.x, o.y - 1.2, o.z));
    p.push(...ring(V(o.x, o.y + 0.6, o.z), [1, 1], 'y', 16), ...ring(V(o.x, o.y - 0.9, o.z), [1, 1], 'y', 16));
    for (let k = 0; k < 4; k++) { const a = k / 4 * 6.283; p.push(V(o.x + Math.cos(a), o.y - 0.9, o.z + Math.sin(a)), V(o.x + Math.cos(a), o.y + 0.6, o.z + Math.sin(a))); }
    for (const sd of [-1, 1]) { const x0 = o.x + sd * 1.3, x1 = o.x + sd * 5.5; p.push(V(o.x + sd, o.y, o.z), V(x0, o.y, o.z)); p.push(...rect(Math.min(x0, x1), o.z - 0.9, Math.max(x0, x1), o.z + 0.9, o.y)); for (let k = 1; k < 4; k++) { const x = x0 + (x1 - x0) * k / 4; p.push(V(x, o.y, o.z - 0.9), V(x, o.y, o.z + 0.9)); } }
    p.push(...ring(V(o.x, o.y + 1.7, o.z + 0.4), [0.8, 0.8], 'z', 16), V(o.x, o.y + 0.6, o.z), V(o.x, o.y + 1.7, o.z + 0.4), V(o.x, o.y + 1.7, o.z + 0.4), V(o.x, o.y + 1.7, o.z + 1.3));
    const bod = solid(d, new T.CylinderGeometry(1, 1, 1.5, 12), o.x, o.y - 0.15, o.z); const pan = solid(d, new T.BoxGeometry(11, 0.1, 1.8), o.x, o.y, o.z);
    d.g = new T.BufferGeometry().setFromPoints(p); d.l.geometry = d.g; d.n = p.length; }
  // United Nations: classical facade with a cornice and emblem, and an avenue of flagpoles in front
  { const cx = 57, cz = 8, w = 22, dd = 8, h = 11, d = drawing([], 0xd6e4ff, .95, 'mun'), p = [];
    p.push(...box(cx, cz, w, dd, h)); sBox(d, cx, cz, w, dd, h);
    p.push(...box(cx, cz, w + 1, dd + 1, 0.8, Y + h)); sBox(d, cx, cz, w + 1, dd + 1, 0.8, Y + h);
    const f = cz + dd / 2 + 0.03;
    p.push(V(cx - w / 2, Y + 7.6, f), V(cx + w / 2, Y + 7.6, f), V(cx - w / 2, Y + 9.8, f), V(cx + w / 2, Y + 9.8, f));
    p.push(...ring(V(cx, Y + 8.7, f), [0.85, 0.85], 'z', 24), V(cx - 0.85, Y + 8.7, f), V(cx + 0.85, Y + 8.7, f), V(cx, Y + 7.85, f), V(cx, Y + 9.55, f));
    for (let k = 0; k < 6; k++) { const x0 = cx - 9 + k * 0.5, x1 = cx - 2 + k * 0.5; p.push(V(cx - 8.5 + k * 1.05, Y + 8.4, f), V(cx - 8.5 + k * 1.05, Y + 9.0, f), V(cx + 3.2 + k * 1.05, Y + 8.4, f), V(cx + 3.2 + k * 1.05, Y + 9.0, f)); }
    for (const px of [-4, 4]) { p.push(V(cx + px - 1, Y, f), V(cx + px - 1, Y + 7.6, f), V(cx + px + 1, Y, f), V(cx + px + 1, Y + 7.6, f)); }
    for (const wx of [-10, -7.5, -2, 0, 2, 7.5, 10]) for (const wy of [2.2, 4.8]) p.push(...[V(cx + wx - 0.6, Y + wy, f), V(cx + wx + 0.6, Y + wy, f), V(cx + wx + 0.6, Y + wy, f), V(cx + wx + 0.6, Y + wy + 1.6, f), V(cx + wx + 0.6, Y + wy + 1.6, f), V(cx + wx - 0.6, Y + wy + 1.6, f), V(cx + wx - 0.6, Y + wy + 1.6, f), V(cx + wx - 0.6, Y + wy, f)]);
    for (const sd of [-1, 1]) for (let k = 0; k < 7; k++) { const x = cx + sd * (5.5 + k * 0.4), z = f + 2 + k * 2.6, ht = 7; p.push(V(x, Y, z), V(x, Y + ht, z), V(x, Y + ht - 0.3, z), V(x - sd * 1.6, Y + ht - 0.5, z), V(x - sd * 1.6, Y + ht - 0.5, z), V(x - sd * 1.6, Y + ht - 1.6, z), V(x - sd * 1.6, Y + ht - 1.6, z), V(x, Y + ht - 1.4, z)); }
    d.g = new T.BufferGeometry().setFromPoints(p); d.l.geometry = d.g; d.n = p.length; }
  // mountains: three ranges one behind the other, each with its ridge line and spurs running down the slopes
  { const p = [], d = drawing([], 0xb8d0ff, .85, 'hobby');
    const ranges = [[-236, 0.85, 2.1], [-200, 0.5, 0]];
    ranges.forEach(([z, amp, ph], ri) => {
      const f = x => Y + amp * (22 + 15 * Math.sin(x * 0.02 + 0.6 + ph) + 9 * Math.sin(x * 0.055 + 1.3 + ph) + 5 * Math.sin(x * 0.13 + 0.4 + ph)) - 8 * (Math.abs(x) / 260) ** 2, sh = new T.Shape();
      sh.moveTo(-270, Y); for (let x = -270; x <= 270; x += 4) { sh.lineTo(x, f(x)); if (x < 270) p.push(V(x, f(x), z + 0.3), V(x + 4, f(x + 4), z + 0.3)); } sh.lineTo(270, Y); sh.closePath();
      solid(d, new T.ShapeGeometry(sh), 0, 0, z);
      // spurs: from each peak, two lines curving down the flanks, staying on the face
      for (let x = -266; x < 266; x += 2) if (ri === 1 && f(x) > f(x - 2) && f(x) >= f(x + 2) && f(x) - Y > 13) {
        const top = f(x) - Y;
        for (const sd of [-1, 1]) { let px = x, py = f(x); for (let k = 1; k <= 4; k++) { const t = k / 4 * 0.45, nx = x + sd * t * top * 0.7, ny = Math.min(f(nx) - 0.6, f(x) - t * top * 1.05); p.push(V(px, py, z + 0.4), V(nx, ny, z + 0.4)); px = nx; py = ny; } }
      }
    });
    d.g = new T.BufferGeometry().setFromPoints(p); d.l.geometry = d.g; d.n = p.length; }

  const grid = new T.GridHelper(500, 100, 0x3d63c4, 0x1c3478);
  grid.position.y = GROUND_Y + 0.005; grid.material.transparent = true; grid.material.opacity = 0; grid.material.depthWrite = false;
  scene.add(grid);

  /* ---------- information board on the hangar: retro split-flap style ---------- */
  const boardTex = canvasTex(1600, 600, () => {});
  function drawBoard() {
    const c = boardTex.image, x = c.getContext('2d'), W = c.width, H = c.height;
    x.textBaseline = 'middle'; x.textAlign = 'left';
    const bg = x.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#2a3a4c'); bg.addColorStop(1, '#1b2735'); x.fillStyle = bg; x.fillRect(0, 0, W, H);
    x.strokeStyle = '#0f1620'; x.lineWidth = 10; x.strokeRect(5, 5, W - 10, H - 10);
    // header: yellow pictogram, title, sub-labels
    x.fillStyle = '#f4c20d'; x.fillRect(40, 26, 100, 100);
    x.fillStyle = '#1b2735'; x.beginPath(); x.moveTo(62, 92); x.lineTo(118, 62); x.lineTo(124, 70); x.lineTo(76, 96); x.closePath(); x.fill(); x.fillRect(64, 104, 56, 6);
    x.beginPath(); x.moveTo(90, 74); x.lineTo(80, 50); x.lineTo(88, 48); x.lineTo(104, 68); x.fill();
    x.fillStyle = '#ffffff'; x.font = '700 64px Inter, Arial, sans-serif'; x.fillText('Information', 166, 58);
    x.fillStyle = '#f4c20d'; x.font = '700 40px Inter, Arial, sans-serif'; x.fillText('STR · Stuttgart Airport', 168, 108);
    const cols = [[34, 13, 'Category'], [432, 26, 'Detail'], [1180, 12, 'Remarks']], cw = 28;
    x.font = '600 26px Inter, Arial, sans-serif'; x.fillStyle = '#ffffff'; cols.forEach(([cx, , t]) => x.fillText(t, cx, 168)); x.fillStyle = '#f4c20d'; cols.forEach(([cx, , t]) => x.fillText(t === 'Category' ? 'Kategorie' : t === 'Detail' ? 'Angabe' : 'Bemerkung', cx + x.measureText(t).width + 16, 168));
    const rows = [['BASED IN', 'STUTTGART, GERMANY', 'ON SCHEDULE'], ['RELOCATION', 'GERMANY, UK, AND EUROPE', 'BOARDING'], ['RIGHT TO WORK', 'GERMANY, UK, AND INDONESIA', 'CHECKED IN']];
    rows.forEach((r, i) => {
      const y = 260 + i * 112;
      cols.forEach(([cx, n], j) => {
        for (let q = 0; q < n; q++) {
          const X = cx + q * cw; x.fillStyle = '#0b0f14'; x.fillRect(X, y - 40, cw - 4, 80);
          x.fillStyle = 'rgba(255,255,255,.05)'; x.fillRect(X, y - 40, cw - 4, 40);
          x.fillStyle = '#000'; x.fillRect(X, y - 1, cw - 4, 2);
          const ch = (r[j][q] || ' '); if (ch !== ' ') { x.fillStyle = '#f4c20d'; x.font = '700 42px "Courier New", Courier, monospace'; x.textAlign = 'center'; x.fillText(ch, X + (cw - 4) / 2, y + 3); x.textAlign = 'left'; }
        }
      });
    });
    boardTex.needsUpdate = true;
  }
  drawBoard();
  const boardMat = new T.MeshBasicMaterial({ map: boardTex, transparent: true, opacity: 0, fog: false, toneMapped: false, side: T.DoubleSide, depthTest: false });
  const board = new T.Mesh(new T.PlaneGeometry(60, 22.5), boardMat);
  board.position.set(0, GROUND_Y + 24.5, HZ - 2);
  board.rotation.x = -0.42;
  board.renderOrder = 5;
  board.visible = false; scene.add(board);   // kept only as the anchor: the board itself is crisp HTML, projected onto this plane
  // the board is real HTML text laid onto the 3D plane with a perspective transform, so it stays sharp at any resolution
  const fids = document.createElement('div'); fids.id = 'fids'; fids.setAttribute('aria-label', 'Information board');
  { const rows = [['BASED IN', 'STUTTGART, GERMANY', 'ON SCHEDULE'], ['RELOCATION', 'GERMANY, UK, AND EUROPE', 'BOARDING'], ['RIGHT TO WORK', 'GERMANY, UK, AND INDONESIA', 'CHECKED IN']], n = [13, 26, 12];
    const cells = (t, k) => '<span class="cl">' + Array.from({ length: k }, (_, i) => `<i>${(t[i] || ' ').replace(' ', '&nbsp;')}</i>`).join('') + '</span>';
    fids.innerHTML = `<div class="hd"><span class="pic"><svg viewBox="0 0 24 24"><path d="M2.5 19h19v1.4h-19zM3.6 15.2l1.1-.7 2.4 1.1 3.4-2-4.8-4.5 1.6-1 6.9 3.2 4-2.3c1-.6 2.1-.4 2.5.4.4.7 0 1.7-1 2.2L7.4 17.9z"/></svg></span><b>Information</b></div>`
      + `<div class="ch"><span><em>Kategorie</em>Category</span><span><em>Angabe</em>Detail</span><span><em>Bemerkung</em>Remarks</span></div>`
      + rows.map(r => `<div class="rw">${r.map((t, j) => cells(t, n[j])).join('')}</div>`).join(''); }
  cv.after(fids);
  const FW = 1800, FH = 600, corners = [V(-32, 10.67, 0), V(32, 10.67, 0), V(32, -10.67, 0), V(-32, -10.67, 0)];
  function placeBoard(op) {
    fids.style.opacity = op; fids.style.visibility = op < 0.01 ? 'hidden' : 'visible'; { const hn = document.getElementById('hint'); if (hn) hn.style.opacity = op > 0.95 ? 1 : 0; } if (op < 0.01) return;
    board.updateMatrixWorld(); const q = corners.map(c => { const v = c.clone().applyMatrix4(board.matrixWorld).project(cam); return [(v.x + 1) / 2 * W, (1 - v.y) / 2 * H]; });
    const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
    const ax = ((x1 - x0) + (x2 - x3)) / 2 / FW, ay = ((y1 - y0) + (y2 - y3)) / 2 / FW, bx = ((x3 - x0) + (x2 - x1)) / 2 / FH, by = ((y3 - y0) + (y2 - y1)) / 2 / FH;
    const cx = (x0 + x1 + x2 + x3) / 4, cy = (y0 + y1 + y2 + y3) / 4;
    fids.style.transform = `matrix(${ax},${ay},${bx},${by},${cx - ax * FW / 2 - bx * FH / 2},${cy - ay * FW / 2 - by * FH / 2})`;
  }

  /* ---------- labels ---------- */
  const TAGS = [
    { obj: nose, p: [0, -6.1, -0.85], ph: 'p', grp: 'cockpit', href: '#p-thesis', b: 'Airbus Defence and Space GmbH', sh: 'Airbus DS', s: "Internship and Master's Thesis · Human Factors Engineering", o: [-1, -1] },
    { obj: cabin, p: [0, 0.6, -0.95], ph: 'p', grp: 'cabin', href: '#p-sisal', b: 'Safran Challenge, Paris', sh: 'Safran', s: 'Winner · Make Your Flight Sustainable Challenge', o: [0.1, -1.3] },
    { obj: fin, p: [0.1, 3.2, -1.6], ph: 'p', grp: 'tail', href: '#experience', b: 'Mubea Aerostructures GmbH', sh: 'Mubea', s: 'Working Student · Configuration Management', o: [1, -1] },
    { obj: wings[0], p: [7.3, 0.2, 4.4], ph: 'p', grp: 'wing', href: '#p-dbf', b: 'UAV Teams (TUM and UI)', sh: 'UAV Teams', s: 'Aerodynamics and Winglets', o: [1.1, 0.4] },
    { id: 'heli', w: [HELI.x, Y + 2.5, HELI.z], ph: 'a', href: '#experience', b: 'PT Pertamina Hulu Energi', sh: 'Pertamina', s: 'Engineering Intern · Engine Maintenance', o: [0.6, -0.9] },
    { id: 'uas', w: [38, Y + 1.7, 13], ph: 'a', href: '#p-cert', b: 'Unmanned Helicopter Certification', sh: 'UAS Certification', s: 'Independent Project', o: [0.6, 0.6] },
    { id: 'h2', w: [17, Y + 4.2, 17], ph: 'a', href: '#p-dlr', b: 'German Aerospace Center (DLR)', sh: 'DLR', s: 'Student Researcher · Sustainable Aviation Fuel', o: [-0.3, 0.9] },
    { id: 'airport', w: [76, Y + 8, -30], ph: 'a', href: '#p-airport', b: 'Airport Intelligence Platform', sh: 'Airport Challenge', s: 'Airport Innovation Challenge, Doha', o: [-0.3, -0.9] },
    { id: 'ats', w: [44, Y + 11, -44], ph: 'a', href: '#g-ats', b: 'Air Transport Scenario 2035+', sh: 'Air Transport 2035+', s: 'With Airbus Operations · Accessibility Scenarios', o: [0.4, 0.8] },
    { id: 'ui', w: [UI.x, Y + 30, UI.z], ph: 'a', href: '#education', b: 'University of Indonesia', sh: 'UI', s: 'B.Eng. Mechanical Engineering · Most Outstanding Student #1', o: [0.4, -0.6] },
    { id: 'hyper', w: [-45, Y + 2.4, -23.5], ph: 'a', href: '#p-hyperloop', b: 'UI Hyperloop Team', sh: 'UI Hyperloop Team', s: 'Co-Team Lead', o: [-0.5, 0.7] },
    { id: 'wind', w: [-70, Y + 10, -36], ph: 'a', href: '#p-wind', b: 'Wind Turbine Start-up', sh: 'Start-up', s: 'Founder · Dual-Mode Wind and Solar Generator', o: [-0.4, -0.8] },
    { id: 'tum', w: [-55, Y + 18.6, 0], ph: 'a', href: '#education', b: 'Technical University of Munich', sh: 'TUM', s: 'M.Sc. Aerospace Engineering', o: [-0.6, -0.5] },
    { id: 'tufast', w: [-31, Y + 3, 4.5], ph: 'a', href: '#p-fork', b: 'TUfast Moto Electric', sh: 'TUfast Moto Electric', s: 'Front Fork Foot Design', o: [0.4, 0.9] },
    { id: 'twente', w: [-44, Y + 17, 24], ph: 'a', href: '#g-gis1', b: 'University of Twente', sh: 'Twente', s: 'Exchange Semester · Geo-Information Systems', o: [-0.6, 0.6] },
    { id: 'mun', w: [57, Y + 11.4, 8], ph: 'a', href: '#g-mun', b: 'Indonesia Model United Nations', sh: 'Model UN', s: 'Secretary-General', o: [0.5, 0.7] },
    { id: 'hobby', w: [0, Y + 8, -200], ph: 'a', href: '#contact', b: 'Hobbies', sh: 'Hobbies', s: 'Aircraft Spotting · Hiking · Snowboarding', o: [0, 0.2] }
  ];
  // keep only links that exist on the page; fall back to the projects section
  TAGS.forEach(t => { if (!document.querySelector(t.href)) t.href = document.querySelector('#projects') ? '#projects' : '#top'; });
  const NS = 'http://www.w3.org/2000/svg';
  let hl = null, hlA = null, sizesDirty = true;
  TAGS.forEach(t => {
    const a = document.createElement('a'); a.className = 'tg ' + t.ph; a.href = t.href;
    const b = document.createElement('b'), lg = document.createElement('span'), sh = document.createElement('span');
    lg.className = 'lg'; lg.textContent = t.b; sh.className = 'sh'; sh.textContent = t.sh; b.append(lg, sh);
    const s = document.createElement('small'); s.textContent = t.s; a.append(b, s);
    const d = document.createElement('i'); d.className = 'dot ' + t.ph;
    tagsEl.append(d, a);
    const ln = document.createElementNS(NS, 'line'); ln.setAttribute('class', t.ph); wires.append(ln);
    t.el = a; t.dot = d; t.ln = ln; t.v = new T.Vector3(...(t.p || t.w));
    const on = () => { if (t.grp) hl = t.grp; else hlA = t.id; a.classList.add('on'); sizesDirty = true; apply(); };
    const off = () => { if (t.grp) hl = null; else hlA = null; a.classList.remove('on'); sizesDirty = true; apply(); };
    a.addEventListener('click', e => { if (fly(t)) e.preventDefault(); });
    a.addEventListener('mouseenter', on); a.addEventListener('mouseleave', off); a.addEventListener('focus', on); a.addEventListener('blur', off);
  });

  // clicking a label flies the view towards it, then opens that project or picture in place (the intro stays where it is)
  const zoomer = document.getElementById('zoomer'), hint = document.getElementById('hint');
  function fly(t) {
    if (!/^#[pg]-/.test(t.href) || !window.openDeep) return false;
    const r = t.dot.getBoundingClientRect(), b = intro.querySelector('.pin').getBoundingClientRect();
    zoomer.style.transformOrigin = `${r.left + r.width / 2 - b.left}px ${r.top + r.height / 2 - b.top}px`;
    zoomer.classList.add('fly'); zoomer.style.transform = 'scale(2.2)';
    setTimeout(() => window.openDeep(t.href), 650);
    return true;
  }
  const land = () => { zoomer.style.transform = ''; zoomer.classList.remove('fly'); };
  ['pd', 'lb'].forEach(id => { const d = document.getElementById(id); if (d) d.addEventListener('close', land); });
  // hover the plane or a drawing -> light it up together with its label; click -> go to that section
  const ray = new T.Raycaster(), mp = new T.Vector2();
  let hoverKey = null;
  intro.addEventListener('pointermove', e => {
    if (e.pointerType === 'touch' || (e.target.closest && e.target.closest('.tg'))) return;
    const r = cv.getBoundingClientRect(); mp.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); ray.setFromCamera(mp, cam);
    let key = null;
    if (S.blue > 0.6 && S.shrink < 0.3) { const hit = ray.intersectObjects(pickables, false)[0]; if (hit) key = 'p:' + hit.object.userData.grp; }
    else if (S.air > 0.85) { const hit = ray.intersectObjects(solids.filter(m => m.visible), false)[0]; if (hit) key = 'a:' + hit.object.userData.id; }
    if (key === hoverKey) return; hoverKey = key;
    hl = key && key[0] === 'p' ? key.slice(2) : null; hlA = key && key[0] === 'a' ? key.slice(2) : null;
    TAGS.forEach(t => t.el.classList.toggle('on', !!key && (t.grp ? t.grp === hl : t.id === hlA)));
    sizesDirty = true; cv.style.cursor = key ? 'pointer' : ''; apply();
  });
  intro.addEventListener('click', e => { if (!hoverKey || (e.target.closest && e.target.closest('a,button'))) return; const t = TAGS.find(t => t.grp ? 'p:' + t.grp === hoverKey : 'a:' + t.id === hoverKey); if (t && !fly(t)) location.hash = t.href; });


  /* ---------- camera path ---------- */
  const KP = [V(0, 0.62, -6.05), V(0, 0.75, -9.5), V(24, 3.2, 6), V(15, 4.2, -12), V(19, 7.5, 9), V(4, 68, 100)];
  const KL = [V(0, 0.35, -40), V(2, 0.4, -40), V(-2, 1.2, -12), V(0, -0.2, -0.5), V(0, -0.4, 0.5), V(0, -2, -30)];
  const cpos = new T.CatmullRomCurve3(KP, false, 'centripetal'), clook = new T.CatmullRomCurve3(KL, false, 'centripetal');

  /* ---------- chapter 2: the airport erases, my own UAV is drawn, turns real and flies through the clouds ---------- */
  const scene2 = new T.Scene();
  const cam2 = new T.PerspectiveCamera(40, 1, 0.05, 3000);
  const SKY2 = lin('#3f7fcf'), HOR2 = lin('#d9e8f6');
  const sky2U = { top: { value: new T.Color('#2f6fc4') }, bot: { value: new T.Color('#dbe9f7') }, navy: { value: NAVY }, real: { value: 0 }, sd: { value: new T.Vector3(.25, 1, .35).normalize() } };
  scene2.add(new T.Mesh(new T.SphereGeometry(2500, 32, 16), new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, fog: false, uniforms: sky2U,
    vertexShader: 'varying vec3 vp; void main(){ vp = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 bot; uniform vec3 navy; uniform float real; uniform vec3 sd; varying vec3 vp; void main(){ float h = clamp(vp.y*1.6+0.25,0.0,1.0); vec3 c = mix(bot, top, pow(h,0.8)); float g = max(dot(normalize(vp), sd), 0.0); c += vec3(1.0,.93,.78) * (pow(g, 12.0) * .35 + pow(g, 400.0) * 1.2); gl_FragColor = vec4(mix(navy, c, real),1.0); }' })));
  scene2.fog = new T.Fog(HOR2.clone(), 120, 900);
  const hemi2 = new T.HemisphereLight(0xcfe3ff, 0x8a97a6, .7); scene2.add(hemi2);
  const SUND = new T.Vector3(.25, 1, .35).normalize();   // sun high above, a little ahead and to the camera side
  const sun2 = new T.DirectionalLight(0xfff1d6, 3.2); sun2.castShadow = true; scene2.add(sun2); scene2.add(sun2.target);
  sun2.shadow.mapSize.set(small ? 512 : 1024, small ? 512 : 1024); sun2.shadow.bias = -.0006; sun2.shadow.normalBias = .01;
  Object.assign(sun2.shadow.camera, { left: -2.2, right: 2.2, top: 2.2, bottom: -2.2, near: 1, far: 30 });

  // my UAV, from the field photos: neon green high-aspect wing and tail, black pod, tractor propeller, GPS mast, thin tail boom, arched gear
  const uav = new T.Group(); scene2.add(uav);
  const uavMats = [], uavEdges = [];
  const GREEN = lin('#6fdc12'), BLACK = lin('#15181c');
  function uPart(geo, col, o = {}) {
    const mat = new T.MeshStandardMaterial({ color: col, roughness: o.rough ?? .38, metalness: o.metal ?? .05, emissive: o.em ? o.em.clone().multiplyScalar(.25) : new T.Color(0), side: T.DoubleSide, transparent: true, opacity: 0 });
    if (o.raw) mat.toneMapped = false;
    const m = new T.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; uavMats.push(mat);
    const e = new T.LineSegments(new T.EdgesGeometry(geo, o.thr ?? 20), new T.LineBasicMaterial({ color: LINE.clone(), transparent: true, opacity: 0, depthWrite: false }));
    m.add(e); uavEdges.push(e); return m;
  }
  function uPlan(pts, th) { // outline in x (span) / z (chord), extruded to thickness th
    const s = new T.Shape(); pts.forEach((p, i) => i ? s.lineTo(p[0], p[1]) : s.moveTo(p[0], p[1]));
    const g = new T.ExtrudeGeometry(s, { depth: th, bevelEnabled: true, bevelThickness: th * .35, bevelSize: th * .35, bevelSegments: 1, curveSegments: 4 });
    g.rotateX(Math.PI / 2); g.translate(0, th / 2, 0); return g;
  }
  const EM = lin('#0c2200');
  { // wing: straight centre panel, tapered outer panels, a little dihedral
    const half = [[0, .13], [.62, .13], [1.5, .07], [1.5, -.02], [.62, -.11], [0, -.12]];
    [1, -1].forEach(sd => { const w = uPart(uPlan(half.map(p => [p[0] * sd, p[1]]), .022), GREEN, { em: EM, raw: true }); w.rotation.z = sd * .035; w.position.y = .095; uav.add(w); });
  }
  { // pod fuselage, nose forward (+z)
    const pts = []; for (let i = 0; i <= 14; i++) { const u = i / 14, z = -.34 + u * .78; const r = .085 * Math.pow(Math.sin(Math.PI * Math.min(1, u * 1.15 + .05)), .55) * (u > .85 ? 1 - (u - .85) * 2.2 : 1); pts.push(new T.Vector2(Math.max(.004, r), z)); }
    const g = new T.LatheGeometry(pts, 22); g.rotateX(Math.PI / 2); g.rotateX(Math.PI);
    const pod = uPart(g, BLACK, { rough: .5, thr: 35 }); pod.scale.set(1, 1.15, 1); pod.position.y = .02; uav.add(pod);
    const ring = uPart(new T.CylinderGeometry(.052, .06, .05, 20), GREEN, { em: EM, raw: true }); ring.rotation.x = Math.PI / 2; ring.position.set(0, .03, .44); uav.add(ring);
    const hub = uPart(new T.SphereGeometry(.03, 12, 8), BLACK); hub.position.set(0, .03, .48); uav.add(hub);
  }
  const prop = new T.Group(); prop.position.set(0, .03, .49); uav.add(prop);
  [1, -1].forEach(sd => { const b = uPart(new T.BoxGeometry(.03, .2, .008), BLACK); b.position.y = sd * .1; b.rotation.y = sd * .35; prop.add(b); });
  { const mast = uPart(new T.BoxGeometry(.012, .2, .06), BLACK); mast.position.set(0, .22, .02); mast.rotation.x = -.15; uav.add(mast);
    const tip = uPart(new T.BoxGeometry(.008, .01, .07), lin('#e03a1e')); tip.position.set(0, .325, .0); uav.add(tip);
    const boom = uPart(new T.CylinderGeometry(.011, .011, 1.15, 8), BLACK); boom.rotation.x = Math.PI / 2; boom.position.set(0, .0, -.9); uav.add(boom);
    const hs = uPart(uPlan([[-.3, .06], [.3, .06], [.26, -.06], [-.26, -.06]], .012), GREEN, { em: EM, raw: true }); hs.position.set(0, -.01, -1.42); uav.add(hs);
    const vs = uPart(uPlan([[0, .09], [.2, .05], [.22, -.02], [0, -.08]], .012), GREEN, { em: EM, raw: true }); vs.rotation.z = Math.PI / 2; vs.position.set(-.006, 0, -1.43); uav.add(vs);
    [1, -1].forEach(sd => { const arc = uPart(new T.TorusGeometry(.13, .008, 6, 18, Math.PI), BLACK); arc.rotation.y = Math.PI / 2; arc.rotation.z = Math.PI; arc.position.set(sd * .07, -.02, .12); uav.add(arc); });
  }
  uav.rotation.y = Math.PI / 2;   // nose along +x, the direction of flight
  const uavDraw = uavEdges.map(e => ({ g: e.geometry, n: e.geometry.attributes.position.count }));

  // the big airliner to catch up with: a clone of the realistic A380 (generic livery, gear up)
  const liner = acFly; liner.scale.setScalar(2.6); liner.rotation.y = Math.PI / 2; scene2.add(liner);

  // clouds: cumulus heaps built from many puffs; each puff is shaded as if lit from above, and tinted darker towards the flat base
  const cloudTex = [0, 1, 2].map(k => canvasTex(256, 256, (c, w, h) => {
    for (let i = 0; i < 7; i++) { const x = w * (.3 + Math.random() * .4), y = h * (.38 + Math.random() * .26), r = w * (.16 + Math.random() * .12);
      const gr = c.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.55, 'rgba(255,255,255,.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = gr; c.fillRect(0, 0, w, h); }
    c.globalCompositeOperation = 'source-atop';   // light from above: bright crown, shaded underside
    const sh = c.createLinearGradient(w * .4, h * .12, w * .6, h * .88); sh.addColorStop(0, 'rgba(255,252,244,1)'); sh.addColorStop(.45, 'rgba(236,241,248,1)'); sh.addColorStop(1, 'rgba(150,166,188,1)'); c.fillStyle = sh; c.fillRect(0, 0, w, h);
  }));
  const clouds = [], cloudG = new T.Group(); scene2.add(cloudG);
  const RL = 260;   // route length flown through the clouds
  const cTop = new T.Color(1, 1, 1), cBase = lin('#9aa9bd'), cTmp = new T.Color();
  function puff(x, y, z, s, op, hf) {
    const m = new T.SpriteMaterial({ map: cloudTex[Math.floor(Math.random() * 3)], transparent: true, opacity: 0, depthWrite: false, fog: true, color: cTmp.copy(cBase).lerp(cTop, Math.pow(hf, .6)).clone() });
    m.rotation = rnd(-.25, .25); m.userData.max = op; const sp = new T.Sprite(m); sp.position.set(x, y, z); sp.scale.set(s * 1.25, s, 1); cloudG.add(sp); clouds.push(sp);
  }
  function heap(x, y, z, w, ht, n, op = .95) {   // one cumulus: flat base at y, dome of height ht, width w
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()), hf = Math.random() * (1 - r * r * .85);
      puff(x + Math.cos(a) * r * w, y + hf * ht, z + Math.sin(a) * r * w * .7, w * rnd(.6, .95) * (1 - hf * .35), op, hf);
    }
  }
  const nH = small ? .6 : 1;
  for (let i = 0; i < 46 * nH; i++) heap(rnd(-60, RL + 300), rnd(-30, -24), rnd(-200, 40), rnd(14, 30), rnd(6, 12), 9);          // cumulus tops forming the layer below
  for (let i = 0; i < 24 * nH; i++) heap(rnd(-20, RL + 220), rnd(-14, -4), rnd(-110, -16), rnd(7, 16), rnd(8, 18), 12);           // towering heaps beside the route
  for (let i = 0; i < 10 * nH; i++) heap(rnd(20, RL), rnd(-5, -2), rnd(6, 16), rnd(3, 6), rnd(3, 6), 7, .9);                       // small heaps below and in front for parallax
  for (let i = 0; i < 12; i++) puff(rnd(10, RL), rnd(-1.2, 2.2), rnd(1.8, 5), rnd(2, 4), rnd(.22, .4), .9);                         // thin wisps the camera passes through

  // achievements placed in the clouds along the route (click opens the picture or project)
  const ACH = [
    ['Winner', 'Safran "Make Your Flight Sustainable Challenge"', 'Paris · 2023', '#p-sisal'],
    ['1st', "Rector's Award: Most Outstanding Student", 'University of Indonesia · 2022', '#g-rector'],
    ['Honorable Mention', "Ministry's Award: Most Outstanding Student of Indonesia", 'Ministry of Education · 2022', '#g-pilmapres'],
    ['13 Awards', 'At 3 International Exhibitions', 'Hybrid Wind Turbine · 2022 to 2023', '#p-wind'],
    ['Third Prize', 'ASEAN-Korea Youth Bridging Program', 'Seoul · 2022', '#g-akys'],
    ['Top 3', 'Innovation Visionaries', 'AUA Youth Forum, UAE · 2023', '#g-aua'],
    ['Flown', 'Design, Build, and Fly a UAV', 'TUM · 2025', '#p-dbf']
  ];
  const skyEl = document.createElement('div'); skyEl.id = 'skyl'; intro.querySelector('#zoomer').appendChild(skyEl);
  const ACHS = ACH.map((a, i) => {
    const el = document.createElement('a'); el.className = 'ach'; el.href = a[3];
    el.innerHTML = `<em>${a[0]}</em><b>${a[1]}</b><small>${a[2]}</small>`;
    el.addEventListener('click', e => { if (window.openDeep) { e.preventDefault(); window.openDeep(a[3]); } });
    skyEl.appendChild(el);
    const x = 26 + i * (RL - 40) / (ACH.length - 1), side = i % 2 ? 1 : -1;
    return { el, p: V(x, side > 0 ? 3.2 : -1.4, -4.5 - (i % 3) * 1.2), w: 0, h: 0 };
  });
  const skyCap = document.createElement('p'); skyCap.className = 'cap c3'; skyCap.innerHTML = 'Then I Built One Myself.<small>Our UAV, Design, Build, and Fly · TUM</small>'; intro.querySelector('.pin').appendChild(skyCap);
  const endCap = document.createElement('div'); endCap.className = 'cap c4'; endCap.innerHTML = '<b>Small Wings. Big Goals.</b><span>Always catching up with something bigger.</span>'; intro.querySelector('.pin').appendChild(endCap);

  const u = new T.Vector3(), lp = new T.Vector3(), cp2 = new T.Vector3(), lk2 = new T.Vector3(), tmp2 = new T.Vector3();
  let spinT = 0;
  function sky2(St, now) {   // set up chapter 2 for the current scroll state; returns true when it should be rendered
    const dr = ease(St.udraw), re = ease(St.ureal), fl = St.fly, ca = ease(St.catch);
    sky2U.real.value = re;
    scene2.fog.color.copy(NAVYL).lerp(HOR2, re); scene2.fog.near = 120 + 400 * (1 - re);
    uavMats.forEach(m => { m.opacity = re; m.transparent = re < .999; m.depthWrite = re > .5; });
    uavEdges.forEach((e, i) => { e.material.opacity = (1 - re) * (dr > 0 ? 1 : 0); uavDraw[i].g.setDrawRange(0, Math.floor(uavDraw[i].n * dr / 2) * 2); e.visible = re < .999; });
    clouds.forEach(c => { c.material.opacity = c.material.userData.max * seg(St.ureal, .4, 1); });
    liner.visible = ca > 0 || fl > .7;
    // route: fly through the clouds, then close in on the airliner
    const x = RL * ease(fl) + 70 * ca;
    const t = now * .001;
    u.set(x, Math.sin(t * .7) * .06 * re, 0);
    uav.position.copy(u);
    sun2.target.position.copy(u); sun2.position.copy(u).addScaledVector(SUND, 12);
    uav.rotation.set(Math.sin(t * .5) * .08 * re + .12 * Math.sin(fl * 9) * re * (1 - ca), Math.PI / 2, Math.sin(t * .9) * .03 * re);
    spinT += .9; prop.rotation.z = re > .2 ? spinT : .3;
    lp.set(RL + 150, 15, 30);   // the airliner, far ahead and higher
    liner.position.copy(lp).add(tmp2.set(14 * ca, 0, 0));
    // camera: side profile while drawing, rear three-quarter chase in the clouds, then low behind looking up at the airliner
    const a = ease(seg(St.ureal, .2, 1) * (1 - ca) + ca);
    cp2.set(.2, .25, 4.2).lerp(tmp2.set(-5.5, 1.3, 5.8), ease(seg(fl, 0, .12)));
    cp2.lerp(tmp2.set(-5, 0.5, 0.6), ca); cp2.add(u);
    lk2.set(0, .05, 0).lerp(portrait ? tmp2.set(2.2, 0, -.4) : tmp2.set(6, 0, -1), ease(seg(fl, 0, .12))).add(u);
    lk2.lerp(tmp2.copy(liner.position).multiplyScalar(.2).add(u.clone().multiplyScalar(.8)), ca);
    if (portrait) cp2.sub(lk2).multiplyScalar(1.5).add(lk2);
    cam2.position.copy(cp2); cam2.lookAt(lk2);
    return a >= 0;
  }
  function skyLabels(St, W, H) {
    const on = St.udraw > 0.001 || St.fly > 0;
    skyEl.style.visibility = on ? 'visible' : 'hidden';
    intro.style.setProperty('--b3', Math.min(seg(St.udraw, .15, .5), 1 - seg(St.fly, 0, .08)));
    intro.style.setProperty('--b4', seg(St.catch, .55, .95));
    if (!on) return;
    const x = RL * ease(St.fly) + 70 * ease(St.catch);
    ACHS.forEach(c => {
      const d = c.p.x - x, op = seg(St.ureal, .8, 1) * seg(d, 4, 9) * (1 - seg(d, 30, 44)) * (1 - seg(St.catch, 0, .3));
      if (op <= 0.01) { c.el.style.opacity = 0; c.el.style.pointerEvents = 'none'; return; }
      if (!c.w) { c.w = c.el.offsetWidth; c.h = c.el.offsetHeight; }
      tmp2.copy(c.p).project(cam2);
      if (tmp2.z > 1) { c.el.style.opacity = 0; return; }
      const px = clamp((tmp2.x * .5 + .5) * W, c.w / 2 + 12, W - c.w / 2 - 12), py = clamp((-tmp2.y * .5 + .5) * H, c.h / 2 + 50, H - c.h / 2 - 60);
      const sc = clamp(1.25 - d / 50, .72, 1.1);
      const qy = portrait ? Math.min(py, H * .36) : py;
      c.el.style.transform = `translate(${px - c.w / 2}px,${qy - c.h / 2}px) scale(${sc})`; c.el.style.opacity = op; c.el.style.pointerEvents = op > .6 ? 'auto' : 'none';
    });
  }

  /* ---------- state ---------- */
  const S = { zoom: 1, photo: 1, cam: 0, blue: 0, shrink: 0, air: 0, boards: 0, erase: 0, udraw: 0, ureal: 0, fly: 0, catch: 0 };

  let W = 1, H = 1, portrait = false;
  const tv = new T.Vector3(), la = new T.Vector3();

  let pending = false;
  function apply() { if (!pending) { pending = true; requestAnimationFrame(() => { pending = false; update(); }); } }
  let sharp = false, settleT = 0, lastKey = '';
  const sharpen = () => { sharp = true; R.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); R.setSize(W, H, false); render(); };
  function update() {
    const key = [S.zoom, S.photo, S.cam, S.blue, S.shrink, S.air, S.boards, S.erase, S.udraw, S.ureal, S.fly, S.catch].map(v => v.toFixed(4)).join();
    if (key !== lastKey) { lastKey = key; if (sharp) { sharp = false; R.setPixelRatio(pr() * scaleR); R.setSize(W, H, false); } clearTimeout(settleT); settleT = setTimeout(sharpen, 220); }
    const b = ease(S.blue), er = ease(S.erase);
    cpos.getPoint(S.cam, cam.position); clook.getPoint(S.cam, la);
    if (portrait) { const back = la.clone().sub(cam.position).multiplyScalar(-0.35 * seg(S.cam, 0.35, 1)); cam.position.add(back); }
    cam.lookAt(la);
    parts.forEach(p => {
      const lit = hl && p.grp === hl && b > 0.5;
      p.mat.color.copy(p.base).lerp(lit ? ORANGEL : BLUEL, b);
      p.mat.transparent = b > 0.001; p.mat.opacity = lit ? 0.55 : 1 - 0.86 * b; p.mat.depthWrite = b < 0.5;
      p.mat.envMapIntensity = 0.4 * (1 - b);
      p.mat.metalness = p.metal * (1 - b);
      if (p.edge) { p.edge.opacity = b * (1 - er); p.edge.color.copy(lit ? ORANGE : LINE); }
    });
    structMats.forEach(m => { m.opacity = m.userData.max * seg(S.blue, 0.45, 1) * (1 - er); });
    scene.background.copy(SKY).lerp(NAVY, b);
    scene.fog.color.copy(SKYL).lerp(NAVYL, b);
    scene.fog.near = 60 + 220 * b; scene.fog.far = 420 + 400 * b;
    skyU.fade.value = b;
    realMats.forEach(m => { m.opacity = (m.userData.max ?? 1) * (1 - b); });
    occluders.forEach(o => { o.visible = b > 0.35; });
    intro.style.setProperty('--vg', (1 - b) * (1 - S.photo));
    real.visible = b < 0.999;
    grid.material.opacity = 0.5 * b * (1 - er);
    sun.intensity = 2.3 * (1 - b) + 0.3; hemi.intensity = 1.0 + 0.4 * b;
    R.toneMappingExposure = 0.78 + 0.47 * b;
    const s = 1 - 0.35 * ease(S.shrink);
    ac.scale.setScalar(s); ac.position.set(0, GROUND_Y * (1 - s), 0);
    const n = draws.length;
    
    draws.forEach((d, i) => { const st = i / n * 0.6, k = seg(S.air, st, st + 0.4) * (1 - seg(S.erase, (n - 1 - i) / n * 0.6, (n - 1 - i) / n * 0.6 + 0.4)); d.l.visible = k > 0; d.g.setDrawRange(0, Math.floor(d.n * k / 2) * 2); d.occ.forEach(o => { o.visible = k > 0; }); d.l.material.color.copy(d.id && d.id === hlA ? ORANGE : d.base); });
    boardMat.opacity = ease(S.boards) * (1 - er);
    photo.style.opacity = S.photo; photo.style.visibility = S.photo < 0.01 ? 'hidden' : 'visible';
    photo.firstElementChild.style.transform = `scale(${S.zoom})`;
    intro.style.setProperty('--b0', 1 - seg(S.zoom, 1, 1.5));
    intro.style.setProperty('--b1', Math.min(seg(S.cam, 0.05, 0.15), 1 - seg(S.blue, 0.05, 0.3)));
    intro.style.setProperty('--b2', Math.min(seg(S.blue, 0.45, 0.85), 1 - seg(S.shrink, 0, 0.3)));
    render();
  }

  let looping = false;
  function loop(on) { if (on && !looping && !document.hidden) { looping = true; requestAnimationFrame(function f() { if (!(S.erase > 0.999) || S.catch >= 1 && S.fly >= 1 && intro.getBoundingClientRect().bottom < 0) { looping = false; return; } render(); requestAnimationFrame(f); }); } }
  let shadowsDone = false;
  let lastR = 0, ema = 16, scaleR = 1;
  function render() {
    const ch2 = S.erase > 0.999;
    placeBoard(ease(S.boards) * (1 - ease(S.erase)));
    const now = performance.now(), dt = now - lastR; lastR = now;
    if (dt < 100 && !sharp) { ema = ema * 0.85 + dt * 0.15; if (ema > 21 && scaleR > 0.72) { scaleR *= 0.85; ema = 16; R.setPixelRatio(pr() * scaleR); R.setSize(W, H, false); } }
    if (!shadowsDone) { R.shadowMap.needsUpdate = true; shadowsDone = true; }
    if (ch2) { sky2(S, now); R.shadowMap.needsUpdate = true; R.render(scene2, cam2); shadowsDone = false; } else R.render(scene, cam);
    skyLabels(S, W, H); loop(ch2);
    const fadeE = 1 - seg(S.erase, 0, 0.35), showP = seg(S.blue, 0.55, 0.9) * fadeE, showA = seg(S.air, 0.7, 1) * fadeE, compact = portrait || S.shrink > 0.5;
    if (intro.classList.contains('compact') !== compact) { intro.classList.toggle('compact', compact); sizesDirty = true; }
    if (sizesDirty) { TAGS.forEach(t => { t.ew = t.el.offsetWidth; t.eh = t.el.offsetHeight; }); sizesDirty = false; }
    const k = portrait ? 0.5 : (compact ? 0.7 : 1);
    TAGS.forEach(t => {
      const op = t.ph === 'p' ? showP : showA;
      if (op <= 0) { t.el.style.opacity = 0; t.el.style.pointerEvents = 'none'; t.dot.style.opacity = 0; t.ln.style.opacity = 0; return; }
      if (t.obj) { t.obj.updateMatrixWorld(); tv.copy(t.v); t.obj.localToWorld(tv); } else tv.copy(t.v);
      tv.project(cam);
      const x = (tv.x * .5 + .5) * W, y = (-tv.y * .5 + .5) * H;
      const ew = t.ew, eh = t.eh;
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
    R.setPixelRatio(pr() * scaleR); R.setSize(W, H, false); shadowsDone = false; sizesDirty = true;
    cam.aspect = W / H;
    cam.fov = portrait ? Math.min(72, 40 / Math.max(cam.aspect, 0.45) * 0.8) : 42;
    cam.updateProjectionMatrix();
    cam2.aspect = W / H; cam2.fov = portrait ? 62 : 40; cam2.updateProjectionMatrix();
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
    const tl = gsap.timeline({ defaults: { ease: 'none' }, onUpdate: apply, scrollTrigger: { trigger: intro, start: 'top top', end: () => '+=' + Math.round(innerHeight * 14), scrub: 0.6, pin: '.pin', anticipatePin: 1, invalidateOnRefresh: true } });
    tl.to(S, { zoom: 2.8, duration: 1.3, ease: 'power2.in' }, 0)
      .to(S, { photo: 0, duration: 0.55 }, 0.75)
      .to(S, { cam: 0.6, duration: 3.1, ease: 'power1.inOut' }, 0.8)
      .to(S, { blue: 1, duration: 1.1 }, 3.3)
      .to(S, { cam: 1, duration: 1.8, ease: 'power1.inOut' }, 5.4)
      .to(S, { shrink: 1, duration: 1.4 }, 5.5)
      .to(S, { air: 1, duration: 2.0 }, 5.9)
      .to(S, { boards: 1, duration: 0.6 }, 7.6)
      .to({}, { duration: 1.0 }, 8.2)
      .to(S, { erase: 1, duration: 1.2 }, 9.2)
      .to(S, { udraw: 1, duration: 1.1 }, 10.4)
      .to(S, { ureal: 1, duration: 1.0 }, 11.5)
      .to(S, { fly: 1, duration: 4.6, ease: 'none' }, 12.3)
      .to(S, { catch: 1, duration: 1.8, ease: 'power1.inOut' }, 16.9)
      .to({}, { duration: 0.7 }, 18.7);
    addEventListener('resize', size);
    size();
  }
  intro.classList.add('ready');
  navCheck();
  if (document.fonts) document.fonts.ready.then(() => { drawBoard(); render(); });
})();
