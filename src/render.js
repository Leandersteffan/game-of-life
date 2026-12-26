(function (GOL) {
  const FS = `#version 300 es
  precision highp float;
  uniform sampler2D uState;
  uniform vec2 uWorld;
  uniform vec2 uCanvas;   // drawing buffer, device pixels
  uniform vec2 uCenter;   // camera centre, cells
  uniform float uZoom;    // CSS pixels per cell
  uniform float uDpr;
  uniform int uWrap;
  uniform vec2 uHover;    // cell under the mouse, or (-1, -1)
  uniform vec3 uBg;
  uniform vec3 uOutside;
  uniform vec3 uGrid;
  uniform vec3 uLive;
  out vec4 fragColor;

  void main() {
    vec2 screen = vec2(gl_FragCoord.x, uCanvas.y - gl_FragCoord.y) / uDpr;
    vec2 view = uCanvas / uDpr;
    vec2 world = (screen - view * 0.5) / uZoom + uCenter;
    float cellPx = uZoom * uDpr;   // device pixels per cell

    if (uWrap == 0 && (world.x < 0.0 || world.y < 0.0 || world.x >= uWorld.x || world.y >= uWorld.y)) {
      fragColor = vec4(uOutside, 1.0);
      return;
    }

    vec2 wp = uWrap == 1 ? mod(world, uWorld) : world;
    vec2 cell = clamp(floor(wp), vec2(0.0), uWorld - 1.0);
    float live = texelFetch(uState, ivec2(cell), 0).r > 0.5 ? 1.0 : 0.0;

    // Distance to the nearest cell edge, in device pixels.
    vec2 f = fract(wp);
    vec2 g = min(f, 1.0 - f);
    float d = min(g.x, g.y) * cellPx;

    // Close up: crisp cells. Grid lines and the gap around live cells
    // fade in with the zoom and keep a fixed width on screen.
    float gridFade = smoothstep(4.0, 9.0, uZoom);
    float line = (1.0 - smoothstep(0.0, uDpr, d)) * gridFade;
    vec3 crisp = mix(uBg, uGrid, line);
    float gapFade = smoothstep(3.0, 6.0, uZoom);
    float gap = min(cellPx * 0.1, 2.5 * uDpr);
    float body = mix(1.0, smoothstep(gap - 0.5, gap + 0.5, d), gapFade);
    crisp = mix(crisp, uLive, live * body);

    if (cell == uHover) {
      float hoverFade = smoothstep(3.0, 6.0, uZoom);
      float ring = 1.0 - smoothstep(uDpr, 2.0 * uDpr, d);
      vec3 mark = live > 0.5 ? uBg : uLive;
      crisp = mix(crisp, mark, hoverFade * max(ring * 0.6, 0.14));
    }

    // Far out: one screen pixel covers several cells, so show their density
    // from the mip chain instead of picking one cell and flickering.
    vec2 uv = wp / uWorld;
    vec2 dx = vec2(1.0 / (cellPx * uWorld.x), 0.0);
    vec2 dy = vec2(0.0, 1.0 / (cellPx * uWorld.y));
    float density = textureGrad(uState, uv, dx, dy).r;
    vec3 soft = mix(uBg, uLive, min(1.0, density * 1.35));

    vec3 color = mix(soft, crisp, smoothstep(1.0, 2.5, cellPx));

    // On a torus, mark where the board repeats.
    if (uWrap == 1) {
      vec2 s = abs(world - floor(world / uWorld + 0.5) * uWorld) * cellPx;
      float seam = 1.0 - smoothstep(0.0, 1.5 * uDpr, min(s.x, s.y));
      color = mix(color, uLive, seam * 0.22);
    }

    fragColor = vec4(color, 1.0);
  }`;

  function createRenderer(gl) {
    const prog = GOL.gl.program(gl, GOL.gl.FULLSCREEN_VS, FS);
    const vao = gl.createVertexArray();
    const names = ["uState", "uWorld", "uCanvas", "uCenter", "uZoom", "uDpr", "uWrap", "uHover", "uBg", "uOutside", "uGrid", "uLive"];
    const loc = {};
    for (const n of names) loc[n] = gl.getUniformLocation(prog, n);

    // s: { texture, camera, worldW, worldH, canvasW, canvasH, dpr, wrap, hover, theme }
    function draw(s) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, s.canvasW, s.canvasH);
      gl.bindVertexArray(vao);
      gl.useProgram(prog);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, s.texture);
      gl.uniform1i(loc.uState, 0);
      gl.uniform2f(loc.uWorld, s.worldW, s.worldH);
      gl.uniform2f(loc.uCanvas, s.canvasW, s.canvasH);
      gl.uniform2f(loc.uCenter, s.camera.cx, s.camera.cy);
      gl.uniform1f(loc.uZoom, s.camera.zoom);
      gl.uniform1f(loc.uDpr, s.dpr);
      gl.uniform1i(loc.uWrap, s.wrap ? 1 : 0);
      gl.uniform2f(loc.uHover, s.hover ? s.hover.x : -1, s.hover ? s.hover.y : -1);
      gl.uniform3fv(loc.uBg, s.theme.bg);
      gl.uniform3fv(loc.uOutside, s.theme.outside);
      gl.uniform3fv(loc.uGrid, s.theme.grid);
      gl.uniform3fv(loc.uLive, s.theme.live);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    return { draw };
  }

  GOL.createRenderer = createRenderer;
})(window.GOL = window.GOL || {});
