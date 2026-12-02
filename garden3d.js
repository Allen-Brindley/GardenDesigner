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

// ---- Compass and sun ----
// `facing` is the compass bearing (0 = N, 90 = E…) of the direction from the house towards the far wall.
const COMPASS16 = ['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW'];
const compassName = deg => COMPASS16[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];

// Unit vector on the plan (x right, y towards the far wall) for a compass bearing
function bearingToPlan(bearing, facing) {
  const d = (bearing - facing) * Math.PI / 180;
  return { x: -Math.sin(d), y: Math.cos(d) };
}

// Sun azimuth (degrees clockwise from north) and elevation (degrees above horizon), NOAA solar-position equations
function solarPosition(date, lat, lon) {
  const rad = Math.PI / 180, deg = 180 / Math.PI;
  const jd = date.getTime() / 86400000 + 2440587.5, T = (jd - 2451545) / 36525;
  const L0 = ((280.46646 + T * (36000.76983 + T * 0.0003032)) % 360 + 360) % 360;
  const M = 357.52911 + T * (35999.05029 - 0.0001537 * T);
  const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
  const C = Math.sin(M * rad) * (1.914602 - T * (0.004817 + 0.000014 * T))
    + Math.sin(2 * M * rad) * (0.019993 - 0.000101 * T) + Math.sin(3 * M * rad) * 0.000289;
  const omega = 125.04 - 1934.136 * T;
  const lambda = L0 + C - 0.00569 - 0.00478 * Math.sin(omega * rad);
  const eps0 = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60;
  const eps = eps0 + 0.00256 * Math.cos(omega * rad);
  const decl = Math.asin(Math.sin(eps * rad) * Math.sin(lambda * rad));
  const y = Math.tan(eps * rad / 2) ** 2;
  const eot = 4 * deg * (y * Math.sin(2 * L0 * rad) - 2 * e * Math.sin(M * rad)
    + 4 * e * y * Math.sin(M * rad) * Math.cos(2 * L0 * rad)
    - 0.5 * y * y * Math.sin(4 * L0 * rad) - 1.25 * e * e * Math.sin(2 * M * rad));
  const utcMin = date.getUTCHours() * 60 + date.getUTCMinutes() + date.getUTCSeconds() / 60;
  const tst = ((utcMin + eot + 4 * lon) % 1440 + 1440) % 1440;
  const ha = (tst / 4 - 180) * rad, la = lat * rad;
  const cosZ = Math.sin(la) * Math.sin(decl) + Math.cos(la) * Math.cos(decl) * Math.cos(ha);
  const el = 90 - Math.acos(Math.max(-1, Math.min(1, cosZ))) * deg;
  const az = (Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(la) - Math.tan(decl) * Math.cos(la)) * deg + 180 + 360) % 360;
  return { az, el };
}

// Local clock time (minutes after midnight) on a date string 'YYYY-MM-DD' -> Date in the browser's time zone
function localDate(dateStr, minutes) {
  const [Y, Mo, D] = dateStr.split('-').map(Number);
  return new Date(Y, Mo - 1, D, Math.floor(minutes / 60), Math.round(minutes % 60));
}

// Sunrise, sunset (sun centre 0.833° below horizon) and highest point for a day, in local minutes
function sunTimes(dateStr, lat, lon) {
  let rise = null, set = null, noon = 0, maxEl = -90, prev = solarPosition(localDate(dateStr, 0), lat, lon).el;
  for (let m = 1; m <= 1440; m++) {
    const el = solarPosition(localDate(dateStr, m), lat, lon).el;
    if (prev < -0.833 && el >= -0.833 && rise === null) rise = m;
    if (prev >= -0.833 && el < -0.833) set = m;
    if (el > maxEl) { maxEl = el; noon = m; }
    prev = el;
  }
  return { rise, set, noon, maxEl };
}
const hhmm = m => m == null ? '—' : `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(Math.round(m % 60)).padStart(2, '0')}`;

// ---- Viewer ----
const Garden3D = (() => {
  let renderer, scene, camera, orbit, container, raf = 0, built = false;
  let mode = 'orbit', showLabels = true, showRoofs = false;
  let labels = [], roofs = [];
  const keys = new Set();
  const walk = { yaw: Math.PI, pitch: 0, eye: 1.7 };
  let plotSize = { w: 10, h: 10 };
  let lastT = 0;
  // sun state: settings ({ facing, lat, lon }) come from the app; date/time are local to the 3D view
  let settings = { facing: 180, lat: 52.5, lon: -1.5 };
  const now = new Date();
  const sunState = { date: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`,
    minutes: now.getHours() * 60 + now.getMinutes(), playing: false, speed: 30 /* clock minutes per second */ };
  let sunLight, hemi, sunDisc, compassRose, times = null;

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
    scene.fog = new THREE.Fog(0xcfe3f1, 30, 90);
    labels = []; roofs = [];

    hemi = new THREE.HemisphereLight(0xffffff, 0x8a9a7a, 0.75);
    scene.add(hemi);
    // the sun: positioned from the real solar azimuth/elevation in updateSun()
    sunLight = new THREE.DirectionalLight(0xfff4e0, 0.9);
    sunLight.target.position.set(plot.w / 2, 0, plot.h / 2);
    sunLight.castShadow = true; sunLight.shadow.mapSize.set(2048, 2048); sunLight.shadow.bias = -0.0005;
    Object.assign(sunLight.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 90 });
    scene.add(sunLight, sunLight.target);
    sunDisc = new THREE.Mesh(new THREE.SphereGeometry(1.6, 24, 16), new THREE.MeshBasicMaterial({ color: 0xfff2b0, fog: false }));
    scene.add(sunDisc);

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

    // compass rose on the ground beside the plot
    compassRose = new THREE.Mesh(new THREE.PlaneGeometry(3, 3),
      new THREE.MeshBasicMaterial({ map: compassTexture(), transparent: true, depthWrite: false }));
    compassRose.rotation.x = -Math.PI / 2;
    compassRose.position.set(plot.w + 2.6, 0.02, plot.h - 2);
    g.add(compassRose);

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

  function compassTexture() {
    const c = document.createElement('canvas'); c.width = c.height = 512;
    const x = c.getContext('2d'), r = 256;
    x.translate(r, r);
    x.fillStyle = 'rgba(255,255,255,0.85)'; x.beginPath(); x.arc(0, 0, 200, 0, 7); x.fill();
    x.strokeStyle = '#333'; x.lineWidth = 6; x.stroke();
    for (let i = 0; i < 16; i++) { // ticks
      x.save(); x.rotate(i * Math.PI / 8); x.beginPath(); x.moveTo(0, -200); x.lineTo(0, i % 4 ? -180 : -160); x.stroke(); x.restore();
    }
    x.fillStyle = '#c0392b'; x.beginPath(); x.moveTo(0, -150); x.lineTo(34, 0); x.lineTo(-34, 0); x.fill();
    x.fillStyle = '#555'; x.beginPath(); x.moveTo(0, 150); x.lineTo(34, 0); x.lineTo(-34, 0); x.fill();
    x.font = '700 64px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    [['N', 0, -228, '#c0392b'], ['E', 228, 0, '#222'], ['S', 0, 228, '#222'], ['W', -228, 0, '#222']]
      .forEach(([t, tx, ty, col]) => { x.fillStyle = col; x.fillText(t, tx, ty); });
    const tex = new THREE.CanvasTexture(c); tex.anisotropy = 4;
    return tex;
  }

  // Rotate the compass to match the garden's facing and move the sun/sky for the chosen date and time
  function updateSun() {
    if (!sunLight) return;
    // texture "up" (N) lies along -Z of the plane once laid flat; turn it to point at true north on the plan
    const n = bearingToPlan(0, settings.facing);
    compassRose.rotation.z = Math.atan2(-n.x, -n.y);

    const { az, el } = solarPosition(localDate(sunState.date, sunState.minutes), settings.lat, settings.lon);
    const v = bearingToPlan(az, settings.facing), e = el * Math.PI / 180;
    const cx = plotSize.w / 2, cz = plotSize.h / 2, dist = 60;
    const dir = new THREE.Vector3(v.x * Math.cos(e), Math.sin(e), v.y * Math.cos(e));
    sunLight.position.set(cx + dir.x * 40, dir.y * 40, cz + dir.z * 40);
    sunDisc.position.set(cx + dir.x * dist, dir.y * dist, cz + dir.z * dist);
    sunDisc.visible = el > -3;

    // daylight 0 (night) .. 1 (sun well up); twilight blends between
    const day = Math.max(0, Math.min(1, (el + 4) / 14));
    const low = Math.max(0, 1 - Math.abs(el - 2) / 10); // warm colour near sunrise/sunset
    sunLight.intensity = el > 0 ? 0.25 + 0.75 * Math.min(1, el / 25) : 0;
    sunLight.color.setHSL(0.1, 0.9, 0.85 - 0.25 * low);
    hemi.intensity = 0.12 + 0.6 * day;
    const sky = new THREE.Color(0x0b1430).lerp(new THREE.Color(0xcfe3f1), day).lerp(new THREE.Color(0xf2a774), low * 0.45);
    scene.background.copy(sky); scene.fog.color.copy(sky);
    sunDisc.material.color.setHSL(0.13, 1, 0.75 - 0.2 * low);

    const panel = container.querySelector('#v3-sun');
    panel.querySelector('#sun-time').value = Math.round(sunState.minutes);
    panel.querySelector('#sun-clock').textContent = hhmm(sunState.minutes);
    panel.querySelector('#sun-now').textContent = el > -0.833
      ? `Sun ${compassName(az)} (${Math.round(az)}°), ${Math.round(el)}° up`
      : 'Sun has set';
  }

  function updateTimes() {
    times = sunTimes(sunState.date, settings.lat, settings.lon);
    const p = container.querySelector('#v3-sun');
    p.querySelector('#sun-times').textContent =
      `🌅 ${hhmm(times.rise)} · ☀️ highest ${Math.round(times.maxEl)}° at ${hhmm(times.noon)} · 🌇 ${hhmm(times.set)}`;
    p.querySelector('#sun-facing').textContent = `Garden faces ${compassName(settings.facing)} (${Math.round(settings.facing)}°)`;
  }

  function bindSunPanel() {
    const p = container.querySelector('#v3-sun');
    const date = p.querySelector('#sun-date'), time = p.querySelector('#sun-time'), play = p.querySelector('#sun-play');
    const lat = p.querySelector('#sun-lat'), lon = p.querySelector('#sun-lon');
    date.value = sunState.date; lat.value = settings.lat; lon.value = settings.lon;
    date.oninput = () => { if (date.value) { sunState.date = date.value; updateTimes(); updateSun(); } };
    time.oninput = () => { sunState.minutes = +time.value; updateSun(); };
    play.onclick = () => {
      sunState.playing = !sunState.playing;
      // start the cycle from just before sunrise if it's currently night
      if (sunState.playing && times && times.rise != null && (sunState.minutes < times.rise - 30 || sunState.minutes > times.set + 30))
        sunState.minutes = times.rise - 30;
      play.textContent = sunState.playing ? '⏸ Pause' : '▶ Play day';
    };
    p.querySelector('#sun-speed').oninput = e => { sunState.speed = +e.target.value; };
    p.querySelector('#sun-rise').onclick = () => { if (times.rise != null) { sunState.minutes = times.rise; updateSun(); } };
    p.querySelector('#sun-noon').onclick = () => { sunState.minutes = times.noon; updateSun(); };
    p.querySelector('#sun-set').onclick = () => { if (times.set != null) { sunState.minutes = times.set; updateSun(); } };
    const onLoc = () => {
      if (lat.value !== '' && lon.value !== '') { settings.lat = +lat.value; settings.lon = +lon.value; onSettings(settings); updateTimes(); updateSun(); }
    };
    lat.onchange = onLoc; lon.onchange = onLoc;
    p.querySelector('#sun-geo').onclick = () => {
      if (!navigator.geolocation) return alert('Location is not available in this browser.');
      navigator.geolocation.getCurrentPosition(
        pos => { lat.value = pos.coords.latitude.toFixed(3); lon.value = pos.coords.longitude.toFixed(3); onLoc(); },
        () => alert('Could not get your location. Enter latitude and longitude instead.'));
    };
  }
  let onSettings = () => {};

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
    if (sunState.playing) {
      sunState.minutes = (sunState.minutes + dt * sunState.speed) % 1440;
      updateSun();
    }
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

  async function open(el, areas, plot, appSettings, saveSettings) {
    container = el;
    if (appSettings) settings = appSettings;
    if (saveSettings) onSettings = saveSettings;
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
      bindSunPanel();
    }
    buildScene(areas, plot);
    updateTimes(); updateSun();
    resize();
    if (!built) { setOrbit(); built = true; }
    updateUi();
    cancelAnimationFrame(raf); raf = requestAnimationFrame(tick);
  }

  function close() {
    cancelAnimationFrame(raf); keys.clear();
    sunState.playing = false;
    if (container) container.querySelector('#sun-play').textContent = '▶ Play day';
    if (container) container.hidden = true;
  }

  // called when the garden's facing changes in the side panel
  function refresh() { if (container && !container.hidden && sunLight) { updateTimes(); updateSun(); } }

  return { open, close, refresh, sunState, setWalk: () => { setWalk(); updateUi(); }, setOrbit: () => { setOrbit(); updateUi(); } };
})();
