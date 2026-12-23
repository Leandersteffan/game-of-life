(function (GOL) {
  const STEP_VS = `#version 300 es
  const vec2 verts[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
  void main() {
    gl_Position = vec4(verts[gl_VertexID], 0.0, 1.0);
  }`;

  const STEP_FS = `#version 300 es
  precision highp float;
  uniform sampler2D uState;
  uniform vec2 uSize;
  uniform int uWrap;
  out vec4 fragColor;

  float aliveAt(vec2 p) {
    if (uWrap == 0) {
      if (p.x < 0.0 || p.y < 0.0 || p.x >= uSize.x || p.y >= uSize.y) return 0.0;
    } else {
      p = mod(p + uSize, uSize);
    }
    return texelFetch(uState, ivec2(p), 0).r > 0.5 ? 1.0 : 0.0;
  }

  void main() {
    vec2 p = floor(gl_FragCoord.xy);
    float n = 0.0;
    n += aliveAt(p + vec2(-1.0, -1.0));
    n += aliveAt(p + vec2( 0.0, -1.0));
    n += aliveAt(p + vec2( 1.0, -1.0));
    n += aliveAt(p + vec2(-1.0,  0.0));
    n += aliveAt(p + vec2( 1.0,  0.0));
    n += aliveAt(p + vec2(-1.0,  1.0));
    n += aliveAt(p + vec2( 0.0,  1.0));
    n += aliveAt(p + vec2( 1.0,  1.0));
    float c = aliveAt(p);
    float next = (n == 3.0 || (c > 0.5 && n == 2.0)) ? 1.0 : 0.0;
    fragColor = vec4(next, 0.0, 0.0, 1.0);
  }`;

  function compile(gl, type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(sh);
      gl.deleteShader(sh);
      throw new Error(log || "Shader");
    }
    return sh;
  }

  function program(gl, vs, fs) {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
    gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(p) || "Program");
    }
    return p;
  }

  function makeTexture(gl, width, height) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, width, height, 0, gl.RED, gl.UNSIGNED_BYTE, null);
    return tex;
  }

  function makeFbo(gl, tex) {
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (!ok) throw new Error("Framebuffer");
    return fbo;
  }

  function createSim(gl, width, height) {
    const stepProg = program(gl, STEP_VS, STEP_FS);
    const uState = gl.getUniformLocation(stepProg, "uState");
    const uSize = gl.getUniformLocation(stepProg, "uSize");
    const uWrap = gl.getUniformLocation(stepProg, "uWrap");
    const vao = gl.createVertexArray();

    const tex = [makeTexture(gl, width, height), makeTexture(gl, width, height)];
    const fbo = [makeFbo(gl, tex[0]), makeFbo(gl, tex[1])];
    let src = 0;
    let wrap = false;
    let generation = 0;
    const cells = new Uint8Array(width * height);
    const upload = new Uint8Array(width * height);
    const readBuf = new Uint8Array(width * height);
    const pixel = new Uint8Array(1);
    let cpuStale = false;

    function bindDrawTarget() {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    }

    function uploadAll() {
      for (let i = 0; i < cells.length; i++) upload[i] = cells[i] ? 255 : 0;
      gl.bindTexture(gl.TEXTURE_2D, tex[src]);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, width, height, gl.RED, gl.UNSIGNED_BYTE, upload);
      cpuStale = false;
    }

    function syncFromGpu() {
      if (!cpuStale) return;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo[src]);
      gl.pixelStorei(gl.PACK_ALIGNMENT, 1);
      gl.readPixels(0, 0, width, height, gl.RED, gl.UNSIGNED_BYTE, readBuf);
      for (let i = 0; i < cells.length; i++) cells[i] = readBuf[i] > 127 ? 1 : 0;
      cpuStale = false;
      bindDrawTarget();
    }

    function clear() {
      cells.fill(0);
      generation = 0;
      uploadAll();
      gl.bindTexture(gl.TEXTURE_2D, tex[1 - src]);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, width, height, gl.RED, gl.UNSIGNED_BYTE, upload);
    }

    function loadCells(next) {
      cells.set(next);
      generation = 0;
      uploadAll();
    }

    function paint(x, y, value) {
      if (x < 0 || y < 0 || x >= width || y >= height) return;
      syncFromGpu();
      const i = y * width + x;
      const v = value ? 1 : 0;
      if (cells[i] === v) return;
      cells[i] = v;
      pixel[0] = v ? 255 : 0;
      gl.bindTexture(gl.TEXTURE_2D, tex[src]);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, 1, 1, gl.RED, gl.UNSIGNED_BYTE, pixel);
    }

    function step() {
      const dst = 1 - src;
      gl.bindVertexArray(vao);
      gl.useProgram(stepProg);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo[dst]);
      gl.viewport(0, 0, width, height);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex[src]);
      gl.uniform1i(uState, 0);
      gl.uniform2f(uSize, width, height);
      gl.uniform1i(uWrap, wrap ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      src = dst;
      generation += 1;
      cpuStale = true;
      bindDrawTarget();
    }

    function steps(count) {
      for (let i = 0; i < count; i++) step();
    }

    function population() {
      syncFromGpu();
      let n = 0;
      for (let i = 0; i < cells.length; i++) n += cells[i];
      return n;
    }

    function getCell(x, y) {
      if (x < 0 || y < 0 || x >= width || y >= height) return 0;
      syncFromGpu();
      return cells[y * width + x];
    }

    clear();

    return {
      width,
      height,
      get wrap() {
        return wrap;
      },
      setWrap(value) {
        wrap = !!value;
      },
      get generation() {
        return generation;
      },
      resetGeneration() {
        generation = 0;
      },
      getTexture() {
        return tex[src];
      },
      clear,
      loadCells,
      paint,
      step,
      steps,
      population,
      getCell,
      syncFromGpu,
      cellsView() {
        syncFromGpu();
        return cells;
      },
    };
  }

  GOL.createSim = createSim;
})(window.GOL = window.GOL || {});
