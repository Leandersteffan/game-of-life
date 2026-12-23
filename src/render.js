(function (GOL) {
  const VS = `#version 300 es
  const vec2 verts[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
  void main() {
    gl_Position = vec4(verts[gl_VertexID], 0.0, 1.0);
  }`;

  const FS = `#version 300 es
  precision highp float;
  uniform sampler2D uState;
  uniform vec2 uWorld;
  uniform vec2 uCanvas;
  uniform vec2 uCenter;
  uniform float uZoom;
  uniform float uDpr;
  out vec4 fragColor;

  void main() {
    vec2 screen = vec2(gl_FragCoord.x, uCanvas.y - gl_FragCoord.y) / uDpr;
    vec2 view = uCanvas / uDpr;
    vec2 world = (screen - view * 0.5) / uZoom + uCenter;

    vec3 bg = vec3(0.035, 0.035, 0.031);
    if (world.x < 0.0 || world.y < 0.0 || world.x >= uWorld.x || world.y >= uWorld.y) {
      fragColor = vec4(bg * 0.72, 1.0);
      return;
    }

    vec2 cell = floor(world);
    float live = texelFetch(uState, ivec2(cell), 0).r;
    vec2 f = fract(world);
    float edge = 0.0;
    if (uZoom >= 6.0) {
      float gx = min(f.x, 1.0 - f.x);
      float gy = min(f.y, 1.0 - f.y);
      edge = 1.0 - smoothstep(0.0, 0.08, min(gx, gy));
    }

    vec3 dead = bg;
    vec3 grid = vec3(0.07, 0.068, 0.062);
    vec3 lit = vec3(0.91, 0.882, 0.831);
    vec3 color = mix(dead, grid, edge * 0.85);
    if (live > 0.5) {
      float inset = uZoom >= 4.0 ? 0.12 : 0.0;
      float body = 1.0;
      if (inset > 0.0) {
        float gx = min(f.x, 1.0 - f.x);
        float gy = min(f.y, 1.0 - f.y);
        body = smoothstep(0.0, inset, min(gx, gy));
      }
      color = mix(color, lit, body);
    }
    fragColor = vec4(color, 1.0);
  }`;

  function compile(gl, type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(sh) || "Shader");
    }
    return sh;
  }

  function createRenderer(gl) {
    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(prog) || "Program");
    }
    const vao = gl.createVertexArray();
    const loc = {
      state: gl.getUniformLocation(prog, "uState"),
      world: gl.getUniformLocation(prog, "uWorld"),
      canvas: gl.getUniformLocation(prog, "uCanvas"),
      center: gl.getUniformLocation(prog, "uCenter"),
      zoom: gl.getUniformLocation(prog, "uZoom"),
      dpr: gl.getUniformLocation(prog, "uDpr"),
    };

    function draw(texture, camera, worldW, worldH, canvasW, canvasH, dpr) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvasW, canvasH);
      gl.bindVertexArray(vao);
      gl.useProgram(prog);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.uniform1i(loc.state, 0);
      gl.uniform2f(loc.world, worldW, worldH);
      gl.uniform2f(loc.canvas, canvasW, canvasH);
      gl.uniform2f(loc.center, camera.cx, camera.cy);
      gl.uniform1f(loc.zoom, camera.zoom);
      gl.uniform1f(loc.dpr, dpr);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    return { draw };
  }

  GOL.createRenderer = createRenderer;
})(window.GOL = window.GOL || {});
