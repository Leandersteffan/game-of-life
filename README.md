# Game of Life

Conway's Game of Life, on a large board, run on the GPU.

A live cell stays alive with two or three live neighbours. A dead cell comes to life with exactly three. Everything else dies, or stays dead. From those two rules the board fills with still lifes, oscillators, gliders, guns, and long, uneven collapses.

The field is 1024 by 1024 cells. You can close the border, or let every edge join the opposite edge so the board becomes a torus.

Play it here: [leandersteffan.github.io/game-of-life](https://leandersteffan.github.io/game-of-life/)

## Open it

Open `index.html` in a browser with WebGL2. There is nothing to install.

## Play

- Draw with the left mouse button. A stroke that starts on a live cell erases. A stroke that starts on a dead cell paints.
- Pan with the right or middle button, or hold Shift and drag. W, A, S and D pan too.
- Zoom with the wheel or a trackpad pinch, towards the cursor. Plus and minus zoom in and out, F or 0 shows the whole board.
- On a touch screen, one finger draws, a tap toggles a cell, and two fingers pinch and pan.
- Space starts and pauses. Period, or the right arrow, takes one step.
- C clears the board. R fills a new soup.
- T switches between the dark and the light theme. The page follows the system setting until you pick one.

Speed is 1, 4, 12, 30, or 60 generations per second. Max runs as many generations as a frame can carry.

Zoomed far out, where a screen pixel covers several cells, the board shows how dense the cells are instead of single cells. With wrap on, the board repeats in every direction, and a faint line marks where it joins.

## Prepared worlds

Each world sets its own starting pattern, a suggested speed, and whether the border wraps.

| World | What it is |
| --- | --- |
| Soup | A dense random field. Most of it dies. A thin residue of still lifes and oscillators remains. |
| Gosper gun | The first known gun. Every 30 generations it fires a glider. |
| Acorn | Seven cells. The board stays restless for thousands of generations. |
| R-pentomino | Five cells. A small start, then a long, irregular growth. |
| Diehard | Seven cells that vanish on generation 130, if the border is closed. |
| Glider storm | Gliders on crossing paths. |
| Pulsars | A quiet field of period-3 oscillators. |
| Ship fleet | Lightweight spaceships. With wrap on, they cross a closed sky. |
| Empty field | A blank board for drawing. |

Diehard is the check that the rules are right: load it, leave wrap off, and the board is empty at generation 130.

## License

MIT. Copyright Leander Steffan.
