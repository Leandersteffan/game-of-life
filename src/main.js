(function (GOL) {
  const WORLD = 1024;
  const canvas = document.getElementById("view");
  const fallback = document.getElementById("fallback");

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

  const camera = { cx: WORLD / 2, cy: WORLD / 2, zoom: 1 };
  let dpr = 1;
  let playing = false;
  let speed = 30;
  let acc = 0;
  let last = performance.now();
  let statsTick = 0;
  let currentPreset = "soup";

  const pointer = {
    drawing: false,
    panning: false,
    paintValue: 1,
    lastX: 0,
    lastY: 0,
    panX: 0,
    panY: 0,
  };

  function viewSize() {
    return { w: canvas.clientWidth, h: canvas.clientHeight };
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

  function minZoom() {
    const { w, h } = viewSize();
    return Math.min(w / WORLD, h / WORLD) * 0.92;
  }

  function clampCamera() {
    const zMin = minZoom();
    camera.zoom = Math.min(28, Math.max(zMin, camera.zoom));
    camera.cx = Math.min(WORLD, Math.max(0, camera.cx));
    camera.cy = Math.min(WORLD, Math.max(0, camera.cy));
  }

  function fitWorld() {
    camera.cx = WORLD / 2;
    camera.cy = WORLD / 2;
    camera.zoom = minZoom();
    clampCamera();
  }

  function focusPattern(pattern, pad) {
    if (!pattern || !pattern.cells.length) {
      fitWorld();
      return;
    }
    let minX = WORLD;
    let minY = WORLD;
    let maxX = 0;
    let maxY = 0;
    const ox = Math.floor((WORLD - pattern.width) / 2);
    const oy = Math.floor((WORLD - pattern.height) / 2);
    minX = ox;
    minY = oy;
    maxX = ox + pattern.width;
    maxY = oy + pattern.height;
    const { w, h } = viewSize();
    const pw = maxX - minX + pad * 2;
    const ph = maxY - minY + pad * 2;
    camera.cx = (minX + maxX) / 2;
    camera.cy = (minY + maxY) / 2;
    camera.zoom = Math.min(w / pw, h / ph);
    clampCamera();
  }

  function screenToWorld(sx, sy) {
    const { w, h } = viewSize();
    return {
      x: (sx - w / 2) / camera.zoom + camera.cx,
      y: (sy - h / 2) / camera.zoom + camera.cy,
    };
  }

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

  function refreshStats() {
    ui.setStats(sim.generation, sim.population());
  }

  function applyPreset(id) {
    const preset = GOL.PRESETS.find((p) => p.id === id) || GOL.PRESETS[0];
    currentPreset = preset.id;
    playing = false;
    acc = 0;
    sim.setWrap(preset.wrap);
    speed = preset.speed;
    ui.setPlaying(false);
    ui.setWrap(preset.wrap);
    ui.setSpeed(speed);
    ui.setPreset(preset.id);

    let pattern = preset.pattern || null;
    if (preset.build) pattern = preset.build();
    if (preset.soup) {
      fillSoup(preset.soup);
      fitWorld();
    } else if (preset.empty) {
      sim.clear();
      fitWorld();
    } else if (pattern) {
      stamp(pattern);
      if (preset.fit === "pattern") focusPattern(pattern, preset.pad || 24);
      else fitWorld();
    }
    refreshStats();
  }

  const ui = GOL.createUi({
    onPlay() {
      playing = !playing;
      ui.setPlaying(playing);
    },
    onStep() {
      playing = false;
      ui.setPlaying(false);
      sim.step();
      refreshStats();
    },
    onWrap() {
      sim.setWrap(!sim.wrap);
      ui.setWrap(sim.wrap);
    },
    onClear() {
      playing = false;
      ui.setPlaying(false);
      sim.clear();
      refreshStats();
    },
    onRandom() {
      playing = false;
      ui.setPlaying(false);
      fillSoup(0.3);
      currentPreset = "soup";
      ui.setPreset("soup");
      refreshStats();
    },
    onSpeed(value) {
      speed = value;
      ui.setSpeed(speed);
    },
    onPreset(id) {
      applyPreset(id);
    },
  });

  function paintLine(x0, y0, x1, y1, value) {
    let dx = Math.abs(x1 - x0);
    let dy = Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx - dy;
    let x = x0;
    let y = y0;
    while (true) {
      sim.paint(x, y, value);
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

  canvas.addEventListener("contextmenu", (e) => e.preventDefault());

  canvas.addEventListener("pointerdown", (e) => {
    canvas.setPointerCapture(e.pointerId);
    const pan = e.button === 1 || e.button === 2 || e.shiftKey;
    if (pan) {
      pointer.panning = true;
      pointer.panX = e.clientX;
      pointer.panY = e.clientY;
      canvas.style.cursor = "grabbing";
      return;
    }
    if (e.button !== 0) return;
    const rect = canvas.getBoundingClientRect();
    const world = screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
    const cx = Math.floor(world.x);
    const cy = Math.floor(world.y);
    pointer.drawing = true;
    pointer.paintValue = sim.getCell(cx, cy) ? 0 : 1;
    pointer.lastX = cx;
    pointer.lastY = cy;
    sim.paint(cx, cy, pointer.paintValue);
    refreshStats();
  });

  canvas.addEventListener("pointermove", (e) => {
    if (pointer.panning) {
      const dx = e.clientX - pointer.panX;
      const dy = e.clientY - pointer.panY;
      pointer.panX = e.clientX;
      pointer.panY = e.clientY;
      camera.cx -= dx / camera.zoom;
      camera.cy -= dy / camera.zoom;
      clampCamera();
      return;
    }
    if (!pointer.drawing) return;
    const rect = canvas.getBoundingClientRect();
    const world = screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
    const cx = Math.floor(world.x);
    const cy = Math.floor(world.y);
    paintLine(pointer.lastX, pointer.lastY, cx, cy, pointer.paintValue);
    pointer.lastX = cx;
    pointer.lastY = cy;
  });

  function endPointer() {
    if (pointer.drawing) refreshStats();
    pointer.drawing = false;
    pointer.panning = false;
    canvas.style.cursor = "crosshair";
  }

  canvas.addEventListener("pointerup", endPointer);
  canvas.addEventListener("pointercancel", endPointer);

  canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const before = screenToWorld(sx, sy);
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      camera.zoom *= factor;
      clampCamera();
      const after = screenToWorld(sx, sy);
      camera.cx += before.x - after.x;
      camera.cy += before.y - after.y;
      clampCamera();
    },
    { passive: false }
  );

  window.addEventListener("keydown", (e) => {
    if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA")) return;
    if (e.code === "Space") {
      e.preventDefault();
      playing = !playing;
      ui.setPlaying(playing);
    } else if (e.key === "." || e.key === "ArrowRight") {
      playing = false;
      ui.setPlaying(false);
      sim.step();
      refreshStats();
    } else if (e.key === "c" || e.key === "C") {
      playing = false;
      ui.setPlaying(false);
      sim.clear();
      refreshStats();
    } else if (e.key === "r" || e.key === "R") {
      playing = false;
      ui.setPlaying(false);
      fillSoup(0.3);
      refreshStats();
    }
  });

  window.addEventListener("resize", () => {
    resize();
    clampCamera();
  });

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

  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    resize();
    runStepsForFrame(dt);
    renderer.draw(sim.getTexture(), camera, WORLD, WORLD, canvas.width, canvas.height, dpr);
    statsTick += 1;
    if (playing && statsTick % 8 === 0) refreshStats();
    requestAnimationFrame(frame);
  }

  resize();
  applyPreset("soup");
  requestAnimationFrame(frame);

  window.life = {
    sim,
    camera,
    applyPreset,
    setPlaying(value) {
      playing = !!value;
      ui.setPlaying(playing);
    },
    setSpeed(value) {
      speed = value;
      ui.setSpeed(speed);
    },
    step(n) {
      sim.steps(n || 1);
      refreshStats();
    },
    stats() {
      return { generation: sim.generation, population: sim.population(), wrap: sim.wrap, playing, speed };
    },
  };
})(window.GOL = window.GOL || {});
