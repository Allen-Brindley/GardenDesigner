// 3D view of the garden plan, built with Three.js (vendor/three.min.js, loaded on first use).
// Plan coordinates map to 3D as: plan x -> X, plan y (away from the house) -> Z, height -> Y. Units are metres.

// ---- Area kinds and default heights (used by the 2D panel too) ----
const KINDS = ['auto', 'surface', 'building', 'object', 'trees'];

function inferKind(a) {
  const n = (a.name || '').toLowerCase();
  if (/tree/.test(n)) return 'trees';
  // ground surfaces first, so e.g. "BBQ / hangout patio" is a patio, not a BBQ
  if (/patio|paving|decking|path|lawn|grass|gravel|gate|border|bed|soil|area|zone/.test(n)) return 'surface';
  if (/conservatory|shed|gym|workshop|cabin|summerhouse|greenhouse|garage|studio|office/.test(n)) return 'building';
  if (/platform|bench|rack|plate|table|bbq|barbecue|planter|bin|chair|sofa|hot ?tub|step/.test(n)) return 'object';
  return 'surface';
}
const kindOf = a => (a.kind && a.kind !== 'auto') ? a.kind : inferKind(a);

function defaultHeight(a) {
  const n = (a.name || '').toLowerCase(), k = kindOf(a);
  if (k === 'building') return /conservatory/.test(n) ? 2.7 : 2.5;
  if (k === 'trees') return 4;
  if (k === 'object') {
    if (/platform/.test(n)) return 0.05;
    if (/step/.test(n)) return 0.5;
    if (/rack/.test(n)) return 2.2;
    if (/workbench|table|bbq|barbecue/.test(n)) return 0.9;
    if (/bench|chair|sofa/.test(n)) return 0.45;
    return 0.8;
  }
  return 0.03; // flat surface
}
const heightOf = a => (typeof a.z === 'number' && a.z > 0) ? a.z : defaultHeight(a);

// Plot boundaries: fences down both long sides, a shoulder-high stone wall across the far end
const BOUNDARY = { fenceHeight: 1.8, endWallHeight: 1.45, houseHeight: 6 };

// ---- Viewer ----
const Garden3D = (() => {
  let renderer, scene, camera, orbit, container, raf = 0, built = false;
  let mode = 'orbit', showLabels = true, showRoofs = false;
  let labels = [], roofs = [];
  const keys = new Set();
  const walk = { yaw: Math.PI, pitch: 0, eye: 1.7 };
  let plotSize = { w: 10, h: 10 };
  let lastT = 0;

  function loadScript(src) {
    return new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = src; s.onload = res; s.onerror = () => rej(new Error('Could not load ' + src));
      document.head.appendChild(s);
    });
  }
  async function ensureThree() {
    if (!window.THREE) await loadScript('vendor/three.min.js');
    if (!THREE.OrbitControls) await loadScript('vendor/OrbitControls.js');
  }

  const mat = (color, opts = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, ...opts });
  function box(w, h, d, material, x, y, z) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
    return m;
  }

  function label(text, x, y, z) {
    const c = document.createElement('canvas'), ctx = c.getContext('2d');
    const fs = 48; ctx.font = `600 ${fs}px system-ui, sans-serif`;
    const w = Math.ceil(ctx.measureText(text).width) + 32;
    c.width = w; c.height = fs + 24;
    ctx.font = `600 ${fs}px system-ui, sans-serif`;
    ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = '#1f2a1f'; ctx.textBaseline = 'middle'; ctx.fillText(text, 16, c.height / 2);
    const tex = new THREE.CanvasTexture(c);
    // fixed on-screen size, so labels don't fill the view when you walk up to them
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, sizeAttenuation: false }));
    const scale = 0.00042; s.scale.set(c.width * scale, c.height * scale, 1);
    s.position.set(x, y, z); s.renderOrder = 10; s.visible = showLabels;
    labels.push(s);
    return s;
  }

  // Buildings: see-through walls with outlined edges, a floor and an optional roof, so you can look inside
  function building(a, h, g) {
    const t = 0.1, col = new THREE.Color(a.color);
    const glass = /conservatory|greenhouse/i.test(a.name);
    const wallMat = mat(col, { transparent: true, opacity: glass ? 0.25 : 0.4, side: THREE.DoubleSide, depthWrite: false });
    const cx = a.x + a.w / 2, cz = a.y + a.h / 2;
    g.add(box(a.w, 0.08, a.h, mat(col.clone().multiplyScalar(0.8)), cx, 0.04, cz));
    const walls = [
      [a.w, a.x + a.w / 2, a.y + t / 2, true], [a.w, a.x + a.w / 2, a.y + a.h - t / 2, true],
      [a.h, a.x + t / 2, a.y + a.h / 2, false], [a.h, a.x + a.w - t / 2, a.y + a.h / 2, false],
    ];
    for (const [len, x, z, alongX] of walls) {
      const m = box(alongX ? len : t, h, alongX ? t : len, wallMat, x, h / 2, z);
      m.castShadow = !glass;
      g.add(m);
    }
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(a.w, h, a.h)),
      new THREE.LineBasicMaterial({ color: col.clone().multiplyScalar(0.5) }));
    edges.position.set(cx, h / 2, cz); g.add(edges);
    const roof = box(a.w + 0.1, 0.06, a.h + 0.1, mat(col.clone().multiplyScalar(0.7), { transparent: true, opacity: 0.85 }), cx, h + 0.03, cz);
    roof.visible = showRoofs; roofs.push(roof); g.add(roof);
  }

  function steps(a, h, g) {
    const n = Math.max(1, Math.round(h / 0.17)), rise = h / n, run = a.h / n, m = mat(a.color);
    // highest step against the house side (smallest y), stepping down into the garden
    for (let i = 0; i < n; i++) {
      const sh = h - i * rise;
      g.add(box(a.w, sh, run, m, a.x + a.w / 2, sh / 2, a.y + run * i + run / 2));
    }
  }

  function barbell(a, g) {
    const cx = a.x + a.w / 2, cz = a.y + a.h / 2, y = heightOf(a) + 0.225;
    const steel = mat(0xb0b0b0, { metalness: 0.8, roughness: 0.3 });
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 2.2, 12), steel);
    bar.rotation.z = Math.PI / 2; bar.position.set(cx, y, cz); bar.castShadow = true; g.add(bar);
    for (const s of [-1, 1]) {
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.225, 0.225, 0.06, 32), mat(0x222222));
      plate.rotation.z = Math.PI / 2; plate.position.set(cx + s * 0.75, y, cz); plate.castShadow = true; g.add(plate);
    }
  }

  function tree(x, z, h, g) {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.15, h * 0.45, 10), mat(0x6b4f35));
    trunk.position.set(x, h * 0.225, z); trunk.castShadow = true; g.add(trunk);
    const crown = new THREE.Mesh(new THREE.SphereGeometry(h * 0.28, 16, 12), mat(0x4f8a3c));
    crown.position.set(x, h * 0.68, z); crown.castShadow = true; g.add(crown);
  }

  function bench(cx, cz, g) {
    const wood = mat(0x9a6b42);
    g.add(box(1.5, 0.05, 0.45, wood, cx, 0.45, cz));
    g.add(box(1.5, 0.4, 0.05, wood, cx, 0.7, cz + 0.2));
    for (const s of [-0.65, 0.65]) g.add(box(0.06, 0.45, 0.4, wood, cx + s, 0.225, cz));
  }

  function buildScene(areas, plot) {
    plotSize = plot;
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0xcfe3f1);
    scene.fog = new THREE.Fog(0xcfe3f1, 30, 80);
    labels = []; roofs = [];

    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a9a7a, 0.75));
    // Sun from beyond the far (stone wall) end, which the plan says gets the most sunlight
    const sun = new THREE.DirectionalLight(0xfff4e0, 0.9);
    sun.position.set(plot.w / 2 + 4, 14, plot.h + 10);
    sun.target.position.set(plot.w / 2, 0, plot.h / 2);
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 60 });
    scene.add(sun, sun.target);

    const g = new THREE.Group(); scene.add(g);
    // surrounding ground and the plot itself
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), mat(0xb9c4a8));
    ground.rotation.x = -Math.PI / 2; ground.position.y = -0.01; ground.receiveShadow = true; g.add(ground);
    g.add(box(plot.w, 0.02, plot.h, mat(0x8b7355), plot.w / 2, -0.005, plot.h / 2));

    // house behind the plan (y < 0)
    g.add(box(plot.w + 6, BOUNDARY.houseHeight, 3, mat(0xc9b8a6), plot.w / 2, BOUNDARY.houseHeight / 2, -1.5));
    g.add(label('House', plot.w / 2, BOUNDARY.houseHeight + 0.4, -1.5));

    // boundaries: fences along both long sides, stone wall across the far end
    const fence = mat(0x8a6a48), stone = mat(0xa39e93);
    const fh = BOUNDARY.fenceHeight, wh = BOUNDARY.endWallHeight;
    g.add(box(0.05, fh, plot.h, fence, -0.025, fh / 2, plot.h / 2));
    g.add(box(0.05, fh, plot.h, fence, plot.w + 0.025, fh / 2, plot.h / 2));
    for (let z = 0; z <= plot.h + 0.01; z += 1.8) // fence posts
      for (const x of [-0.05, plot.w + 0.05]) g.add(box(0.1, fh + 0.05, 0.1, fence, x, (fh + 0.05) / 2, Math.min(z, plot.h)));
    g.add(box(plot.w + 0.3, wh, 0.3, stone, plot.w / 2, wh / 2, plot.h + 0.15));
    g.add(label(`Stone wall ${wh} m`, plot.w / 2, wh + 0.35, plot.h + 0.15));
    g.add(label(`Fence ${fh} m`, -0.1, fh + 0.3, plot.h * 0.35));

    areas.forEach((a, i) => {
      const k = kindOf(a), h = heightOf(a), cx = a.x + a.w / 2, cz = a.y + a.h / 2;
      const lift = i * 0.002; // stops overlapping flat surfaces flickering
      if (k === 'building') building(a, h, g);
      else if (k === 'object' && /step/i.test(a.name)) steps(a, h, g);
      else if (k === 'object') {
        g.add(box(a.w, h, a.h, mat(a.color), cx, h / 2 + lift, cz));
        if (/platform/i.test(a.name)) barbell(a, g);
      } else {
        g.add(box(a.w, 0.03, a.h, mat(a.color), cx, 0.015 + lift, cz));
        if (k === 'trees') {
          const n = Math.max(1, Math.round(a.w * a.h / 5));
          for (let t = 0; t < n; t++) tree(a.x + a.w * (t + 0.5) / n, a.y + a.h * 0.4, h, g);
          if (/bench/i.test(a.name)) bench(cx, a.y + a.h * 0.8, g);
        }
      }
      const top = k === 'building' ? h : k === 'trees' ? 1 : (k === 'object' ? h : 0.03);
      g.add(label(a.name, cx, top + 0.35, cz));
    });
  }

  function resize() {
    if (!renderer) return;
    const w = container.clientWidth, h = container.clientHeight;
    renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix();
  }

  function setOrbit() {
    mode = 'orbit';
    orbit.enabled = true;
    camera.position.set(plotSize.w + 7, 11, plotSize.h + 6);
    orbit.target.set(plotSize.w / 2, 0, plotSize.h / 2);
    orbit.update();
  }
  function setWalk() {
    mode = 'walk';
    orbit.enabled = false;
    // start on the patio/decking just outside the conservatory, looking down the garden
    camera.position.set(plotSize.w / 2, walk.eye, 4);
    walk.yaw = Math.PI; walk.pitch = -0.1;
    applyLook();
  }
  function applyLook() {
    camera.rotation.order = 'YXZ';
    camera.rotation.set(walk.pitch, walk.yaw, 0);
  }

  function tick(t) {
    raf = requestAnimationFrame(tick);
    const dt = Math.min(0.05, (t - lastT) / 1000 || 0); lastT = t;
    if (mode === 'walk') {
      const speed = (keys.has('shift') ? 3 : 1.4) * dt;
      const fx = -Math.sin(walk.yaw), fz = -Math.cos(walk.yaw);
      let mx = 0, mz = 0;
      if (keys.has('w') || keys.has('arrowup')) { mx += fx; mz += fz; }
      if (keys.has('s') || keys.has('arrowdown')) { mx -= fx; mz -= fz; }
      if (keys.has('a') || keys.has('arrowleft')) { mx += fz; mz -= fx; }
      if (keys.has('d') || keys.has('arrowright')) { mx -= fz; mz += fx; }
      camera.position.x = Math.min(plotSize.w - 0.2, Math.max(0.2, camera.position.x + mx * speed));
      camera.position.z = Math.min(plotSize.h - 0.2, Math.max(0.2, camera.position.z + mz * speed));
      camera.position.y = walk.eye;
    } else orbit.update();
    renderer.render(scene, camera);
  }

  function bindInput() {
    window.addEventListener('keydown', e => {
      if (!container.isConnected || container.hidden || /input|textarea|select/i.test(e.target.tagName)) return;
      keys.add(e.key.toLowerCase()); if (mode === 'walk' && e.key.startsWith('Arrow')) e.preventDefault();
    });
    window.addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
    let look = null;
    renderer.domElement.addEventListener('pointerdown', e => { if (mode === 'walk') { look = { x: e.clientX, y: e.clientY }; renderer.domElement.setPointerCapture(e.pointerId); } });
    renderer.domElement.addEventListener('pointermove', e => {
      if (!look) return;
      walk.yaw -= (e.clientX - look.x) * 0.005;
      walk.pitch = Math.max(-1.3, Math.min(1.3, walk.pitch - (e.clientY - look.y) * 0.005));
      look = { x: e.clientX, y: e.clientY }; applyLook();
    });
    renderer.domElement.addEventListener('pointerup', () => { look = null; });
    // on-screen movement pad (touch screens)
    container.querySelectorAll('[data-key]').forEach(b => {
      const k = b.dataset.key;
      b.addEventListener('pointerdown', e => { e.preventDefault(); keys.add(k); });
      for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, () => keys.delete(k));
    });
    window.addEventListener('resize', resize);
  }

  function updateUi() {
    container.querySelector('#v3-mode').textContent = mode === 'orbit' ? '🚶 Walk around' : '🔄 Orbit view';
    container.querySelector('#v3-help').textContent = mode === 'orbit'
      ? 'Drag to rotate · scroll/pinch to zoom · right-drag to pan'
      : 'Drag to look · W A S D / arrow keys to walk · hold Shift to go faster';
    container.querySelector('#v3-pad').hidden = mode !== 'walk';
    container.querySelector('#v3-labels').textContent = showLabels ? 'Hide labels' : 'Show labels';
    container.querySelector('#v3-roofs').textContent = showRoofs ? 'Hide roofs' : 'Show roofs';
  }

  async function open(el, areas, plot) {
    container = el;
    container.hidden = false;
    await ensureThree();
    if (!renderer) {
      renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
      renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
      renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      container.querySelector('#v3-canvas').appendChild(renderer.domElement);
      camera = new THREE.PerspectiveCamera(60, 1, 0.05, 300);
      orbit = new THREE.OrbitControls(camera, renderer.domElement);
      orbit.enableDamping = true; orbit.maxPolarAngle = Math.PI / 2 - 0.03; orbit.minDistance = 1; orbit.maxDistance = 60;
      bindInput();
      container.querySelector('#v3-mode').onclick = () => { mode === 'orbit' ? setWalk() : setOrbit(); updateUi(); };
      container.querySelector('#v3-labels').onclick = () => { showLabels = !showLabels; labels.forEach(l => l.visible = showLabels); updateUi(); };
      container.querySelector('#v3-roofs').onclick = () => { showRoofs = !showRoofs; roofs.forEach(r => r.visible = showRoofs); updateUi(); };
    }
    buildScene(areas, plot);
    resize();
    if (!built) { setOrbit(); built = true; }
    updateUi();
    cancelAnimationFrame(raf); raf = requestAnimationFrame(tick);
  }

  function close() {
    cancelAnimationFrame(raf); keys.clear();
    if (container) container.hidden = true;
  }

  return { open, close, setWalk: () => { setWalk(); updateUi(); }, setOrbit: () => { setOrbit(); updateUi(); } };
})();
