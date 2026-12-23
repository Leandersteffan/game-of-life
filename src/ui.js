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

    const speedValues = [
      { id: "1", label: "1", value: 1 },
      { id: "4", label: "4", value: 4 },
      { id: "12", label: "12", value: 12 },
      { id: "30", label: "30", value: 30 },
      { id: "60", label: "60", value: 60 },
      { id: "max", label: "Max", value: 0 },
    ];

    speedValues.forEach((s) => {
      const b = document.createElement("button");
      b.type = "button";
      b.dataset.speed = String(s.value);
      b.textContent = s.label;
      b.title = s.value === 0 ? "So schnell wie möglich" : s.value + " Generationen pro Sekunde";
      speeds.appendChild(b);
    });

    GOL.PRESETS.forEach((preset) => {
      const li = document.createElement("li");
      const b = document.createElement("button");
      b.type = "button";
      b.dataset.id = preset.id;
      b.setAttribute("role", "option");
      b.textContent = preset.name;
      li.appendChild(b);
      presetList.appendChild(li);
    });

    function setPlaying(playing) {
      playBtn.textContent = playing ? "Pause" : "Abspielen";
      playBtn.classList.toggle("is-on", playing);
    }

    function setWrap(wrap) {
      wrapBtn.setAttribute("aria-pressed", wrap ? "true" : "false");
    }

    function setSpeed(speed) {
      speeds.querySelectorAll("button").forEach((b) => {
        b.classList.toggle("is-on", Number(b.dataset.speed) === speed);
      });
    }

    function setPreset(id) {
      const preset = GOL.PRESETS.find((p) => p.id === id);
      if (preset) presetBtn.textContent = preset.name;
      presetList.querySelectorAll("button").forEach((b) => {
        b.setAttribute("aria-selected", b.dataset.id === id ? "true" : "false");
      });
    }

    function setStats(generation, population) {
      statGen.textContent = "Generation " + generation;
      statPop.textContent = population + (population === 1 ? " Zelle" : " Zellen");
    }

    function closePresets() {
      presetList.hidden = true;
      presetBtn.setAttribute("aria-expanded", "false");
    }

    playBtn.addEventListener("click", () => handlers.onPlay());
    stepBtn.addEventListener("click", () => handlers.onStep());
    wrapBtn.addEventListener("click", () => handlers.onWrap());
    clearBtn.addEventListener("click", () => handlers.onClear());
    randomBtn.addEventListener("click", () => handlers.onRandom());

    speeds.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      handlers.onSpeed(Number(b.dataset.speed));
    });

    presetBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const open = presetList.hidden;
      presetList.hidden = !open;
      presetBtn.setAttribute("aria-expanded", open ? "true" : "false");
    });

    presetList.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      handlers.onPreset(b.dataset.id);
      closePresets();
    });

    document.addEventListener("click", () => closePresets());

    return { setPlaying, setWrap, setSpeed, setPreset, setStats, closePresets };
  }

  GOL.createUi = createUi;
})(window.GOL = window.GOL || {});
