/* Geo Weaver — daily geography web game */
(() => {
  "use strict";
  const C = window.GW_COUNTRIES, Q = window.GW_QUESTIONS;
  const $ = (s) => document.querySelector(s);
  const WORLD_URL = "https://cdn.jsdelivr.net/npm/world-atlas@2/countries-50m.json";

  // ───────────────────────── Date, state, storage ─────────────────────────
  const pad = (n) => String(n).padStart(2, "0");
  const localDate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const isDev = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  const qp = new URLSearchParams(location.search);
  // ?date= only works on a local dev server, so the public site stays one-puzzle-a-day.
  const DATE = isDev && Q.isValidDate(qp.get("date") || "") ? qp.get("date") : localDate();
  const PUZZLE = Q.dailyPuzzle(DATE);
  const NUM = Q.puzzleNumber(DATE);
  const KEY = "gw:game:v3:" + DATE;

  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  };
  if (isDev && qp.has("reset")) localStorage.removeItem(KEY);
  const MAX_MISSES = 3;
  // guesses: one country per question reached, in order (the server replays these)
  // answers: the correct guesses, i.e. the countries in the web · misses: lives lost so far
  let state = store.get(KEY, null) || {
    answers: [], guesses: [], misses: 0,
    status: "playing", wrong: null, started: Date.now(), ended: null, submitted: false,
  };
  const save = () => store.set(KEY, state);
  let clientId = store.get("gw:client", null);
  if (!clientId) {
    clientId = (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36));
    store.set("gw:client", clientId);
  }

  const ll = (iso) => [C.COUNTRIES[iso].lon, C.COUNTRIES[iso].lat];
  const nameOf = (iso) => C.COUNTRIES[iso].name;
  const webKm = (list) => list.reduce((s, iso, i) => (i ? s + C.distanceKm(list[i - 1], iso) : 0), 0);
  const fmt = (n) => n.toLocaleString("en-US");

  // ───────────────────────── Globe renderer ─────────────────────────
  const canvas = $("#globe"), ctx = canvas.getContext("2d");
  let W = 1, H = 1, PIX = 1, retro = store.get("gw:retro", true);
  const proj = d3.geoOrthographic().clipAngle(90).precision(0.7);
  const path = d3.geoPath(proj, ctx);
  const SPHERE = { type: "Sphere" }, GRAT = d3.geoGraticule10();
  const view = { lon: -30, lat: 18, zoom: 1 };
  let world = null; // { land, borders, feat: {iso: feature} }

  const COLORS = {
    land: "#efe2bd", landEdge: "#2a2140", border: "rgba(60,40,70,0.45)",
    web: "#ffbe4d", target: "#fff1a8", wrong: "#ff5a5f", answer: "#6fe3c8",
  };

  function resize() {
    PIX = retro ? 0.5 : Math.min(2, window.devicePixelRatio || 1);
    W = Math.max(1, Math.round(innerWidth * PIX));
    H = Math.max(1, Math.round(innerHeight * PIX));
    canvas.width = W; canvas.height = H;
    canvas.classList.toggle("retro", retro);
  }
  addEventListener("resize", resize);

  // Fit the globe into the space between the top bar and the question panel.
  function layoutGlobe() {
    const panel = $("#panel").getBoundingClientRect();
    const top = 64, bottom = Math.max(top + 120, panel.top - 10);
    const avail = bottom - top;
    const r = Math.max(60, Math.min(innerWidth * 0.44, avail * 0.47));
    proj.rotate([-view.lon, -view.lat]).scale(r * view.zoom * PIX).translate([W / 2, (top + avail / 2) * PIX]);
  }

  async function loadWorld() {
    try {
      const topo = await (await fetch(WORLD_URL)).json();
      const feats = topojson.feature(topo, topo.objects.countries).features;
      const byNum = {}, byName = {};
      for (const f of feats) {
        if (f.id != null) byNum[String(f.id).padStart(3, "0")] = f;
        if (f.properties && f.properties.name) byName[f.properties.name] = f;
      }
      const feat = {};
      for (const iso in C.COUNTRIES) {
        const c = C.COUNTRIES[iso];
        feat[iso] = (c.num && byNum[c.num]) || byName[c.name] || null;
      }
      world = {
        land: topojson.feature(topo, topo.objects.land),
        borders: topojson.mesh(topo, topo.objects.countries, (a, b) => a !== b),
        feat,
      };
    } catch (e) {
      console.warn("World map failed to load", e);
      toast("Map data failed to load. Playing without borders.");
    }
  }

  // ── animation state ──
  const tweens = [];
  const ease = {
    inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
    out: (t) => 1 - Math.pow(1 - t, 3),
    outBack: (t) => { const c1 = 1.5, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
    lin: (t) => t,
  };
  function tween(ms, fn, e = ease.inOut) {
    return new Promise((res) => tweens.push({ t0: performance.now(), ms, fn, e, res }));
  }
  const sleep = (ms) => tween(ms, () => {}, ease.lin);

  const spider = { visible: false, pos: [0, 0], heading: -Math.PI / 2, moving: false, phase: 0, drop: 0, dropLine: 0, angry: 0 };
  const anim = { strand: null, cross: null, pulses: [], target: null, flash: 0, bad: null };
  let committed = []; // [{a, b, cross}]
  let wovenNodes = []; // nodes fully added to the web (drawn as knots + filled)
  let reveal = null; // { wrongs, answers } once the web snaps
  let dragging = false, lastInteract = 0;

  function rebuildWeb(list) {
    committed = [];
    for (let i = 1; i < list.length; i++) {
      if (list[i] !== list[i - 1]) committed.push({ a: list[i - 1], b: list[i], cross: false });
      if (i >= 2 && list[i] !== list[i - 2] && list[i - 1] !== list[i - 2]) committed.push({ a: list[i - 2], b: list[i], cross: true });
    }
    wovenNodes = list.slice();
  }

  const visible = (p) => d3.geoDistance(p, [view.lon, view.lat]) < Math.PI / 2 - 0.03;

  function strand(a, b, t, cross) {
    const A = ll(a), B = ll(b);
    const end = t >= 1 ? B : d3.geoInterpolate(A, B)(t);
    const g = { type: "LineString", coordinates: [A, end] };
    const u = PIX;
    ctx.beginPath(); path(g);
    ctx.strokeStyle = cross ? "rgba(255,255,255,0.08)" : "rgba(255,255,255,0.18)";
    ctx.lineWidth = (cross ? 3 : 5) * u; ctx.stroke();
    ctx.beginPath(); path(g);
    ctx.strokeStyle = cross ? "rgba(255,248,230,0.5)" : "rgba(255,250,236,0.97)";
    ctx.lineWidth = (cross ? 1 : 2) * u; ctx.stroke();
  }

  function knot(p, scale = 1) {
    const s = 7 * PIX * scale;
    ctx.save(); ctx.translate(p[0], p[1]);
    ctx.strokeStyle = "rgba(255,250,236,0.9)"; ctx.lineWidth = Math.max(1, PIX);
    ctx.beginPath();
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * s, Math.sin(a) * s); }
    for (const rr of [0.45, 0.8]) {
      for (let i = 0; i <= 8; i++) {
        const a = (i / 8) * Math.PI * 2, x = Math.cos(a) * s * rr, y = Math.sin(a) * s * rr;
        i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
    }
    ctx.stroke();
    ctx.fillStyle = COLORS.web; ctx.beginPath(); ctx.arc(0, 0, 2.2 * PIX * scale, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawSpider(now) {
    if (!spider.visible || !visible(spider.pos)) return;
    let p = proj(spider.pos); if (!p) return;
    const u = PIX * 1.8 * Math.min(1.25, Math.max(0.8, view.zoom));
    const dropPx = spider.drop * (p[1] + 60 * PIX);
    const ang = spider.angry;
    const x = p[0] + (ang ? Math.sin(now * 0.09) * 3.2 * PIX * ang : 0);
    const y = p[1] - dropPx + (ang ? Math.cos(now * 0.13) * 1.6 * PIX * ang : 0);
    if (spider.dropLine > 0) {
      ctx.strokeStyle = `rgba(255,250,236,${0.85 * spider.dropLine})`; ctx.lineWidth = Math.max(1, PIX);
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, y); ctx.stroke();
    }
    if (spider.moving) spider.phase += 0.45; else spider.phase += 0.04 + 0.9 * ang;
    const swing = spider.moving ? 0.38 : 0.06 + 0.55 * ang;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(spider.heading + Math.PI / 2 + (ang ? Math.sin(now * 0.05) * 0.35 * ang : 0));
    ctx.scale(u, u);
    // shadow
    ctx.fillStyle = "rgba(0,0,0,0.28)"; ctx.beginPath(); ctx.ellipse(2, 4, 9, 11, 0, 0, Math.PI * 2); ctx.fill();
    // legs (4 per side, two segments)
    const base = [-55, -20, 15, 48];
    const reach = [1.0, 0.9, 0.9, 1.05];
    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const ph = spider.phase + (i % 2 === (side > 0 ? 0 : 1) ? 0 : Math.PI);
        const ang = (base[i] * Math.PI) / 180 + Math.sin(ph) * swing;
        const dx = Math.cos(ang) * side, dy = Math.sin(ang);
        const kx = dx * 8 * reach[i], ky = dy * 8 * reach[i] - 4;
        const bend = (i < 2 ? -0.55 : 0.55) * side;
        const a2 = Math.atan2(dy, dx) + bend;
        const fx = kx + Math.cos(a2) * 9 * reach[i], fy = ky + Math.sin(a2) * 9 * reach[i] + 3;
        for (const [col, w] of [["#f6ecd0", 3.4], ["#1c0f26", 1.7]]) {
          ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineCap = "round"; ctx.lineJoin = "round";
          ctx.beginPath(); ctx.moveTo(0, -2); ctx.lineTo(kx, ky); ctx.lineTo(fx, fy); ctx.stroke();
        }
      }
    }
    // abdomen + head with light outline
    ctx.fillStyle = "#f6ecd0";
    ctx.beginPath(); ctx.ellipse(0, 6, 7.2, 8.6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, -4.5, 5, 4.8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#2b1638";
    ctx.beginPath(); ctx.ellipse(0, 6, 6, 7.4, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, -4.5, 3.9, 3.7, 0, 0, Math.PI * 2); ctx.fill();
    // markings
    ctx.fillStyle = "#ff5a5f";
    ctx.beginPath(); ctx.moveTo(-2.4, 3); ctx.lineTo(2.4, 3); ctx.lineTo(0, 6.2); ctx.lineTo(2.4, 9.4); ctx.lineTo(-2.4, 9.4); ctx.lineTo(0, 6.2); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.35)"; ctx.beginPath(); ctx.ellipse(-2.4, 2.5, 1.6, 2.4, -0.4, 0, Math.PI * 2); ctx.fill();
    // eyes (red and furrowed when angry)
    ctx.fillStyle = ang > 0.05 ? "#ff3b3b" : "#fff";
    ctx.fillRect(-2.4, -7.2, 1.6, 1.6); ctx.fillRect(0.8, -7.2, 1.6, 1.6);
    if (ang > 0.05) {
      ctx.strokeStyle = "#ff3b3b"; ctx.lineWidth = 0.9;
      ctx.beginPath(); ctx.moveTo(-3.2, -9.2); ctx.lineTo(-0.6, -8.2); ctx.moveTo(3.2, -9.2); ctx.lineTo(0.6, -8.2); ctx.stroke();
    }
    ctx.restore();
    // anger marks + "!!" bubble above the spider
    if (ang > 0.05) {
      const s = 1.8 * PIX, bob = Math.sin(now * 0.02) * 2 * PIX;
      ctx.save(); ctx.translate(x, y - 24 * s + bob); ctx.globalAlpha = Math.min(1, ang * 2.5);
      ctx.fillStyle = "#ff5a5f"; ctx.strokeStyle = "#1a1030"; ctx.lineWidth = 1.2 * PIX;
      for (const dx of [-3.2, 3.2]) {
        ctx.strokeRect(dx * s - 1.2 * s, -7 * s, 2.4 * s, 9 * s); ctx.fillRect(dx * s - 1.2 * s, -7 * s, 2.4 * s, 9 * s);
        ctx.strokeRect(dx * s - 1.2 * s, 3.6 * s, 2.4 * s, 2.4 * s); ctx.fillRect(dx * s - 1.2 * s, 3.6 * s, 2.4 * s, 2.4 * s);
      }
      ctx.lineWidth = 1.4 * PIX;
      for (const a of [-2.4, -0.7, 0.7, 2.4]) {
        const r1 = 12 * s, r2 = 15.5 * s, aa = a - Math.PI / 2;
        ctx.beginPath(); ctx.moveTo(Math.cos(aa) * r1, Math.sin(aa) * r1 + 10 * s); ctx.lineTo(Math.cos(aa) * r2, Math.sin(aa) * r2 + 10 * s);
        ctx.strokeStyle = "#ff5a5f"; ctx.stroke();
      }
      ctx.restore();
    }
  }

  function draw(now) {
    layoutGlobe();
    ctx.clearRect(0, 0, W, H);
    const r = proj.scale(), [cx, cy] = proj.translate();

    // atmosphere halo
    const halo = ctx.createRadialGradient(cx, cy, r * 0.92, cx, cy, r * 1.22);
    halo.addColorStop(0, "rgba(120,200,255,0.35)"); halo.addColorStop(1, "rgba(120,200,255,0)");
    ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(cx, cy, r * 1.22, 0, Math.PI * 2); ctx.fill();

    // ocean
    const og = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.05, cx, cy, r);
    og.addColorStop(0, "#4a8fc0"); og.addColorStop(1, "#173a63");
    ctx.beginPath(); path(SPHERE); ctx.fillStyle = og; ctx.fill();
    ctx.beginPath(); path(GRAT); ctx.strokeStyle = "rgba(255,255,255,0.09)"; ctx.lineWidth = Math.max(1, PIX * 0.8); ctx.stroke();

    if (world) {
      ctx.beginPath(); path(world.land); ctx.fillStyle = COLORS.land; ctx.fill();
      // highlighted countries
      const fills = new Map();
      for (const iso of wovenNodes) fills.set(iso, COLORS.web);
      if (anim.target && anim.flash > 0) fills.set(anim.target, mix(COLORS.web, COLORS.target, anim.flash));
      if (anim.bad && anim.bad.t > 0) fills.set(anim.bad.iso, mix(fills.get(anim.bad.iso) || COLORS.land, COLORS.wrong, anim.bad.t));
      if (reveal) {
        for (const iso of reveal.answers) fills.set(iso, COLORS.answer);
        for (const iso of reveal.wrongs) fills.set(iso, COLORS.wrong);
      }
      for (const [iso, col] of fills) {
        const f = world.feat[iso]; if (!f) continue;
        ctx.beginPath(); path(f); ctx.fillStyle = col; ctx.fill();
      }
      ctx.beginPath(); path(world.borders); ctx.strokeStyle = COLORS.border; ctx.lineWidth = Math.max(1, PIX * 0.8); ctx.stroke();
      ctx.beginPath(); path(world.land); ctx.strokeStyle = COLORS.landEdge; ctx.lineWidth = Math.max(1, PIX * 1.2); ctx.stroke();
    }

    // sphere shading + rim
    const sg = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.35, r * 0.1, cx, cy, r * 1.02);
    sg.addColorStop(0, "rgba(255,255,255,0.12)"); sg.addColorStop(0.55, "rgba(0,0,0,0)"); sg.addColorStop(1, "rgba(5,10,30,0.5)");
    ctx.beginPath(); path(SPHERE); ctx.fillStyle = sg; ctx.fill();
    ctx.beginPath(); path(SPHERE); ctx.strokeStyle = "#070b1f"; ctx.lineWidth = 2.5 * PIX; ctx.stroke();

    // web
    ctx.lineCap = "round";
    for (const s of committed) if (s.cross) strand(s.a, s.b, 1, true);
    for (const s of committed) if (!s.cross) strand(s.a, s.b, 1, false);
    if (anim.cross) strand(anim.cross.a, anim.cross.b, anim.cross.t, true);
    if (anim.strand) strand(anim.strand.a, anim.strand.b, anim.strand.t, false);
    for (const iso of new Set(wovenNodes)) { const g = ll(iso); if (visible(g)) knot(proj(g)); }
    if (reveal) for (const iso of reveal.answers) { const g = ll(iso); if (visible(g)) { const p = proj(g); ctx.fillStyle = COLORS.answer; ctx.beginPath(); ctx.arc(p[0], p[1], 3 * PIX, 0, 7); ctx.fill(); } }

    // pulses
    anim.pulses = anim.pulses.filter((pl) => now - pl.t0 < pl.ms);
    for (const pl of anim.pulses) {
      const g = ll(pl.iso); if (!visible(g)) continue;
      const p = proj(g), t = (now - pl.t0) / pl.ms;
      ctx.strokeStyle = pl.color.replace("A", String(1 - t)); ctx.lineWidth = 3 * PIX * (1 - t) + PIX;
      ctx.beginPath(); ctx.arc(p[0], p[1], (6 + 40 * ease.out(t)) * PIX, 0, Math.PI * 2); ctx.stroke();
    }

    drawSpider(now);
  }

  function mix(a, b, t) {
    const pa = a.match(/\w\w/g).map((h) => parseInt(h, 16)), pb = b.match(/\w\w/g).map((h) => parseInt(h, 16));
    return "#" + pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, "0")).join("");
  }

  let lastT = performance.now();
  function frame(now) {
    const dt = Math.min(50, now - lastT); lastT = now;
    for (let i = tweens.length - 1; i >= 0; i--) {
      const tw = tweens[i], t = Math.min(1, (now - tw.t0) / tw.ms);
      tw.fn(tw.e(t), t);
      if (t >= 1) { tweens.splice(i, 1); tw.res(); }
    }
    if (!dragging && !tweens.length && now - lastInteract > 3500) view.lon += 0.0025 * dt; // gentle idle spin
    draw(now);
    requestAnimationFrame(frame);
  }

  // ── drag / zoom ──
  let dragStart = null;
  canvas.addEventListener("pointerdown", (e) => {
    if (tweens.length) return;
    dragging = true; lastInteract = performance.now();
    dragStart = { x: e.clientX, y: e.clientY, lon: view.lon, lat: view.lat };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!dragging || !dragStart) return;
    const k = 90 / (proj.scale() / PIX);
    view.lon = dragStart.lon - (e.clientX - dragStart.x) * k;
    view.lat = Math.max(-75, Math.min(75, dragStart.lat + (e.clientY - dragStart.y) * k));
    lastInteract = performance.now();
  });
  const endDrag = () => { dragging = false; dragStart = null; lastInteract = performance.now(); };
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    if (tweens.length) return;
    view.zoom = Math.max(0.6, Math.min(2.4, view.zoom * Math.exp(-e.deltaY * 0.0015)));
    lastInteract = performance.now();
  }, { passive: false });

  // ── choreography ──
  async function flyTo(target, ms = 900, zoomTo = 1) {
    const I = d3.geoInterpolate([view.lon, view.lat], target), z0 = view.zoom;
    const dist = d3.geoDistance([view.lon, view.lat], target);
    if (dist < 0.01 && Math.abs(z0 - zoomTo) < 0.01) return;
    await tween(ms, (e) => { const p = I(e); view.lon = p[0]; view.lat = p[1]; view.zoom = z0 + (zoomTo - z0) * e; });
  }

  function bearing(a, b) {
    const r = Math.PI / 180, φ1 = a[1] * r, φ2 = b[1] * r, Δ = (b[0] - a[0]) * r;
    return Math.atan2(Math.sin(Δ) * Math.cos(φ2), Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δ));
  }

  function pulse(iso, color = "rgba(255,250,236,A)", ms = 900) { anim.pulses.push({ iso, t0: performance.now(), ms, color }); }

  async function arriveEffects(iso) {
    pulse(iso); setTimeout(() => pulse(iso, "rgba(255,190,77,A)", 1100), 160);
    anim.target = iso;
    await tween(700, (e) => { anim.flash = 1 - e; }, ease.out);
    anim.target = null;
  }

  async function dropIn(iso) {
    const P = ll(iso);
    await flyTo(P, 1000, 1.1);
    spider.pos = P; spider.visible = true; spider.heading = -Math.PI / 2; spider.drop = 1; spider.dropLine = 1;
    await tween(1000, (e) => { spider.drop = 1 - e; }, ease.outBack);
    wovenNodes.push(iso);
    arriveEffects(iso);
    await tween(500, (e) => { spider.dropLine = 1 - e; }, ease.lin);
  }

  // Wrong guess: the spider throws a tantrum. If it isn't on the globe yet it lowers
  // itself on a thread to do so, then climbs back up.
  async function agitate(wrongIso) {
    anim.bad = { iso: wrongIso, t: 0 };
    tween(1700, (e) => { anim.bad.t = e < 0.12 ? e / 0.12 : 1 - Math.pow((e - 0.12) / 0.88, 2); }, ease.lin)
      .then(() => { anim.bad = null; });
    const onGlobe = spider.visible;
    if (onGlobe && !visible(spider.pos)) await flyTo(spider.pos, 500);
    if (!onGlobe) {
      spider.pos = [view.lon, view.lat]; spider.visible = true; spider.heading = -Math.PI / 2;
      spider.drop = 1; spider.dropLine = 1;
      await tween(550, (e) => { spider.drop = 1 - 0.58 * e; }, ease.outBack);
    }
    await tween(1000, (e) => { spider.angry = e < 0.15 ? e / 0.15 : 1 - Math.pow((e - 0.15) / 0.85, 3); }, ease.lin);
    spider.angry = 0;
    if (!onGlobe) {
      await tween(450, (e) => { spider.drop = 0.42 + 0.58 * e; }, ease.inOut);
      spider.visible = false; spider.drop = 0; spider.dropLine = 0;
    }
  }

  async function travel(from, to, crossFrom) {
    const A = ll(from), B = ll(to);
    if (from === to) {
      await flyTo(B, 500);
      await tween(450, (e) => { spider.drop = Math.sin(Math.PI * e) * 0.12; }, ease.lin);
      wovenNodes.push(to); arriveEffects(to); return;
    }
    await flyTo(A, 650, 1);
    const km = C.distanceKm(from, to);
    const I = d3.geoInterpolate(A, B);
    const ms = Math.min(3600, 1300 + km * 0.15);
    const dip = Math.min(0.34, 0.04 + km / 30000);
    spider.moving = true;
    anim.strand = { a: from, b: to, t: 0 };
    await tween(ms, (e) => {
      const p = I(e), q = I(Math.min(1, e + 0.002));
      view.lon = p[0]; view.lat = p[1]; view.zoom = 1 - dip * Math.sin(Math.PI * e);
      spider.pos = p; anim.strand.t = e;
      if (e < 0.998) spider.heading = bearing(p, q) - Math.PI / 2;
    });
    spider.moving = false;
    committed.push({ a: from, b: to, cross: false });
    anim.strand = null;
    wovenNodes.push(to);
    const fx = arriveEffects(to);
    if (crossFrom && crossFrom !== to && crossFrom !== from) {
      anim.cross = { a: crossFrom, b: to, t: 0 };
      await tween(650, (e) => { anim.cross.t = e; }, ease.out);
      committed.push({ a: crossFrom, b: to, cross: true });
      anim.cross = null;
    }
    await fx;
  }

  // ───────────────────────── UI ─────────────────────────
  const el = {
    qNum: $("#q-num"), qTier: $("#q-tier"), qText: $("#q-text"), form: $("#guess-form"), input: $("#guess"),
    suggest: $("#suggest"), weave: $("#btn-weave"), feedback: $("#feedback"), panel: $("#panel"),
    play: $("#play-view"), over: $("#over-view"), count: $("#hud-count"), km: $("#hud-km"),
    nextRow: $("#next-row"), next: $("#btn-next"),
  };
  $("#puzzle-no").textContent = `DAILY WEB #${NUM}`;

  function toast(msg, ms = 2200) {
    const t = $("#toast"); t.textContent = msg; t.hidden = false;
    clearTimeout(toast._t); toast._t = setTimeout(() => (t.hidden = true), ms);
  }
  function feedback(msg, cls = "") { el.feedback.textContent = msg; el.feedback.className = "feedback " + cls; }
  function bumpHud() {
    const list = state.answers;
    el.count.textContent = list.length; el.km.textContent = fmt(webKm(list));
    for (const s of document.querySelectorAll(".stat")) { s.classList.remove("bump"); void s.offsetWidth; s.classList.add("bump"); }
  }
  function setHud() { el.count.textContent = state.answers.length; el.km.textContent = fmt(webKm(state.answers)); setLives(); }
  function setLives(justLost = false) {
    const box = $("#hud-lives");
    box.innerHTML = Array.from({ length: MAX_MISSES }, (_, i) => {
      const lost = i >= MAX_MISSES - state.misses;
      const fresh = justLost && i === MAX_MISSES - state.misses;
      return `<i class="life${lost ? " lost" : ""}${fresh ? " pop" : ""}"></i>`;
    }).join("");
  }

  function showQuestion(animate = true) {
    const i = state.guesses.length, q = PUZZLE[i];
    el.qNum.textContent = `QUESTION ${i + 1} / ${PUZZLE.length}`;
    el.qTier.textContent = Q.TIER_NAMES[q.tier].toUpperCase();
    el.qTier.className = "tier t" + q.tier;
    el.qText.textContent = q.q;
    el.form.hidden = false; el.nextRow.hidden = true;
    el.input.value = ""; el.input.disabled = false; el.weave.disabled = false;
    feedback(q.answers.length > 1 ? `${q.answers.length} countries fit. Name any one.` : "Only one country fits.");
    if (animate) { el.panel.classList.remove("enter"); void el.panel.offsetWidth; el.panel.classList.add("enter"); }
    hideSuggest();
    if (matchMedia("(pointer: fine)").matches) el.input.focus();
  }

  // autocomplete
  const NAMES = Object.values(C.COUNTRIES).map((c) => c.name).sort();
  let sugIdx = -1, sugItems = [];
  function hideSuggest() { el.suggest.hidden = true; sugIdx = -1; sugItems = []; }
  function renderSuggest() {
    const n = C.normalize(el.input.value);
    if (n.length < 2) return hideSuggest();
    const starts = NAMES.filter((x) => C.normalize(x).startsWith(n));
    const has = NAMES.filter((x) => !starts.includes(x) && C.normalize(x).includes(" " + n));
    sugItems = starts.concat(has).slice(0, 6);
    if (!sugItems.length || (sugItems.length === 1 && C.normalize(sugItems[0]) === n)) return hideSuggest();
    el.suggest.innerHTML = sugItems.map((x, i) => `<li role="option" data-i="${i}" class="${i === sugIdx ? "active" : ""}">${x}</li>`).join("");
    el.suggest.hidden = false;
  }
  el.input.addEventListener("input", () => { sugIdx = -1; renderSuggest(); });
  el.input.addEventListener("keydown", (e) => {
    if (el.suggest.hidden) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      sugIdx = (sugIdx + (e.key === "ArrowDown" ? 1 : -1) + sugItems.length) % sugItems.length;
      renderSuggest();
    } else if (e.key === "Enter" && sugIdx >= 0) {
      e.preventDefault(); pickSuggestion(sugItems[sugIdx]);
    } else if (e.key === "Escape") hideSuggest();
  });
  el.suggest.addEventListener("pointerdown", (e) => {
    const li = e.target.closest("li"); if (!li) return;
    e.preventDefault(); pickSuggestion(sugItems[+li.dataset.i]);
  });
  // Picking a suggestion only fills the box. The player still presses WEAVE (or Enter) to answer.
  function pickSuggestion(name) {
    el.input.value = name; hideSuggest(); el.input.focus();
    el.weave.classList.remove("nudge"); void el.weave.offsetWidth; el.weave.classList.add("nudge");
  }
  el.input.addEventListener("blur", () => setTimeout(hideSuggest, 120));
  el.form.addEventListener("submit", (e) => { e.preventDefault(); submit(); });

  let busy = false;
  async function submit() {
    if (busy || state.status !== "playing") return;
    const raw = el.input.value.trim(); if (!raw) return;
    hideSuggest();
    const r = C.resolve(raw);
    if (r.ambiguous) { feedback(r.ambiguous, "warn"); return; }
    if (r.unknown) { feedback(`“${raw}” isn't a country we know. Try again.`, "warn"); shake(); return; }
    const iso = r.iso, i = state.guesses.length, q = PUZZLE[i];
    busy = true; el.input.disabled = true; el.weave.disabled = true; lastInteract = performance.now();
    state.guesses.push(iso);

    if (q.answers.includes(iso)) {
      feedback(`✓ ${nameOf(iso)}${r.fuzzy ? " (close enough!)" : ""}. Spinning silk…`, "good");
      const prev = state.answers[state.answers.length - 1], prev2 = state.answers[state.answers.length - 2];
      state.answers.push(iso); save();
      if (!prev) await dropIn(iso); else await travel(prev, iso, prev2);
      bumpHud();
      await nextOrFinish(250);
    } else {
      state.misses++;
      setLives(true);
      const final = state.misses >= MAX_MISSES;
      if (final) { state.status = "over"; state.wrong = { iso, q: i }; state.ended = Date.now(); }
      save();
      shake();
      if (final) {
        recordStats();
        feedback(`✗ ${nameOf(iso)} doesn't fit. Your web snapped!`, "bad");
        await agitate(iso);
        await finish(false);
      } else {
        const left = MAX_MISSES - state.misses;
        feedback(`✗ ${nameOf(iso)} doesn't fit. ${left} ${left === 1 ? "life" : "lives"} left.`, "bad");
        await agitate(iso);
        await revealAnswers(q, iso);
        await nextOrFinish(0);
      }
    }
    busy = false;
  }

  async function nextOrFinish(pause) {
    if (state.guesses.length >= PUZZLE.length) { await finish(true); return; }
    if (pause) await sleep(pause);
    showQuestion();
  }

  // After a (non-final) miss: show the correct answers on the globe and in the panel, then move on
  // automatically. NEXT (or Enter) skips the wait.
  const REVEAL_MS = 5000;
  async function revealAnswers(q, wrongIso) {
    reveal = { wrongs: [wrongIso], answers: q.answers };
    el.form.hidden = true; el.nextRow.hidden = false;
    $("#reveal-answers").innerHTML = `<span class="lbl">${q.answers.length > 1 ? "Correct answers:" : "Correct answer:"}</span> ${esc(answerList(q))}`;
    el.next.style.setProperty("--t", REVEAL_MS + "ms");
    el.next.classList.remove("running"); void el.next.offsetWidth; el.next.classList.add("running");
    if (matchMedia("(pointer: fine)").matches) el.next.focus();
    const near = nearest(q.answers, wrongIso);
    const show = (async () => { await flyTo(ll(near), 900); pulse(near, "rgba(111,227,200,A)", 1200); })();
    await waitForNext(REVEAL_MS);
    await show;
    reveal = null;
    if (spider.visible && state.guesses.length < PUZZLE.length) await flyTo(spider.pos, 700);
  }

  function waitForNext(ms) {
    return new Promise((res) => {
      let done = false;
      const go = () => {
        if (done) return; done = true; clearTimeout(t);
        el.next.removeEventListener("click", go); document.removeEventListener("keydown", onKey); res();
      };
      const onKey = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } };
      const t = setTimeout(go, ms);
      el.next.addEventListener("click", go);
      setTimeout(() => document.addEventListener("keydown", onKey), 300);
    });
  }

  const nearest = (list, from) => list.slice().sort((a, b) => C.distanceKm(from, a) - C.distanceKm(from, b))[0];

  function shake() { el.panel.classList.remove("shake"); void el.panel.offsetWidth; el.panel.classList.add("shake"); }

  function answerList(q) {
    const names = q.answers.map(nameOf).sort();
    return names.length > 10 ? names.slice(0, 10).join(", ") + ` + ${names.length - 10} more` : names.join(", ");
  }

  async function finish(perfect, instant = false) {
    if (perfect && state.status === "playing") { state.status = "won"; state.ended = Date.now(); save(); recordStats(); }
    const last = state.answers[state.answers.length - 1];
    if (state.wrong) {
      const q = PUZZLE[state.wrong.q];
      reveal = { wrongs: [state.wrong.iso], answers: q.answers };
      $("#over-title").textContent = "WEB SNAPPED!"; $("#over-title").classList.remove("win");
      $("#over-q").textContent = q.q;
      $("#over-a").textContent = (q.answers.length > 1 ? "Accepted: " : "Answer: ") + answerList(q);
      if (!instant) {
        const g = ll(state.wrong.iso);
        await flyTo(g, 900); pulse(state.wrong.iso, "rgba(255,90,95,A)", 1100);
        await sleep(900);
        // swing over to the nearest correct answer
        const near = nearest(q.answers, state.wrong.iso);
        await flyTo(ll(near), 1000); pulse(near, "rgba(111,227,200,A)", 1200);
        await sleep(600);
      }
    } else {
      const perfectRun = state.misses === 0;
      $("#over-title").textContent = perfectRun ? "PERFECT WEB!" : "WEB COMPLETE!"; $("#over-title").classList.add("win");
      $("#over-q").textContent = perfectRun
        ? `You answered all ${PUZZLE.length} questions. Legendary.`
        : `You made it through all ${PUZZLE.length} questions with ${MAX_MISSES - state.misses} ${MAX_MISSES - state.misses === 1 ? "life" : "lives"} to spare.`;
      $("#over-a").textContent = "";
      if (last && !instant) await flyTo(ll(last), 800, 0.8);
    }
    el.play.hidden = true; el.over.hidden = false;
    el.panel.classList.remove("enter"); void el.panel.offsetWidth; el.panel.classList.add("enter");
    if (!instant) setTimeout(openResults, 400);
  }

  // ── stats ──
  function recordStats() {
    const s = store.get("gw:stats", { played: 0, best: 0, streak: 0, lastDate: null, history: {} });
    if (s.history[DATE] != null) return;
    const score = state.answers.length;
    s.history[DATE] = score; s.played++; s.best = Math.max(s.best, score);
    const y = new Date(DATE + "T12:00:00"); y.setDate(y.getDate() - 1);
    s.streak = s.lastDate === localDate(y) ? s.streak + 1 : 1;
    s.lastDate = DATE;
    store.set("gw:stats", s);
  }

  // ── results modal ──
  const TIER_EMOJI = ["🟦", "🟩", "🟨", "🟧", "🟥", "🟪"];
  function shareText() {
    const n = state.answers.length, km = webKm(state.answers);
    const squares = questionHistory().map((r) => (r.right ? TIER_EMOJI[PUZZLE[r.i].tier] : "⬛")).join("");
    const end = state.status === "over" ? "❌" : state.misses === 0 ? "🏆" : "🏁";
    const lives = "❤️".repeat(MAX_MISSES - state.misses) + "💔".repeat(state.misses);
    return `🕷️ Geo Weaver #${NUM}\n🕸️ ${n} ${n === 1 ? "country" : "countries"} · ${fmt(km)} km\n${squares}${end}\n${lives}\n${location.origin}`;
  }
  function tierReached() {
    const tiers = questionHistory().filter((r) => r.right).map((r) => PUZZLE[r.i].tier);
    return tiers.length ? Q.TIER_NAMES[Math.max(...tiers)] : "—";
  }

  function openModal(id) { $(id).hidden = false; }
  function closeModals() { document.querySelectorAll(".modal").forEach((m) => (m.hidden = true)); if (state.status === "playing" && !busy) el.input.focus(); }
  document.addEventListener("click", (e) => {
    if (e.target.matches("[data-close]") || e.target.classList.contains("modal")) closeModals();
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeModals(); });

  // One guess per question reached: was it right?
  function questionHistory() {
    return (state.guesses || []).slice(0, PUZZLE.length).map((iso, i) => {
      const ok = PUZZLE[i].answers.includes(iso);
      return { i, right: ok ? iso : null, wrong: ok ? null : iso };
    });
  }

  function renderReview() {
    const rows = questionHistory();
    const snapIdx = state.status === "over" ? rows.length - 1 : -1;
    $("#res-review").innerHTML = rows.map(({ i, right, wrong }) => {
      const q = PUZZLE[i];
      const names = q.answers.map(nameOf).sort((a, b) => a.localeCompare(b));
      const list = names.map((n) => {
        const iso = q.answers.find((x) => nameOf(x) === n);
        return `<span class="${iso === right ? "mine" : ""}">${esc(n)}</span>`;
      }).join("");
      const you = right
        ? `<span class="you ok">✓ ${esc(nameOf(right))}</span>`
        : `<span class="you bad">✗ ${esc(nameOf(wrong))}${i === snapIdx ? " · web snapped" : ""}</span>`;
      const many = names.length > 1;
      return `<li class="${right ? "" : "snap"}">
        <div class="rq"><span class="tier t${q.tier}">${i + 1}</span><span class="qt">${esc(q.q)}</span></div>
        <div class="ra">${you}</div>
        <details${!many || (!right && names.length <= 12) ? " open" : ""}><summary>${many ? `${names.length} correct answers` : "Correct answer"}</summary><div class="answers">${list}</div></details>
      </li>`;
    }).join("") || `<li class="empty">No questions answered yet.</li>`;
  }

  function openResults() {
    $("#res-title").textContent = state.status === "won" ? (state.misses ? "WEB COMPLETE!" : "PERFECT WEB!") : `WEB #${NUM}`;
    $("#res-count").textContent = state.answers.length;
    $("#res-km").textContent = fmt(webKm(state.answers));
    $("#res-tier").textContent = tierReached().toUpperCase();
    $("#share-preview").textContent = shareText();
    renderReview();
    const s = store.get("gw:stats", { played: 0, best: 0, streak: 0 });
    $("#st-played").textContent = s.played; $("#st-best").textContent = s.best; $("#st-streak").textContent = s.streak;
    $("#name-input").value = store.get("gw:name", "");
    $("#name-form").hidden = !!state.submitted;
    openModal("#modal-results");
    loadBoard("#res-board", "#res-rank");
  }
  $("#btn-results").addEventListener("click", openResults);
  $("#btn-share").addEventListener("click", async () => {
    const text = shareText();
    try {
      if (navigator.share && matchMedia("(pointer: coarse)").matches) await navigator.share({ text });
      else { await navigator.clipboard.writeText(text); toast("Copied to clipboard!"); }
    } catch { toast("Couldn't share. Copy the text above."); }
  });

  // ── leaderboard ──
  const API = "api";
  async function loadBoard(listSel, rankSel) {
    const list = $(listSel), rank = $(rankSel);
    list.innerHTML = `<li class="empty">Loading…</li>`;
    try {
      const res = await fetch(`${API}/leaderboard?date=${DATE}&client=${encodeURIComponent(clientId)}`);
      if (!res.ok) throw new Error(res.status);
      const data = await res.json();
      renderBoard(list, rank, data);
    } catch {
      list.innerHTML = `<li class="empty">Leaderboard offline.</li>`; rank.textContent = "";
    }
  }
  function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
  function renderBoard(list, rank, data) {
    if (!data.top.length) list.innerHTML = `<li class="empty">No weavers yet today. Be the first!</li>`;
    else list.innerHTML = data.top.map((r) =>
      `<li class="${r.me ? "me" : ""}"><span class="n">${esc(r.name)}</span><span class="s">${r.score}</span><span class="k">${fmt(r.km)} km</span></li>`).join("");
    if (data.you) {
      const pct = Math.max(1, Math.round((data.you.rank / data.total) * 100));
      rank.textContent = `You're #${data.you.rank} of ${data.total} weaver${data.total === 1 ? "" : "s"} today (top ${pct}%)`;
    } else rank.textContent = data.total ? `${data.total} weaver${data.total === 1 ? "" : "s"} today` : "";
  }
  $("#name-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (state.status === "playing") return;
    const name = $("#name-input").value.trim();
    if (name.length < 2) { toast("Pick a name with 2+ characters"); return; }
    store.set("gw:name", name);
    try {
      const res = await fetch(`${API}/score`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date: DATE, clientId, name, guesses: state.guesses }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error");
      state.submitted = true; save();
      $("#name-form").hidden = true;
      toast(data.duplicate ? "Already posted today." : "Score posted!");
      loadBoard("#res-board", "#res-rank");
    } catch (err) { toast(String(err.message || err).slice(0, 80)); }
  });
  $("#btn-board").addEventListener("click", () => {
    $("#board-date").textContent = `Daily web #${NUM} · ${DATE}`;
    openModal("#modal-board"); loadBoard("#board-list", "#board-rank");
  });
  $("#btn-help").addEventListener("click", () => openModal("#modal-help"));
  $("#btn-retro").addEventListener("click", () => { retro = !retro; store.set("gw:retro", retro); resize(); toast(retro ? "Retro pixels ON" : "Retro pixels OFF", 1200); });

  // countdown to next local midnight
  setInterval(() => {
    const now = new Date(), next = new Date(now); next.setHours(24, 0, 0, 0);
    const s = Math.max(0, Math.floor((next - now) / 1000));
    $("#countdown").textContent = `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
    if (s === 0 && !isDev) setTimeout(() => location.reload(), 1500);
  }, 1000);

  // ───────────────────────── Boot ─────────────────────────
  async function boot() {
    resize();
    requestAnimationFrame(frame);
    await loadWorld();
    rebuildWeb(state.answers);
    setHud();
    const last = state.answers[state.answers.length - 1];
    if (last) {
      spider.visible = true; spider.pos = ll(last);
      view.lon = spider.pos[0]; view.lat = spider.pos[1];
    }
    if (state.status === "playing") {
      showQuestion();
      if (!store.get("gw:seenHelp", false)) { store.set("gw:seenHelp", true); openModal("#modal-help"); }
    } else {
      await finish(state.status === "won", true);
      setTimeout(openResults, 600);
    }
  }
  boot();
})();
