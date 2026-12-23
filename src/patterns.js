(function (GOL) {
  function parseGrid(text) {
    const rows = text.replace(/^\n/, "").replace(/\n$/, "").split("\n");
    const cells = [];
    for (let y = 0; y < rows.length; y++) {
      const row = rows[y];
      for (let x = 0; x < row.length; x++) {
        const ch = row[x];
        if (ch === "O" || ch === "*" || ch === "#") cells.push([x, y]);
      }
    }
    return { cells, width: Math.max(...rows.map((r) => r.length), 0), height: rows.length };
  }

  function shift(cells, dx, dy) {
    return cells.map(([x, y]) => [x + dx, y + dy]);
  }

  function rotateGlider(cells, turn) {
    let out = cells.map(([x, y]) => [x, y]);
    for (let i = 0; i < turn; i++) {
      out = out.map(([x, y]) => [-y, x]);
    }
    let minX = Infinity;
    let minY = Infinity;
    for (const [x, y] of out) {
      if (x < minX) minX = x;
      if (y < minY) minY = y;
    }
    return out.map(([x, y]) => [x - minX, y - minY]);
  }

  const GOSPER = parseGrid(`
........................O...........
......................O.O...........
............OO......OO............OO
...........O...O....OO............OO
OO........O.....O...OO..............
OO........O...O.OO....O.O...........
..........O.....O.......O...........
...........O...O....................
............OO......................
`);

  const ACORN = parseGrid(`
.O.....
...O...
OO..OOO
`);

  const RPENT = parseGrid(`
.OO
OO.
.O.
`);

  const DIEHARD = parseGrid(`
......O
OO.....
.O...OOO
`);

  const PULSAR = parseGrid(`
..OOO...OOO..
.............
O....O.O....O
O....O.O....O
O....O.O....O
..OOO...OOO..
.............
..OOO...OOO..
O....O.O....O
O....O.O....O
O....O.O....O
.............
..OOO...OOO..
`);

  const LWSS = parseGrid(`
.O..O
O....
O...O
OOOO.
`);

  const GLIDER = parseGrid(`
.O.
..O
OOO
`);

  function pulsarField() {
    const cells = [];
    const gap = 18;
    const cols = 5;
    const rows = 4;
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        cells.push(...shift(PULSAR.cells, col * gap, row * gap));
      }
    }
    return {
      cells,
      width: (cols - 1) * gap + PULSAR.width,
      height: (rows - 1) * gap + PULSAR.height,
    };
  }

  function gliderStorm() {
    const cells = [];
    const dirs = [0, 1, 2, 3];
    let i = 0;
    for (let row = 0; row < 6; row++) {
      for (let col = 0; col < 8; col++) {
        const g = rotateGlider(GLIDER.cells, dirs[i % 4]);
        cells.push(...shift(g, col * 14 + (row % 2) * 5, row * 14));
        i += 1;
      }
    }
    return { cells, width: 8 * 14 + 6, height: 6 * 14 };
  }

  function shipFleet() {
    const cells = [];
    for (let row = 0; row < 7; row++) {
      for (let col = 0; col < 6; col++) {
        cells.push(...shift(LWSS.cells, col * 16, row * 12));
      }
    }
    return { cells, width: 5 * 16 + LWSS.width, height: 6 * 12 + LWSS.height };
  }

  GOL.PATTERNS = {
    parseGrid,
    gosper: GOSPER,
    acorn: ACORN,
    rpent: RPENT,
    diehard: DIEHARD,
    pulsar: PULSAR,
    lwss: LWSS,
    glider: GLIDER,
  };

  GOL.PRESETS = [
    {
      id: "soup",
      name: "Ursuppe",
      wrap: false,
      speed: 30,
      soup: 0.3,
      fit: "world",
    },
    {
      id: "gosper",
      name: "Gosper-Kanone",
      wrap: false,
      speed: 12,
      pattern: GOSPER,
      fit: "pattern",
      pad: 22,
    },
    {
      id: "acorn",
      name: "Eichel",
      wrap: false,
      speed: 12,
      pattern: ACORN,
      fit: "pattern",
      pad: 28,
    },
    {
      id: "rpent",
      name: "R-Pentomino",
      wrap: false,
      speed: 12,
      pattern: RPENT,
      fit: "pattern",
      pad: 32,
    },
    {
      id: "diehard",
      name: "Diehard",
      wrap: false,
      speed: 12,
      pattern: DIEHARD,
      fit: "pattern",
      pad: 24,
    },
    {
      id: "storm",
      name: "Gleitersturm",
      wrap: false,
      speed: 12,
      build: gliderStorm,
      fit: "pattern",
      pad: 24,
    },
    {
      id: "pulsars",
      name: "Pulsare",
      wrap: false,
      speed: 4,
      build: pulsarField,
      fit: "pattern",
      pad: 16,
    },
    {
      id: "fleet",
      name: "Raumschiff-Flotte",
      wrap: true,
      speed: 12,
      build: shipFleet,
      fit: "pattern",
      pad: 20,
    },
    {
      id: "empty",
      name: "Leeres Feld",
      wrap: false,
      speed: 12,
      empty: true,
      fit: "world",
    },
  ];
})(window.GOL = window.GOL || {});
