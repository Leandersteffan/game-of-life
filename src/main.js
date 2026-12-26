(function (GOL) {
  const WORLD = 1024;
  const MAX_ZOOM = 40;
  const THEME_KEY = "gol-theme";
  const canvas = document.getElementById("view");
  const fallback = document.getElementById("fallback");
  const bar = document.querySelector(".bar");
  const topItems = [document.querySelector(".mark"), document.querySelector(".view-tools")];

  const gl = canvas.getContext("webgl2", {
    antialias: false,
    alpha: false,
    depth: false,
    stencil: false,
    preserveDrawingBuffer: false,
  });

  if (!gl) {
    fallback.hidden = false;
    return;
  }

  const sim = GOL.createSim(gl, WORLD, WORLD);
  const renderer = GOL.createRenderer(gl);

  // cx, cy: the cell at the centre of the canvas. zoom: CSS pixels per cell.
  const camera = { cx: WORLD / 2, cy: WORLD / 2, zoom: 1 };
  let anim = null; // a camera move in progress, see updateCamera
  let inertia = null; // { vx, vy } in CSS pixels per millisecond
  let dpr = 1;
  let barHeight = 0;
  let topInset = 0;

  function measureChrome() {
    barHeight = bar.getBoundingClientRect().height;
    topInset = Math.max(...topItems.map((el) => el.getBoundingClientRect().bottom)) + 8;
  }
  measureChrome();

  let playing = false;
  let speed = 30;
  let acc = 0;
  let last = performance.now();
  let currentPreset = "soup";

  let theme = null;
  let themeVersion = 0;
  let lastDrawKey = "";
  let shownGeneration = -1;
  let shownZoom = -1;
  let countedVersion = -1;
  let lastCountAt = 0;

  // ---------------------------------------------------------------- geometry

  function mod(a, n) {
    return ((a % n) + n) % n;
  }

  function viewSize() {
    return { w: canvas.clientWidth, h: canvas.clientHeight };
  }

  // The part of the canvas that the title, the view tools and the control bar leave free.
  function visibleRect() {
    const { w, h } = viewSize();
    const y1 = Math.max(h * 0.5, h - barHeight);
    const y0 = Math.min(topInset, y1 * 0.25);
    return { x0: 0, y0, x1: w, y1 };
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.floor(canvas.clientWidth * dpr));
    const h = Math.max(1, Math.floor(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
  }

  function fitZoom() {
    const r = visibleRect();
    return Math.min((r.x1 - r.x0) / WORLD, (r.y1 - r.y0) / WORLD) * 0.94;
  }

  function clampZoom(z) {
    return Math.min(MAX_ZOOM, Math.max(fitZoom() * 0.6, z));
  }

  // Keeps part of the board on screen. If the board is smaller than the view
  // along an axis, it stays centred on that axis.
  function clampAxis(c, z, full, v0, v1) {
    const len = v1 - v0;
    if (WORLD * z <= len) return WORLD / 2 - ((v0 + v1) / 2 - full / 2) / z;
    const margin = len * 0.35;
    const lo = (full / 2 - v0 - margin) / z;
    const hi = WORLD - (v1 - margin - full / 2) / z;
    return Math.min(hi, Math.max(lo, c));
  }

  function clampCamera(cam) {
    cam = cam || camera;
    cam.zoom = clampZoom(cam.zoom);
    if (sim.wrap) {
      cam.cx = mod(cam.cx, WORLD);
      cam.cy = mod(cam.cy, WORLD);
      return cam;
    }
    const { w, h } = viewSize();
    const r = visibleRect();
    cam.cx = clampAxis(cam.cx, cam.zoom, w, r.x0, r.x1);
    cam.cy = clampAxis(cam.cy, cam.zoom, h, r.y0, r.y1);
    return cam;
  }

  // The camera that shows world point (wx, wy) in the middle of the visible area.
  function cameraFor(wx, wy, zoom) {
    const { w, h } = viewSize();
    const r = visibleRect();
    return {
      cx: wx - ((r.x0 + r.x1) / 2 - w / 2) / zoom,
      cy: wy - ((r.y0 + r.y1) / 2 - h / 2) / zoom,
      zoom,
    };
  }

  function screenToWorld(sx, sy) {
    const { w, h } = viewSize();
    return {
      x: (sx - w / 2) / camera.zoom + camera.cx,
      y: (sy - h / 2) / camera.zoom + camera.cy,
    };
  }

  // A cell on the board, or null if (x, y) lies outside a closed board.
  function normalizeCell(x, y) {
    if (sim.wrap) return { x: mod(x, WORLD), y: mod(y, WORLD) };
    if (x < 0 || y < 0 || x >= WORLD || y >= WORLD) return null;
    return { x, y };
  }

  function localPoint(e) {
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  // ------------------------------------------------------------ camera moves

  // Zooms by factor, keeping the cell under screen point (sx, sy) in place.
  // Repeated calls add up, so fast wheel input keeps its full effect.
  function zoomAt(sx, sy, factor) {
    const base = anim && anim.type === "anchor" ? anim.zoom : camera.zoom;
    const p = screenToWorld(sx, sy);
    anim = { type: "anchor", zoom: clampZoom(base * factor), sx, sy, wx: p.x, wy: p.y };
    inertia = null;
  }

  function zoomCenter(factor) {
    const r = visibleRect();
    zoomAt((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, factor);
  }

  function flyTo(target) {
    const t = clampCamera({ cx: target.cx, cy: target.cy, zoom: target.zoom });
    anim = { type: "to", cx: t.cx, cy: t.cy, zoom: t.zoom };
    inertia = null;
  }

  function panBy(dx, dy) {
    const base = anim && anim.type === "to" ? anim : camera;
    flyTo({ cx: base.cx + dx / base.zoom, cy: base.cy + dy / base.zoom, zoom: base.zoom });
  }

  function fitWorld(animated) {
    const t = cameraFor(WORLD / 2, WORLD / 2, fitZoom());
    if (animated) {
      flyTo(t);
    } else {
      anim = null;
      inertia = null;
      Object.assign(camera, t);
      clampCamera();
    }
  }

  function focusPattern(pattern, pad) {
    if (!pattern || !pattern.cells.length) {
      fitWorld(false);
      return;
    }
    const ox = Math.floor((WORLD - pattern.width) / 2);
    const oy = Math.floor((WORLD - pattern.height) / 2);
    const r = visibleRect();
    const zoom = Math.min((r.x1 - r.x0) / (pattern.width + pad * 2), (r.y1 - r.y0) / (pattern.height + pad * 2));
    anim = null;
    inertia = null;
    Object.assign(camera, cameraFor(ox + pattern.width / 2, oy + pattern.height / 2, zoom));
    clampCamera();
  }

  function updateCamera(dt) {
    if (anim) {
      const k = 1 - Math.exp(-dt / 0.085);
      if (anim.type === "anchor") {
        camera.zoom *= Math.pow(anim.zoom / camera.zoom, k);
        const done = Math.abs(Math.log(anim.zoom / camera.zoom)) < 0.002;
        if (done) camera.zoom = anim.zoom;
        const { w, h } = viewSize();
        camera.cx = anim.wx - (anim.sx - w / 2) / camera.zoom;
        camera.cy = anim.wy - (anim.sy - h / 2) / camera.zoom;
        if (done) anim = null;
      } else {
        let dx = anim.cx - camera.cx;
        let dy = anim.cy - camera.cy;
        if (sim.wrap) {
          dx -= WORLD * Math.round(dx / WORLD);
          dy -= WORLD * Math.round(dy / WORLD);
        }
        camera.zoom *= Math.pow(anim.zoom / camera.zoom, k);
        camera.cx += dx * k;
        camera.cy += dy * k;
        const close =
          Math.abs(Math.log(anim.zoom / camera.zoom)) < 0.002 &&
          Math.abs(dx * camera.zoom) < 0.5 &&
          Math.abs(dy * camera.zoom) < 0.5;
        if (close) {
          camera.cx = anim.cx;
          camera.cy = anim.cy;
          camera.zoom = anim.zoom;
          anim = null;
        }
      }
      clampCamera();
    }

    if (inertia) {
      const ms = dt * 1000;
      camera.cx -= (inertia.vx * ms) / camera.zoom;
      camera.cy -= (inertia.vy * ms) / camera.zoom;
      const decay = Math.exp(-ms / 320);
      inertia.vx *= decay;
      inertia.vy *= decay;
      if (Math.hypot(inertia.vx, inertia.vy) < 0.01) inertia = null;
      clampCamera();
    }
  }

  // ------------------------------------------------------------------- board

  function stamp(pattern) {
    const cells = new Uint8Array(WORLD * WORLD);
    const ox = Math.floor((WORLD - pattern.width) / 2);
    const oy = Math.floor((WORLD - pattern.height) / 2);
    for (const [x, y] of pattern.cells) {
      const px = ox + x;
      const py = oy + y;
      if (px >= 0 && py >= 0 && px < WORLD && py < WORLD) cells[py * WORLD + px] = 1;
    }
    sim.loadCells(cells);
  }

  function fillSoup(density) {
    const cells = new Uint8Array(WORLD * WORLD);
    for (let i = 0; i < cells.length; i++) cells[i] = Math.random() < density ? 1 : 0;
    sim.loadCells(cells);
  }

  function setPlaying(value) {
    playing = !!value;
    acc = 0;
    ui.setPlaying(playing);
  }

  function setSpeed(value) {
    speed = value;
    ui.setSpeed(speed);
  }

  function setPresetLabel(id) {
    currentPreset = id;
    ui.setPreset(id);
  }

  function applyPreset(id) {
    const preset = GOL.PRESETS.find((p) => p.id === id) || GOL.PRESETS[0];
    setPlaying(false);
    sim.setWrap(preset.wrap);
    ui.setWrap(preset.wrap);
    setSpeed(preset.speed);
    setPresetLabel(preset.id);

    let pattern = preset.pattern || null;
    if (preset.build) pattern = preset.build();
    if (preset.soup) {
      fillSoup(preset.soup);
      fitWorld(false);
    } else if (preset.empty) {
      sim.clear();
      fitWorld(false);
    } else if (pattern) {
      stamp(pattern);
      if (preset.fit === "pattern") focusPattern(pattern, preset.pad || 24);
      else fitWorld(false);
    }
  }

  // ------------------------------------------------------------------- theme

  function parseColor(str) {
    let s = str.trim().replace(/^#/, "");
    if (s.length === 3) s = s.replace(/./g, (c) => c + c);
    const n = parseInt(s, 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }

  // The board colours live in styles.css, next to the colours of the page.
  function readTheme() {
    const s = getComputedStyle(document.documentElement);
    return {
      bg: parseColor(s.getPropertyValue("--board-bg")),
      outside: parseColor(s.getPropertyValue("--board-outside")),
      grid: parseColor(s.getPropertyValue("--board-grid")),
      live: parseColor(s.getPropertyValue("--board-live")),
    };
  }

  function storedTheme() {
    try {
      const t = localStorage.getItem(THEME_KEY);
      return t === "light" || t === "dark" ? t : null;
    } catch (e) {
      return null;
    }
  }

  function currentThemeName() {
    return document.documentElement.dataset.theme === "light" ? "light" : "dark";
  }

  function setTheme(name, remember) {
    document.documentElement.dataset.theme = name;
    if (remember) {
      try {
        localStorage.setItem(THEME_KEY, name);
      } catch (e) {
        // Storage may be blocked. The choice then lasts until reload.
      }
    }
    theme = readTheme();
    themeVersion += 1;
    ui.setTheme(name);
  }

  // ----------------------------------------------------------------- actions

  const actions = {
    togglePlay() {
      setPlaying(!playing);
    },
    step() {
      setPlaying(false);
      sim.step();
    },
    clear() {
      setPlaying(false);
      sim.clear();
      setPresetLabel("empty");
    },
    random() {
      setPlaying(false);
      fillSoup(0.3);
      setPresetLabel("soup");
    },
    toggleWrap() {
      sim.setWrap(!sim.wrap);
      ui.setWrap(sim.wrap);
      anim = null;
      clampCamera();
    },
    setSpeed,
    preset: applyPreset,
    zoomIn() {
      zoomCenter(1.5);
    },
    zoomOut() {
      zoomCenter(1 / 1.5);
    },
    fit() {
      fitWorld(true);
    },
    toggleTheme() {
      setTheme(currentThemeName() === "light" ? "dark" : "light", true);
    },
  };

  const ui = GOL.createUi({
    onPlay: actions.togglePlay,
    onStep: actions.step,
    onWrap: actions.toggleWrap,
    onClear: actions.clear,
    onRandom: actions.random,
    onSpeed: actions.setSpeed,
    onPreset: actions.preset,
    onZoomIn: actions.zoomIn,
    onZoomOut: actions.zoomOut,
    onFit: actions.fit,
    onTheme: actions.toggleTheme,
  });

  // ------------------------------------------------------------------- input

  // idle | draw | pan | pendingTouch | gesture | blocked
  let mode = "idle";
  let stroke = null; // { value, lastX, lastY }
  let pendingTouch = null; // { id, x, y }: a finger that may start a stroke or a pinch
  let gesture = null; // { dist, zoom, wx, wy }
  let pan = null; // { x, y, t, vx, vy }
  let hoverPoint = null; // mouse position on the canvas, for the hover cell
  const pointers = new Map();

  function paintCell(x, y, value) {
    const c = normalizeCell(x, y);
    if (c) sim.paint(c.x, c.y, value);
  }

  function paintLine(x0, y0, x1, y1, value) {
    const dx = Math.abs(x1 - x0);
    const dy = Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx - dy;
    let x = x0;
    let y = y0;
    while (true) {
      paintCell(x, y, value);
      if (x === x1 && y === y1) break;
      const e2 = 2 * err;
      if (e2 > -dy) {
        err -= dy;
        x += sx;
      }
      if (e2 < dx) {
        err += dx;
        y += sy;
      }
    }
  }

  // A stroke that starts on a live cell erases; one that starts on a dead cell paints.
  function startStroke(sx, sy) {
    const p = screenToWorld(sx, sy);
    const x = Math.floor(p.x);
    const y = Math.floor(p.y);
    const c = normalizeCell(x, y);
    const value = c && sim.getCell(c.x, c.y) ? 0 : 1;
    mode = "draw";
    stroke = { value, lastX: x, lastY: y };
    paintCell(x, y, value);
  }

  function continueStroke(sx, sy) {
    const p = screenToWorld(sx, sy);
    const x = Math.floor(p.x);
    const y = Math.floor(p.y);
    paintLine(stroke.lastX, stroke.lastY, x, y, stroke.value);
    stroke.lastX = x;
    stroke.lastY = y;
  }

  function startPan(p) {
    mode = "pan";
    anim = null;
    inertia = null;
    pan = { x: p.x, y: p.y, t: performance.now(), vx: 0, vy: 0 };
    canvas.style.cursor = "grabbing";
  }

  function movePan(p) {
    const dx = p.x - pan.x;
    const dy = p.y - pan.y;
    camera.cx -= dx / camera.zoom;
    camera.cy -= dy / camera.zoom;
    clampCamera();
    const now = performance.now();
    const dtm = Math.max(1, now - pan.t);
    pan.vx = pan.vx * 0.6 + (dx / dtm) * 0.4;
    pan.vy = pan.vy * 0.6 + (dy / dtm) * 0.4;
    pan.x = p.x;
    pan.y = p.y;
    pan.t = now;
  }

  function endPan() {
    const recent = performance.now() - pan.t < 60;
    if (recent && Math.hypot(pan.vx, pan.vy) > 0.25) inertia = { vx: pan.vx, vy: pan.vy };
    pan = null;
    canvas.style.cursor = "";
  }

  function twoFingers() {
    const it = pointers.values();
    const a = it.next().value;
    const b = it.next().value;
    return { mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, dist: Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)) };
  }

  function startGesture() {
    const t = twoFingers();
    const p = screenToWorld(t.mx, t.my);
    gesture = { dist: t.dist, zoom: camera.zoom, wx: p.x, wy: p.y };
    mode = "gesture";
    pendingTouch = null;
    stroke = null;
    anim = null;
    inertia = null;
  }

  // Pinch to zoom, move both fingers to pan: the cell under the midpoint follows the midpoint.
  function moveGesture() {
    const t = twoFingers();
    const { w, h } = viewSize();
    camera.zoom = clampZoom((gesture.zoom * t.dist) / gesture.dist);
    camera.cx = gesture.wx - (t.mx - w / 2) / camera.zoom;
    camera.cy = gesture.wy - (t.my - h / 2) / camera.zoom;
    clampCamera();
  }

  canvas.addEventListener("contextmenu", (e) => e.preventDefault());

  canvas.addEventListener("pointerdown", (e) => {
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch (err) {
      // The pointer may already be gone.
    }
    const p = localPoint(e);
    pointers.set(e.pointerId, p);
    inertia = null;

    if (e.pointerType === "touch") {
      hoverPoint = null;
      if (pointers.size === 1 && mode === "idle") {
        // Wait: this finger draws once it moves, unless a second finger turns it into a pinch.
        mode = "pendingTouch";
        pendingTouch = { id: e.pointerId, x: p.x, y: p.y };
      } else if (pointers.size === 2 && (mode === "pendingTouch" || mode === "draw")) {
        startGesture();
      }
      return;
    }

    if (mode !== "idle") return;
    if (e.button === 1 || e.button === 2 || (e.button === 0 && e.shiftKey)) {
      e.preventDefault();
      startPan(p);
    } else if (e.button === 0) {
      startStroke(p.x, p.y);
    }
  });

  canvas.addEventListener("pointermove", (e) => {
    const p = localPoint(e);
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, p);
    if (e.pointerType !== "touch") hoverPoint = p;

    if (mode === "pan") {
      movePan(p);
    } else if (mode === "draw") {
      continueStroke(p.x, p.y);
    } else if (mode === "gesture") {
      if (pointers.size >= 2) moveGesture();
    } else if (mode === "pendingTouch" && pendingTouch && e.pointerId === pendingTouch.id) {
      if (Math.hypot(p.x - pendingTouch.x, p.y - pendingTouch.y) > 8) {
        startStroke(pendingTouch.x, pendingTouch.y);
        continueStroke(p.x, p.y);
        pendingTouch = null;
      }
    }
  });

  function endPointer(e) {
    pointers.delete(e.pointerId);
    if (mode === "pendingTouch") {
      // A tap toggles one cell.
      if (e.type === "pointerup" && pendingTouch && e.pointerId === pendingTouch.id) {
        startStroke(pendingTouch.x, pendingTouch.y);
      }
      pendingTouch = null;
      stroke = null;
      mode = pointers.size ? "blocked" : "idle";
    } else if (mode === "draw") {
      stroke = null;
      mode = pointers.size ? "blocked" : "idle";
    } else if (mode === "pan") {
      endPan();
      mode = "idle";
    } else if (mode === "gesture") {
      if (pointers.size < 2) {
        gesture = null;
        mode = pointers.size ? "blocked" : "idle";
      }
    } else if (mode === "blocked" && pointers.size === 0) {
      mode = "idle";
    }
  }

  canvas.addEventListener("pointerup", endPointer);
  canvas.addEventListener("pointercancel", endPointer);
  canvas.addEventListener("pointerleave", (e) => {
    if (e.pointerType !== "touch") hoverPoint = null;
  });

  canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      let dy = e.deltaY;
      if (e.deltaMode === 1) dy *= 16;
      else if (e.deltaMode === 2) dy *= viewSize().h;
      dy = Math.max(-400, Math.min(400, dy));
      // Pinching on a trackpad arrives as a wheel event with ctrlKey and small deltas.
      const rate = e.ctrlKey ? 0.01 : 0.0018;
      const p = localPoint(e);
      zoomAt(p.x, p.y, Math.exp(-dy * rate));
    },
    { passive: false }
  );

  window.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
    if (t && t.closest && t.closest('[role="menu"]')) return;
    // A focused button handles Space and Enter itself.
    if (t && t.tagName === "BUTTON" && (e.key === " " || e.key === "Enter")) return;

    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const step = 140;
    switch (key) {
      case " ":
        e.preventDefault();
        if (!e.repeat) actions.togglePlay();
        break;
      case ".":
      case "ArrowRight":
        e.preventDefault();
        actions.step();
        break;
      case "c":
        actions.clear();
        break;
      case "r":
        actions.random();
        break;
      case "t":
        actions.toggleTheme();
        break;
      case "f":
      case "0":
        actions.fit();
        break;
      case "+":
      case "=":
        actions.zoomIn();
        break;
      case "-":
      case "_":
        actions.zoomOut();
        break;
      case "w":
        panBy(0, -step);
        break;
      case "s":
        panBy(0, step);
        break;
      case "a":
        panBy(-step, 0);
        break;
      case "d":
        panBy(step, 0);
        break;
      default:
        return;
    }
  });

  window.addEventListener("resize", () => {
    resize();
    measureChrome();
    clampCamera();
  });

  if (window.ResizeObserver) {
    const ro = new ResizeObserver(() => {
      measureChrome();
      clampCamera();
    });
    ro.observe(bar);
    topItems.forEach((el) => ro.observe(el));
  }

  if (window.matchMedia) {
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    const follow = () => {
      if (!storedTheme()) setTheme(mq.matches ? "light" : "dark", false);
    };
    if (mq.addEventListener) mq.addEventListener("change", follow);
    else if (mq.addListener) mq.addListener(follow);
  }

  // -------------------------------------------------------------------- loop

  function runStepsForFrame(dt) {
    if (!playing) return;
    if (speed === 0) {
      const budget = 7;
      const t0 = performance.now();
      let n = 0;
      while (performance.now() - t0 < budget && n < 96) {
        sim.step();
        n += 1;
      }
      return;
    }
    acc += dt * speed;
    let n = 0;
    const cap = Math.max(8, speed);
    while (acc >= 1 && n < cap) {
      sim.step();
      acc -= 1;
      n += 1;
    }
    if (acc > 2) acc = 0;
  }

  // The population is counted on the GPU and read back without stalling,
  // a few times a second while running and after each change while paused.
  function updateStats(now) {
    const res = sim.pollCount();
    if (res) {
      countedVersion = res.version;
      ui.setPopulation(res.population);
    }
    if (sim.version !== countedVersion && !sim.countPending && (!playing || now - lastCountAt > 250)) {
      sim.requestCount();
      lastCountAt = now;
    }
    if (sim.generation !== shownGeneration) {
      shownGeneration = sim.generation;
      ui.setGeneration(shownGeneration);
    }
    if (camera.zoom !== shownZoom) {
      shownZoom = camera.zoom;
      ui.setZoom(camera.zoom);
    }
  }

  function hoverCell() {
    if (!hoverPoint || mode === "pan" || mode === "gesture") return null;
    const p = screenToWorld(hoverPoint.x, hoverPoint.y);
    return normalizeCell(Math.floor(p.x), Math.floor(p.y));
  }

  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    resize();
    updateCamera(dt);
    runStepsForFrame(dt);

    // Draw only when something on screen changed.
    const hover = hoverCell();
    const key = [
      sim.version,
      camera.cx,
      camera.cy,
      camera.zoom,
      hover ? hover.x + ":" + hover.y : "",
      themeVersion,
      canvas.width,
      canvas.height,
      dpr,
      sim.wrap,
    ].join(",");
    if (key !== lastDrawKey) {
      lastDrawKey = key;
      if (camera.zoom * dpr < 2.5) sim.prepareMips();
      renderer.draw({
        texture: sim.getTexture(),
        camera,
        worldW: WORLD,
        worldH: WORLD,
        canvasW: canvas.width,
        canvasH: canvas.height,
        dpr,
        wrap: sim.wrap,
        hover,
        theme,
      });
    }

    updateStats(now);
    requestAnimationFrame(frame);
  }

  setTheme(currentThemeName(), false);
  resize();
  applyPreset("soup");
  requestAnimationFrame(frame);

  window.life = {
    sim,
    camera,
    actions,
    applyPreset,
    setPlaying,
    setSpeed,
    step(n) {
      sim.steps(n || 1);
    },
    stats() {
      return { generation: sim.generation, population: sim.population(), wrap: sim.wrap, playing, speed, preset: currentPreset };
    },
  };
})(window.GOL = window.GOL || {});
