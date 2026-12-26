(function (GOL) {
  function $(id) {
    return document.getElementById(id);
  }

  function createUi(handlers) {
    const playBtn = $("playBtn");
    const stepBtn = $("stepBtn");
    const wrapBtn = $("wrapBtn");
    const clearBtn = $("clearBtn");
    const randomBtn = $("randomBtn");
    const presetBtn = $("presetBtn");
    const presetList = $("presetList");
    const speeds = $("speeds");
    const statGen = $("statGen");
    const statPop = $("statPop");
    const zoomInBtn = $("zoomInBtn");
    const zoomOutBtn = $("zoomOutBtn");
    const zoomLabel = $("zoomLabel");
    const fitBtn = $("fitBtn");
    const themeBtn = $("themeBtn");

    const speedValues = [
      { label: "1", value: 1 },
      { label: "4", value: 4 },
      { label: "12", value: 12 },
      { label: "30", value: 30 },
      { label: "60", value: 60 },
      { label: "Max", value: 0 },
    ];

    speedValues.forEach((s) => {
      const b = document.createElement("button");
      b.type = "button";
      b.dataset.speed = String(s.value);
      b.textContent = s.label;
      b.title = s.value === 0 ? "As fast as possible" : s.value + " generations per second";
      speeds.appendChild(b);
    });

    GOL.PRESETS.forEach((preset) => {
      const li = document.createElement("li");
      li.setAttribute("role", "none");
      const b = document.createElement("button");
      b.type = "button";
      b.dataset.id = preset.id;
      b.setAttribute("role", "menuitemradio");
      b.setAttribute("aria-checked", "false");
      b.tabIndex = -1;
      b.textContent = preset.name;
      li.appendChild(b);
      presetList.appendChild(li);
    });

    const presetItems = Array.from(presetList.querySelectorAll("button"));

    // A mouse click should not leave focus on a button: Space would then
    // press that button again instead of starting or pausing the board.
    document.querySelectorAll("button").forEach((b) => {
      b.addEventListener("mousedown", (e) => e.preventDefault());
    });
    presetList.addEventListener("mousedown", (e) => e.preventDefault());

    function setPlaying(playing) {
      playBtn.textContent = playing ? "Pause" : "Play";
      playBtn.classList.toggle("is-on", playing);
    }

    function setWrap(wrap) {
      wrapBtn.setAttribute("aria-pressed", wrap ? "true" : "false");
    }

    function setSpeed(speed) {
      speeds.querySelectorAll("button").forEach((b) => {
        const on = Number(b.dataset.speed) === speed;
        b.classList.toggle("is-on", on);
        b.setAttribute("aria-pressed", on ? "true" : "false");
      });
    }

    function setPreset(id) {
      const preset = GOL.PRESETS.find((p) => p.id === id);
      if (preset) presetBtn.textContent = preset.name;
      presetItems.forEach((b) => {
        b.setAttribute("aria-checked", b.dataset.id === id ? "true" : "false");
      });
    }

    function setGeneration(generation) {
      statGen.textContent = "Generation " + generation;
    }

    function setPopulation(population) {
      statPop.textContent = population.toLocaleString("en-US") + (population === 1 ? " cell" : " cells");
    }

    function setStats(generation, population) {
      setGeneration(generation);
      setPopulation(population);
    }

    function setZoom(zoom) {
      zoomLabel.textContent = (zoom < 10 ? zoom.toFixed(1) : String(Math.round(zoom))) + "×";
    }

    function setTheme(name) {
      themeBtn.setAttribute("aria-label", name === "light" ? "Switch to dark theme" : "Switch to light theme");
    }

    // ------------------------------------------------------------ preset menu

    function presetsOpen() {
      return !presetList.hidden;
    }

    function openPresets(focusItem) {
      presetList.hidden = false;
      presetBtn.setAttribute("aria-expanded", "true");
      if (focusItem) {
        const checked = presetItems.find((b) => b.getAttribute("aria-checked") === "true");
        (checked || presetItems[0]).focus();
      }
    }

    function closePresets(returnFocus) {
      if (!presetsOpen()) return;
      presetList.hidden = true;
      presetBtn.setAttribute("aria-expanded", "false");
      if (returnFocus) presetBtn.focus();
    }

    presetBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      // e.detail is 0 when the button was pressed from the keyboard.
      if (presetsOpen()) closePresets(false);
      else openPresets(e.detail === 0);
    });

    presetBtn.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        openPresets(true);
      }
    });

    presetList.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      e.stopPropagation();
      handlers.onPreset(b.dataset.id);
      closePresets(e.detail === 0);
    });

    presetList.addEventListener("keydown", (e) => {
      const i = presetItems.indexOf(document.activeElement);
      const n = presetItems.length;
      let next = -1;
      if (e.key === "ArrowDown") next = (i + 1) % n;
      else if (e.key === "ArrowUp") next = (i - 1 + n) % n;
      else if (e.key === "Home") next = 0;
      else if (e.key === "End") next = n - 1;
      else if (e.key === "Escape") {
        e.preventDefault();
        closePresets(true);
        return;
      } else if (e.key === "Tab") {
        closePresets(false);
        return;
      }
      if (next >= 0) {
        e.preventDefault();
        presetItems[next].focus();
      }
    });

    document.addEventListener("click", () => closePresets(false));
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closePresets(presetList.contains(document.activeElement));
    });

    // ---------------------------------------------------------------- buttons

    playBtn.addEventListener("click", () => handlers.onPlay());
    stepBtn.addEventListener("click", () => handlers.onStep());
    wrapBtn.addEventListener("click", () => handlers.onWrap());
    clearBtn.addEventListener("click", () => handlers.onClear());
    randomBtn.addEventListener("click", () => handlers.onRandom());
    zoomInBtn.addEventListener("click", () => handlers.onZoomIn());
    zoomOutBtn.addEventListener("click", () => handlers.onZoomOut());
    fitBtn.addEventListener("click", () => handlers.onFit());
    themeBtn.addEventListener("click", () => handlers.onTheme());

    speeds.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      handlers.onSpeed(Number(b.dataset.speed));
    });

    return {
      setPlaying,
      setWrap,
      setSpeed,
      setPreset,
      setStats,
      setGeneration,
      setPopulation,
      setZoom,
      setTheme,
      closePresets,
    };
  }

  GOL.createUi = createUi;
})(window.GOL = window.GOL || {});
