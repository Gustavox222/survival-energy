/* Survival Energy · favela 3D do hero (three.js r187).
   Cenário: models/favela.glb + models/favela.json, gerados no Blender por 3d/favela.py.
   Dois modos: vitrine (a câmera passeia sobre o morro) e tour (4 paradas: rua, escadaria, beco, laje).
   Conversa com o resto da página por eventos: "se:piece" (abrir peça ou cartaz) e "se:tour" (entrou/saiu).
   Compilar: ver o comentário no topo de 3d/favela.py. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

const VERSION = '20261207d';   // the model's ?v= (favela.glb and favela.json): change it only when they change
const root = document.documentElement;
// the stage is the hero <section>: it holds the poster (picture.hero__poster) and the canvas, both background
// layers, one shown at a time: the canvas stays hidden until the first frame is drawn, then the poster hides
const stage = document.querySelector('[data-stage]');
if (stage) init();

function init() {
  const canvas = stage.querySelector('[data-canvas]');
  const poster = stage.querySelector('.hero__poster');
  // what the picture is sized to: the canvas once shown (fixed over the screen in the tour), the hero before
  const box = () => (canvas.hidden ? stage : canvas);
  const hotLayer = stage.querySelector('[data-hotspots]');
  const loadEl = stage.querySelector('[data-load]');
  const loadPct = stage.querySelector('[data-load-pct]');
  const tourEl = document.querySelector('[data-tour]');
  const panelEl = tourEl ? tourEl.querySelector('.tour__panel') : null;
  const startBtns = [...document.querySelectorAll('[data-tour-start]')];
  const SE = window.SE || {};
  const reduce = root.classList.contains('reduce');
  const DEBUG = /[?&]debug3d/.test(location.search);
  const log = (...a) => { if (DEBUG) console.log('[favela3d]', ...a); };

  // ------------------------------------------------------------ quality tier
  const coarse = matchMedia('(pointer: coarse)').matches;
  const mem = navigator.deviceMemory || 8;
  const cores = navigator.hardwareConcurrency || 8;
  const small = Math.min(screen.width, screen.height) < 600;
  let tier = 'high';
  if (coarse || mem < 8 || cores < 6) tier = 'mid';
  if (coarse && small && (mem <= 4 || cores <= 4)) tier = 'low';
  const TIERS = {
    high: { dpr: 1.75, aa: true, shadow: 2048 },
    mid: { dpr: 1.5, aa: !coarse, shadow: 1024 },
    low: { dpr: 1, aa: false, shadow: 0 }
  };
  let Q = TIERS[tier];

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: Q.aa, powerPreference: 'high-performance', stencil: false });
  } catch (e) {
    return fail('webgl', e);
  }
  const gl = renderer.getContext();
  const dbgExt = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu = dbgExt ? String(gl.getParameter(dbgExt.UNMASKED_RENDERER_WEBGL)) : '';
  const softGL = /swiftshader|llvmpipe|software|basic render/i.test(gpu);   // no GPU: WebGL runs on the CPU
  if (softGL) { tier = 'low'; Q = TIERS.low; }
  log('tier', tier, gpu);
  stage.dataset.three = 'loading';

  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = Q.shadow > 0;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  let maxDpr = Math.min(window.devicePixelRatio || 1, Q.dpr);
  let dpr = maxDpr;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1, 0.25, 2600);

  // ------------------------------------------------------------ sky, fog, light (fim de tarde, sol baixo a oeste)
  const C = (h) => new THREE.Color(h);
  const HORIZON = C('#f1cfa6');
  const skyUniforms = {
    top: { value: C('#4f86cc') }, mid: { value: C('#a9c6e4') }, horizon: { value: HORIZON },
    sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: C('#ffd2a0') }
  };
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyUniforms,
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 horizon; uniform vec3 sunDir; uniform vec3 sunCol; varying vec3 vDir;
      void main(){
        vec3 d = normalize(vDir); float h = d.y;
        vec3 c = mix(horizon, mid, smoothstep(0.0, 0.2, h));
        c = mix(c, top, smoothstep(0.2, 0.8, h));
        c = mix(c, horizon * 0.82, smoothstep(0.0, -0.25, h));
        float s = max(dot(d, sunDir), 0.0);
        c += sunCol * (pow(s, 900.0) * 6.0 + pow(s, 24.0) * 0.45 + pow(s, 4.0) * 0.16);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1200, 32, 16), skyMat);
  sky.renderOrder = -1; sky.frustumCulled = false;
  scene.add(sky);
  scene.fog = new THREE.FogExp2(HORIZON.clone().multiplyScalar(0.9), 0.0029);

  const hemi = new THREE.HemisphereLight(C('#cfe0ff'), C('#7c6650'), 0.85);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(C('#ffcf9c'), 3.1);
  sun.castShadow = Q.shadow > 0;
  if (Q.shadow) {
    sun.shadow.mapSize.set(Q.shadow, Q.shadow);
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.045;
    sun.shadow.camera.near = 1; sun.shadow.camera.far = 420;
  }
  scene.add(sun, sun.target);
  const sunDir = new THREE.Vector3();
  let shadowSpan = 0;
  const shadowFocus = new THREE.Vector3(1e9, 0, 0);
  function aimShadow(focus, span) {
    if (!Q.shadow) return;
    const texel = (2 * span) / Q.shadow;
    const fx = Math.round(focus.x / texel) * texel, fz = Math.round(focus.z / texel) * texel;
    if (span === shadowSpan && Math.abs(fx - shadowFocus.x) < 1e-6 && Math.abs(fz - shadowFocus.z) < 1e-6 && Math.abs(focus.y - shadowFocus.y) < 2) return;
    shadowFocus.set(fx, focus.y, fz);
    if (span !== shadowSpan) {
      const c = sun.shadow.camera;
      c.left = c.bottom = -span; c.right = c.top = span; c.updateProjectionMatrix();
      shadowSpan = span;
    }
    sun.target.position.copy(shadowFocus);
    sun.position.copy(shadowFocus).addScaledVector(sunDir, 160);
    renderer.shadowMap.needsUpdate = true;
  }

  // ------------------------------------------------------------ helpers
  const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  // on tall screens a stop may step back (camP / lookP in favela.json) so its pieces still fit across
  const portraitK = () => clamp((0.9 - camera.aspect) / 0.45, 0, 1);
  function stopPose(s) {
    const c = V(s.cam), l = V(s.look);
    const k = s.camP ? portraitK() : 0;
    if (k > 0) { c.lerp(V(s.camP), k); l.lerp(V(s.lookP || s.look), k); }
    return { c, d: l.sub(c).normalize() };
  }
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const ease = {
    inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
    out: (t) => 1 - Math.pow(1 - t, 3),
    sine: (t) => -(Math.cos(Math.PI * t) - 1) / 2
  };
  let tweens = [];
  function tween(dur, fn, e = ease.inOut) {
    return new Promise((res) => tweens.push({ t: 0, dur: Math.max(0.001, dur), fn, e, res }));
  }
  // a click while the camera is still moving hurries the move along (speed), and leaving the tour drops the move where
  // it is (dropTweens: the camera stays put, the waiting promise settles)
  let speed = 1, speedNow = 1;     // speed: the pace asked for; speedNow eases towards it, so a hurry never jolts
  function dropTweens() { const all = tweens; tweens = []; speed = speedNow = 1; all.forEach((tw) => tw.res()); }
  function stepTweens(dt) {
    if (!tweens.length) { speed = speedNow = 1; return; }
    speedNow += (speed - speedNow) * Math.min(1, dt * 2.5);
    const done = [];
    for (const tw of tweens) {
      tw.t = Math.min(1, tw.t + (dt * speedNow) / tw.dur);
      tw.fn(tw.e(tw.t), tw.t);
      if (tw.t >= 1) done.push(tw);
    }
    if (done.length) { tweens = tweens.filter((tw) => !done.includes(tw)); done.forEach((tw) => tw.res()); }
  }

  // ------------------------------------------------------------ state
  const U = { time: { value: 0 } };
  let D = null;                     // favela.json
  let ready = false, wantTour = false;
  let mode = 'attract';             // attract | fly | stop
  let stopIdx = -1;
  const cam = { pos: new THREE.Vector3(14, 9, 26), dir: new THREE.Vector3(-0.4, 0, -1).normalize() };
  const off = { yaw: 0, pitch: 0, yawT: 0, pitchT: 0 };
  const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), tmp3 = new THREE.Vector3();
  let T = 0, heroP = 0;
  let OV = null;
  const kites = [];
  const hots = [];
  let visible = true, docVisible = !document.hidden, running = false, raf = 0, dirty = true;

  function applyCamera() {
    const yaw = Math.atan2(cam.dir.x, cam.dir.z) + off.yaw;
    const pitch = Math.asin(clamp(cam.dir.y, -1, 1)) + off.pitch;
    const cp = Math.cos(pitch);
    tmp.set(Math.sin(yaw) * cp, Math.sin(pitch), Math.cos(yaw) * cp);
    camera.position.copy(cam.pos);
    camera.lookAt(tmp.add(cam.pos));
    sky.position.copy(cam.pos);
  }
  function lookDir(out) { // current view direction including the drag offsets
    const yaw = Math.atan2(cam.dir.x, cam.dir.z) + off.yaw;
    const pitch = Math.asin(clamp(cam.dir.y, -1, 1)) + off.pitch;
    const cp = Math.cos(pitch);
    return out.set(Math.sin(yaw) * cp, Math.sin(pitch), Math.cos(yaw) * cp);
  }

  // On phones the tour panel covers the bottom of the picture. A lens shift (same scale and direction)
  // moves the picture up so the stop stays framed in the part the panel leaves free: the stops were
  // framed at 390x844, where the panel covers about a quarter of the screen. Hotspots under the panel hide.
  const lens = { c: 0, t: 0, box: null };
  function lensTarget() {
    lens.t = 0; lens.box = null;
    if (!panelEl || !root.classList.contains('is-tour')) return;
    const s = box().getBoundingClientRect(), p = panelEl.getBoundingClientRect();
    if (!p.height) return;
    lens.box = { l: p.left - s.left - 14, r: p.right - s.left + 14, t: p.top - s.top - 14 };
    if (s.width <= 700) lens.t = Math.round(Math.max(0, clamp((s.bottom - p.top) / s.height, 0, 0.7) - 0.26) * s.height * 0.5);
    if (reduce) lens.c = lens.t;
    if (lens.c !== lens.t || reduce) { setLens(); kick(); }
  }
  function setLens() {
    const b = box(), w = b.clientWidth || 1, h = b.clientHeight || 1;
    if (Math.abs(lens.c) < 0.5) camera.clearViewOffset(); else camera.setViewOffset(w, h, 0, lens.c, w, h);
    dirty = true;
  }

  // ------------------------------------------------------------ size
  function fovFor(aspect) {
    // keep about 54° across on narrow screens, without going past 72° vertically
    const h = THREE.MathUtils.degToRad(54);
    const v = 2 * Math.atan(Math.tan(h / 2) / aspect);
    return clamp(THREE.MathUtils.radToDeg(v), 48, 72);
  }
  function resize() {
    const b = box(), w = b.clientWidth || 1, h = b.clientHeight || 1;
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = fovFor(camera.aspect);
    camera.updateProjectionMatrix();
    setLens();
    lensTarget();
  }
  const ro = new ResizeObserver(() => { resize(); if (!running) renderOnce(); });
  ro.observe(stage);
  ro.observe(canvas);
  resize();

  // ------------------------------------------------------------ load
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const net = navigator.connection || {};
  // without a GPU (or on save-data / 2g) the poster stays and the scene loads only when the tour is asked for
  const lazy = softGL || !!net.saveData || /(^|-)2g$/.test(net.effectiveType || '');
  if (lazy) { stage.dataset.three = 'idle'; log(softGL ? 'software webgl' : 'save-data', ': wait for a click'); }
  else whenIdle(load);

  function whenIdle(fn) {
    const go = () => ('requestIdleCallback' in window ? requestIdleCallback(fn, { timeout: 1500 }) : setTimeout(fn, 200));
    if (document.readyState === 'complete') go(); else addEventListener('load', go, { once: true });
  }

  let loading = null;
  function load() {
    if (loading) return loading;
    stage.dataset.three = 'loading';
    loading = Promise.all([
      loader.loadAsync('models/favela.glb?v=' + VERSION, (e) => {
        if (e.total && loadPct) loadPct.textContent = Math.round((e.loaded / e.total) * 100) + '%';
      }),
      fetch('models/favela.json?v=' + VERSION).then((r) => { if (!r.ok) throw new Error('json ' + r.status); return r.json(); })
    ]).then(([gltf, data]) => build(gltf, data)).catch((e) => fail('load', e));
    return loading;
  }

  async function build(gltf, data) {
    D = data;
    sunDir.copy(V(D.sun)).normalize();
    skyUniforms.sunDir.value.copy(sunDir);
    OV = { cam: V(D.overview.cam), look: V(D.overview.look), cam2: V(D.overview.cam2), look2: V(D.overview.look2) };

    const model = gltf.scene;
    const noCast = new Set(['Ground', 'Asphalt', 'Sidewalk', 'Paint', 'City', 'Hills', 'Windows', 'Decals', 'Posters', 'Garments', 'Sign', 'Glow', 'Wire']);
    const noReceive = new Set(['City', 'Hills', 'Glow', 'Sign']);
    const mats = {};
    model.traverse((o) => {
      if (!o.isMesh) return;
      const m = o.material;
      const name = (m.name || o.name || '').replace(/\.\d+$/, '');
      mats[name] = m;
      o.castShadow = !!Q.shadow && !noCast.has(name);
      o.receiveShadow = !!Q.shadow && !noReceive.has(name);
      o.matrixAutoUpdate = false; o.updateMatrix();
    });
    model.updateMatrixWorld(true);
    model.traverse((o) => { o.matrixAutoUpdate = false; });
    const set = (n, f) => { if (mats[n]) f(mats[n]); };
    for (const n of ['Decals', 'Posters', 'Garments']) set(n, (m) => {
      m.transparent = false; m.alphaTest = 0.5; m.depthWrite = true; m.side = THREE.FrontSide;
      m.polygonOffset = n !== 'Garments'; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -4;
    });
    set('Garments', (m) => {
      m.emissive = C('#ffffff'); m.emissiveMap = m.map; m.emissiveIntensity = 0.26;
      if (!reduce) m.onBeforeCompile = (sh) => {
        sh.uniforms.uTime = U.time;
        sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <project_vertex>', `
          vec4 swW = modelMatrix * vec4( transformed, 1.0 );
          #ifdef USE_MAP
            float swH = 1.0 - fract( vMapUv.y * 4.0 );
          #else
            float swH = 0.5;
          #endif
          swH = swH * swH;
          vec3 swA = abs( normalize( mat3( modelMatrix ) * objectNormal ) );
          float swP = swW.x * 1.7 + swW.z * 1.3;
          swW.xyz += swA * swH * ( 0.045 * sin( uTime * 1.9 + swP ) + 0.02 * sin( uTime * 3.3 + swP * 1.7 ) );
          vec4 mvPosition = viewMatrix * swW;
          gl_Position = projectionMatrix * mvPosition;`);
      };
    });
    set('Posters', (m) => { m.emissive = C('#ffffff'); m.emissiveMap = m.map; m.emissiveIntensity = 0.12; });
    set('Windows', (m) => { m.emissiveIntensity = 0.85; m.roughness = 0.3; });
    for (const n of ['Windows', 'Sign']) set(n, (m) => { m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -4; });
    set('Sign', (m) => { m.emissiveIntensity = 1.5; });
    set('Glow', (m) => { m.emissive = C('#ffd9a0'); m.emissiveIntensity = 6; });
    set('Wire', (m) => { m.color = C('#151515'); });
    for (const m of Object.values(mats)) { if (m.map) m.map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); }
    scene.add(model);

    // soft light from the sky for every surface
    const pm = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    envScene.add(new THREE.Mesh(new THREE.SphereGeometry(40, 32, 16), skyMat));
    scene.environment = pm.fromScene(envScene, 0.02).texture;
    scene.environmentIntensity = 0.55;
    pm.dispose();

    // lamps: glow sprites + two real lights (inside the shop, bulb in the beco)
    const glowTex = new THREE.TextureLoader().load('img/3d/glow.png');
    glowTex.colorSpace = THREE.SRGBColorSpace;
    D.lamps.forEach((l, i) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: C(l.c), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.5, fog: true }));
      s.position.copy(V(l.p)); s.scale.setScalar(l.s);
      scene.add(s);
      if (i === 0 || i === D.lamps.length - 1) {
        const p = new THREE.PointLight(C(l.c), i === 0 ? 7 : 4, i === 0 ? 10 : 7, 2);
        p.position.copy(V(l.p));
        scene.add(p);
      }
    });

    // kites (pipas) with their lines
    const kTex = new THREE.TextureLoader().load('img/3d/kites.png');
    kTex.colorSpace = THREE.SRGBColorSpace;
    D.kites.forEach((k, i) => {
      const g = new THREE.PlaneGeometry(1.7, 1.7);
      const c = k.c % 4, cx = c % 2, cy = Math.floor(c / 2);
      const uv = g.attributes.uv;
      for (let j = 0; j < uv.count; j++) uv.setXY(j, (cx + uv.getX(j)) / 2, 1 - (cy + 1 - uv.getY(j)) / 2);
      const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: kTex, alphaTest: 0.5, side: THREE.DoubleSide, fog: true }));
      const base = V(k.p);
      const anchor = base.clone().add(new THREE.Vector3(Math.sin(i * 2.1) * 10, -22 - (i % 3) * 3, 16 + (i % 2) * 8));
      const lineGeo = new THREE.BufferGeometry().setFromPoints(new Array(13).fill(0).map(() => new THREE.Vector3()));
      const line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: C('#2a2a2a'), transparent: true, opacity: 0.55, fog: true }));
      line.frustumCulled = false;
      scene.add(mesh, line);
      kites.push({ mesh, line, base, anchor, ph: i * 1.37 });
    });

    // hotspot buttons
    for (const h of D.hotspots) {
      const info = labelFor(h);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'hot hot--' + h.kind;
      b.setAttribute('aria-label', info.aria);
      const dot = document.createElement('span'); dot.className = 'hot__dot'; dot.setAttribute('aria-hidden', 'true');
      const tag = document.createElement('span'); tag.className = 'hot__tag'; tag.textContent = info.short;
      tag.setAttribute('aria-hidden', 'true');
      b.append(dot, tag);
      b.hidden = true;
      b.addEventListener('click', () => {
        window.dispatchEvent(new CustomEvent('se:piece', { detail: { id: h.id, kind: h.kind, ref: h.ref || null } }));
      });
      hotLayer.append(b);
      hots.push({ ...h, v: V(h.p), el: b, x: -1, y: -1, on: false });
    }

    // first pose, compile, first frame (the canvas is laid out now, still at opacity 0 under the poster)
    canvas.hidden = false;
    resize();
    attractPose(0);
    applyCamera();
    aimShadow(tmp.set(-2, 8, -4), 48);
    try { await renderer.compileAsync(scene, camera); } catch (e) { log('compileAsync', e); }
    renderer.render(scene, camera);
    ready = true;
    showCanvas();
    startBtns.forEach((b) => { b.disabled = false; b.removeAttribute('aria-busy'); });
    if (loadEl) loadEl.hidden = true;
    log('ready', renderer.info.render, renderer.info.memory);
    start();
    if (wantTour) enterTour();
  }

  function labelFor(h) {
    if (h.kind === 'garment') {
      const p = (SE.pieces || {})[h.id] || {};
      const n = p.name || 'Peça Survival';
      return { short: p.short || n, aria: 'Ver peça: ' + n };
    }
    if (h.kind === 'poster') {
      const p = (SE.posters || {})[h.ref] || {};
      const n = p.name || 'Cartaz da campanha';
      return { short: p.short || 'Cartaz', aria: 'Ver cartaz: ' + n };
    }
    const b = (SE.brand || {})[h.id] || {};
    return { short: b.short || 'Survival', aria: 'Sobre: ' + (b.name || 'Survival Energy') };
  }

  // the canvas fades in over the poster; once it is in, the poster leaves (one background layer at a time)
  let posterT = 0;
  function showCanvas() {
    canvas.hidden = false;
    requestAnimationFrame(() => requestAnimationFrame(() => { stage.dataset.three = 'on'; }));
    clearTimeout(posterT);
    posterT = setTimeout(() => { if (stage.dataset.three === 'on' && poster) poster.hidden = true; }, reduce ? 50 : 1100);
  }
  function showPoster() {
    clearTimeout(posterT);
    if (poster) poster.hidden = false;
  }

  function fail(why, e) {
    console.warn('[favela3d] 3D desligado:', why, e || '');
    stage.dataset.three = 'off';
    root.classList.add('no-3d');
    startBtns.forEach((b) => { b.hidden = true; });
    if (loadEl) loadEl.hidden = true;
    showPoster();
    canvas.hidden = true;
    try { stop(); } catch (_) { /* WebGL failed before the render loop existed */ }
  }

  // ------------------------------------------------------------ attract mode (vitrine)
  function attractPose(t) {
    const s = reduce ? 0.35 : Math.sin(t * (2 * Math.PI / 26)) * 0.5 + 0.5;
    cam.pos.lerpVectors(OV.cam, OV.cam2, s);
    tmp2.lerpVectors(OV.look, OV.look2, s);
    cam.dir.subVectors(tmp2, cam.pos).normalize();
    if (!reduce && heroP > 0) {          // scrolling the hero away walks the camera into the street
      const p = ease.sine(clamp(heroP, 0, 1));
      cam.pos.addScaledVector(cam.dir, p * 11);
      cam.pos.y -= p * 2.6;
    }
  }
  function heroProgress() {
    const r = stage.getBoundingClientRect();
    return clamp(-r.top / Math.max(1, r.height), 0, 1);
  }

  // pointer parallax in attract mode; drag-to-look in the tour
  let drag = null;
  stage.addEventListener('pointermove', (e) => {
    if (drag && e.pointerId === drag.id) {
      const k = 0.0042 * (coarse ? 1.35 : 1);
      off.yawT = clamp(off.yawT + (e.clientX - drag.x) * k, -1.45, 1.45);
      off.pitchT = clamp(off.pitchT + (e.clientY - drag.y) * k, -0.55, 0.5);
      drag.x = e.clientX; drag.y = e.clientY; drag.moved = true;
      hideHint();
      kick();
      return;
    }
    if (mode !== 'attract' || coarse || reduce) return;
    const r = stage.getBoundingClientRect();
    off.yawT = -((e.clientX - r.left) / r.width - 0.5) * 0.09;
    off.pitchT = -((e.clientY - r.top) / r.height - 0.5) * 0.05;
  });
  canvas.addEventListener('pointerdown', (e) => {
    if (mode !== 'stop') return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
    try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* ok */ }
    stage.classList.add('is-dragging');
  });
  const endDrag = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    drag = null; stage.classList.remove('is-dragging');
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  stage.addEventListener('pointerleave', () => { if (mode === 'attract') { off.yawT = 0; off.pitchT = 0; } });

  // ------------------------------------------------------------ tour
  const ui = tourEl ? {
    title: tourEl.querySelector('[data-tour-title]'),
    text: tourEl.querySelector('[data-tour-text]'),
    count: tourEl.querySelector('[data-tour-count]'),
    prev: tourEl.querySelector('[data-tour-prev]'),
    next: tourEl.querySelector('[data-tour-next]'),
    exit: tourEl.querySelector('[data-tour-exit]'),
    dots: [...tourEl.querySelectorAll('[data-tour-dot]')],
    hint: tourEl.querySelector('[data-tour-hint]')
  } : null;
  // aim: the stop the tour is at or heading to; queued: a stop asked for while the camera was moving; gen: bumped when
  // the tour is left mid-move, so the move that was running stops there
  let opener = null, busy = false, hintShown = false, aim = -1, queued = null, gen = 0, exiting = false;
  const stopsCopy = SE.stops || [];

  startBtns.forEach((b) => b.addEventListener('click', () => {
    opener = b;
    if (ready) { enterTour(); return; }
    wantTour = true;
    b.setAttribute('aria-busy', 'true');
    if (loadEl) loadEl.hidden = false;
    load();
  }));
  if (ui) {
    ui.next.addEventListener('click', () => go(aim + 1));
    ui.prev.addEventListener('click', () => go(aim - 1));
    ui.exit.addEventListener('click', exitTour);
    ui.dots.forEach((d, i) => d.addEventListener('click', () => go(i)));
  }
  document.addEventListener('keydown', (e) => {
    if (!root.classList.contains('is-tour') || document.querySelector('dialog[open]')) return;
    if (e.key === 'Escape') { e.preventDefault(); exitTour(); }
    else if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); go(aim + 1); }
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); go(aim - 1); }
  });

  function setUi(i) {
    if (!ui) return;
    const s = stopsCopy[i] || {};
    ui.title.textContent = s.title || '';
    ui.text.textContent = s.text || '';
    ui.count.textContent = (i + 1) + ' / ' + D.stops.length;
    ui.prev.disabled = i <= 0;
    ui.next.textContent = i >= D.stops.length - 1 ? 'Sair do tour' : 'Próxima parada';
    ui.dots.forEach((d, j) => { if (j === i) d.setAttribute('aria-current', 'step'); else d.removeAttribute('aria-current'); });
    tourEl.dataset.stop = String(i);
    lensTarget();
  }
  function hideHint() {
    if (ui && ui.hint && !ui.hint.hidden) ui.hint.hidden = true;
  }

  async function enterTour() {
    wantTour = false;
    if (!ready || busy || root.classList.contains('is-tour')) return;
    busy = true;
    const g = gen;
    root.classList.add('is-tour');
    if (tourEl) tourEl.hidden = false;
    window.dispatchEvent(new CustomEvent('se:tour', { detail: { on: true } }));
    resize();
    kick();
    off.yawT = 0; off.pitchT = 0;
    aim = 0;
    setUi(0);
    if (ui) ui.title.focus({ preventScroll: true });
    await flyTo(D.stops[0], reduce ? 0 : 3.2);
    busy = false;
    if (g !== gen) return;               // the tour was left on the way in
    if (queued != null && queued !== 0) { stopIdx = 0; mode = 'stop'; runQueued(); return; }
    queued = null;
    arrive(0);
  }

  // a stop asked for while the camera moved: go on to it from where the camera arrived
  function runQueued() {
    const q = queued; queued = null;
    if (q != null && q !== stopIdx) go(q);
    else if (stopIdx >= 0) arrive(stopIdx);
  }

  async function exitTour() {
    if (!root.classList.contains('is-tour') || exiting) return;
    exiting = true; queued = null;
    if (tourEl) tourEl.classList.add('is-leaving');   // the panel goes at once; the camera flies out under it
    // leaving always works, also mid-move: the move stops where it is and the way out starts from there
    if (busy) { gen++; dropTweens(); await new Promise((r) => setTimeout(r, 0)); }
    busy = true;
    showHots(-1);
    lens.t = 0; lens.box = null;
    const tEnd = T + (reduce ? 0 : 2.4);
    const save = { pos: cam.pos.clone(), dir: cam.dir.clone() };
    attractPose(tEnd);
    const target = { cam: cam.pos.toArray(), look: tmp2.copy(cam.pos).add(cam.dir).toArray() };
    cam.pos.copy(save.pos); cam.dir.copy(save.dir);
    off.yawT = 0; off.pitchT = 0;
    mode = 'fly';
    await flyTo(target, reduce ? 0 : 2.4);
    mode = 'attract';
    stopIdx = -1; aim = -1;
    root.classList.remove('is-tour');
    if (tourEl) { tourEl.hidden = true; tourEl.classList.remove('is-leaving'); delete tourEl.dataset.stop; }
    window.dispatchEvent(new CustomEvent('se:tour', { detail: { on: false } }));
    resize();
    busy = false; exiting = false;
    if (opener) opener.focus({ preventScroll: true });
    if (!visible) stop();
  }

  // camera flight along an arc (used to enter and leave the tour)
  function flyTo(s, dur) {
    mode = 'fly';
    showHots(-1);
    const P = stopPose(s);
    const A = cam.pos.clone(), B = P.c;
    const dA = lookDir(new THREE.Vector3()), dB = P.d;
    off.yaw = off.pitch = off.yawT = off.pitchT = 0;
    const Cc = A.clone().lerp(B, 0.5); Cc.y = Math.max(A.y, B.y) + Math.min(14, A.distanceTo(B) * 0.18);
    if (!dur) { cam.pos.copy(B); cam.dir.copy(dB); return fade(); }
    return tween(dur, (k) => {
      const u = 1 - k;
      cam.pos.set(0, 0, 0).addScaledVector(A, u * u).addScaledVector(Cc, 2 * u * k).addScaledVector(B, k * k);
      cam.dir.copy(dA).lerp(dB, smooth(0.1, 0.95, k)).normalize();
    });
  }

  // walk from one stop to another along the paths between them, as one curve: no halt at the stops in between.
  // The camera looks at a point a few metres down the path (not along its tangent), so corners and the stairs
  // turn the view gently; it eases from the old view into the walk and from the walk into the new stop's view.
  function walk(from, to) {
    const fwd = to > from, step = fwd ? 1 : -1;
    const pts = [];
    for (let j = from; j !== to; j += step) {
      const seg = D.paths[Math.min(j, j + step)].map(V);
      if (!fwd) seg.reverse();
      if (pts.length) seg.shift();          // the stop point the two paths share
      pts.push(...seg);
    }
    const P = stopPose(D.stops[to]);
    pts[0].copy(cam.pos); pts[pts.length - 1].copy(P.c);
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5);
    const dA = lookDir(new THREE.Vector3());
    const dB = P.d;
    off.yaw = off.pitch = off.yawT = off.pitchT = 0;
    const len = curve.getLength();
    const d = clamp(len / 3.2, 3.2, 8.5);
    const ahead = Math.min(0.3, 3.2 / len);
    const look = new THREE.Vector3(), aim = new THREE.Vector3();
    return tween(d, (k) => {
      curve.getPointAt(k, cam.pos);
      curve.getPointAt(Math.min(1, k + ahead), look);
      aim.subVectors(look, cam.pos); aim.y *= 0.5;
      if (aim.lengthSq() < 0.09) aim.copy(dB); else aim.normalize();
      cam.dir.copy(dA).lerp(aim, smooth(0.0, 0.35, k)).normalize();
      cam.dir.lerp(dB, smooth(0.5, 1.0, k)).normalize();
    }, ease.sine);
  }

  async function go(i) {
    if (!ready || exiting || !root.classList.contains('is-tour')) return;
    if (i < 0) return;
    if (i >= D.stops.length) { exitTour(); return; }
    // asked while the camera moves: the panel shows the new stop at once, the move hurries, and the camera goes on
    // to it when it arrives
    if (busy) { if (i !== aim) { queued = i; aim = i; setUi(i); } speed = 2; return; }
    if (i === stopIdx) return;
    busy = true; aim = i;
    const g = gen;
    mode = 'fly';
    showHots(-1);
    setUi(i);
    if (reduce) {
      await fade(() => { if (g !== gen) return; const P = stopPose(D.stops[i]); cam.pos.copy(P.c); cam.dir.copy(P.d); off.yaw = off.pitch = off.yawT = off.pitchT = 0; });
    } else {
      await walk(stopIdx, i);
    }
    busy = false;
    if (g !== gen) return;               // the tour was left mid-move
    stopIdx = i; mode = 'stop';
    if (queued != null && queued !== i) { runQueued(); return; }
    queued = null;
    arrive(i);
  }

  function arrive(i) {
    stopIdx = i;
    mode = 'stop';
    setUi(i);
    showHots(i);
    aimShadow(tmp.copy(cam.pos).addScaledVector(cam.dir, 8), 24);
    if (ui && ui.hint && !hintShown) { ui.hint.hidden = false; hintShown = true; setTimeout(hideHint, 5200); }
    kick();
  }

  // reduced motion: a short dip to the background colour instead of moving the camera
  function fade(swap) {
    stage.classList.add('is-fading');
    return new Promise((res) => setTimeout(() => {
      if (swap) swap();
      kick();
      setTimeout(() => { stage.classList.remove('is-fading'); res(); }, 60);
    }, 260));
  }

  function showHots(i) {
    for (const h of hots) {
      const on = h.stop === i;
      if (!on && h.on) { h.el.hidden = true; h.on = false; }
      h.want = on;
    }
    dirty = true;
  }
  // project the stop's hotspots; when two land on top of each other, only the nearer one shows
  const hotPick = [];
  function placeHots() {
    if (mode !== 'stop') return;
    const b = box(), w = b.clientWidth, hgt = b.clientHeight;
    hotPick.length = 0;
    for (const h of hots) {
      if (!h.want) continue;
      tmp.copy(h.v).applyMatrix4(camera.matrixWorldInverse);
      h.d = -tmp.z;
      h.vis = tmp.z < -0.3;
      if (h.vis) {
        tmp.copy(h.v).project(camera);
        h.sx = (tmp.x * 0.5 + 0.5) * w; h.sy = (-tmp.y * 0.5 + 0.5) * hgt;
        h.vis = h.sx > 18 && h.sx < w - 18 && h.sy > 60 && h.sy < hgt - 40;
        const b = lens.box;
        if (h.vis && b && h.sy > b.t && h.sx > b.l && h.sx < b.r) h.vis = false;
      }
      if (h.vis) hotPick.push(h);
    }
    hotPick.sort((a, b) => a.d - b.d);
    const gap = Math.min(26, Math.max(22, w * 0.068));   // a dot closer than this to a nearer one hides (dots are 22px)
    for (let i = 1; i < hotPick.length; i++) {
      const h = hotPick[i];
      for (let j = 0; j < i; j++) {
        const o = hotPick[j];
        if (o.vis && Math.abs(o.sx - h.sx) < gap && Math.abs(o.sy - h.sy) < gap) { h.vis = false; break; }
      }
    }
    for (const h of hots) {
      if (!h.want) continue;
      const show = !!h.vis;
      if (show && (Math.abs(h.sx - h.x) > 0.4 || Math.abs(h.sy - h.y) > 0.4)) {
        h.el.style.transform = 'translate3d(' + h.sx.toFixed(1) + 'px,' + h.sy.toFixed(1) + 'px,0)';
        h.x = h.sx; h.y = h.sy;
      }
      if (show !== h.on) { h.el.hidden = !show; h.on = show; }
    }
  }

  // ------------------------------------------------------------ loop
  let fAcc = 0, fN = 0, good = 0, shadowsDropped = false, slow = 0, stillAttract = false;
  function perf(dt) {
    fAcc += dt; fN++;
    if (fAcc < 1.6) return;
    const fps = fN / fAcc; fAcc = 0; fN = 0;
    // a device that stays under 12 fps at the lowest settings keeps the hero as a still frame (the tour still runs)
    if (fps < 12 && dpr <= 0.65 && !renderer.shadowMap.enabled) { if (++slow >= 2 && !stillAttract) { stillAttract = true; log('still hero', fps.toFixed(0)); } }
    else slow = 0;
    if (fps < 36) {
      good = 0;
      if (dpr > 0.65) { dpr = Math.max(0.65, dpr - 0.2); resize(); log('dpr down', dpr.toFixed(2), fps.toFixed(0)); }
      else if (!shadowsDropped && renderer.shadowMap.enabled) {
        shadowsDropped = true; renderer.shadowMap.enabled = false; sun.castShadow = false;
        scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; });
        log('shadows off', fps.toFixed(0));
      }
    } else if (fps > 56) {
      if (++good >= 3 && dpr < maxDpr) { dpr = Math.min(maxDpr, dpr + 0.15); resize(); good = 0; log('dpr up', dpr.toFixed(2)); }
    } else good = 0;
  }

  let last = 0;
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
    last = now;
    T += dt;
    U.time.value = T;
    stepTweens(dt);
    if (mode === 'attract') {
      heroP = heroProgress();
      attractPose(T);
    }
    const kk = 1 - Math.exp(-dt * (mode === 'attract' ? 2.2 : 9));
    off.yaw += (off.yawT - off.yaw) * kk;
    off.pitch += (off.pitchT - off.pitch) * kk;
    if (mode === 'stop' && !reduce) cam.pos.y += Math.sin(T * 1.1) * 0.0009;   // breathing
    if (lens.c !== lens.t) {
      lens.c += (lens.t - lens.c) * (reduce ? 1 : 1 - Math.exp(-dt * 4));
      if (Math.abs(lens.t - lens.c) < 0.3) lens.c = lens.t;
      setLens();
    }
    applyCamera();
    if (mode === 'fly' && Q.shadow) aimShadow(tmp.copy(cam.pos).addScaledVector(cam.dir, 10), 30);
    if (!reduce) animateKites();
    renderer.render(scene, camera);
    placeHots();
    perf(dt);
    if (stillAttract && mode === 'attract' && !tweens.length) { stop(); return; }
    if (reduce && !tweens.length && !drag && Math.abs(off.yawT - off.yaw) < 1e-4 && Math.abs(off.pitchT - off.pitch) < 1e-4) {
      // nothing moves in reduced motion: sleep until something asks for a frame
      if (mode !== 'fly') stop();
    }
  }
  function animateKites() {
    for (const k of kites) {
      const t = T * 0.8 + k.ph;
      k.mesh.position.set(k.base.x + Math.sin(t * 0.7) * 1.4, k.base.y + Math.sin(t * 1.3) * 0.7, k.base.z + Math.cos(t * 0.5) * 0.8);
      k.mesh.lookAt(camera.position);
      k.mesh.rotateZ(Math.sin(t * 1.7) * 0.35);
      const pos = k.line.geometry.attributes.position;
      const a = k.mesh.position, b = k.anchor;
      for (let j = 0; j < pos.count; j++) {
        const u = j / (pos.count - 1);
        pos.setXYZ(j, a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u - Math.sin(Math.PI * u) * 3.2, a.z + (b.z - a.z) * u);
      }
      pos.needsUpdate = true;
    }
  }
  function start() {
    if (running || !ready) return;
    if (!(visible || root.classList.contains('is-tour')) || !docVisible) { renderOnce(); return; }
    running = true; last = 0;
    raf = requestAnimationFrame(frame);
  }
  function stop() {
    running = false;
    cancelAnimationFrame(raf);
  }
  function kick() { if (ready && !running) start(); }
  function renderOnce() {
    if (!ready) return;
    applyCamera();
    renderer.render(scene, camera);
    placeHots();
  }

  new IntersectionObserver((es) => {
    visible = es[0].isIntersecting;
    if (visible) kick(); else if (!root.classList.contains('is-tour')) stop();
  }, { rootMargin: '80px' }).observe(stage);
  document.addEventListener('visibilitychange', () => {
    docVisible = !document.hidden;
    if (docVisible) kick(); else stop();
  });
  if (reduce) addEventListener('scroll', () => { if (mode === 'attract') renderOnce(); }, { passive: true });

  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); stop(); stage.dataset.three = 'lost'; showPoster(); });
  canvas.addEventListener('webglcontextrestored', () => { resize(); showCanvas(); kick(); });

  window.SE_3D = { enterTour, exitTour, go, get tier() { return tier; }, get dpr() { return dpr; }, info: () => renderer.info, debugView: (c, l) => { mode = 'debug'; cam.pos.copy(V(c)); cam.dir.copy(V(l).sub(V(c)).normalize()); off.yaw = off.pitch = off.yawT = off.pitchT = 0; applyCamera(); renderer.shadowMap.needsUpdate = true; aimShadow(tmp.copy(cam.pos).addScaledVector(cam.dir, 10), 30); renderer.render(scene, camera); } };
}
