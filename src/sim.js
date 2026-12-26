(function (GOL) {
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

  // Each output pixel counts the live cells in one 16 x 16 block.
  // The count (0..256) is split over two 8-bit channels.
  const BLOCK = 16;
  const COUNT_FS = `#version 300 es
  precision highp float;
  precision highp int;
  uniform sampler2D uState;
  uniform ivec2 uSize;
  out vec4 fragColor;

  void main() {
    ivec2 origin = ivec2(gl_FragCoord.xy) * ${BLOCK};
    int n = 0;
    for (int y = 0; y < ${BLOCK}; y++) {
      for (int x = 0; x < ${BLOCK}; x++) {
        ivec2 p = origin + ivec2(x, y);
        if (p.x < uSize.x && p.y < uSize.y && texelFetch(uState, p, 0).r > 0.5) n += 1;
      }
    }
    fragColor = vec4(float(n % 256) / 255.0, float(n / 256) / 255.0, 0.0, 1.0);
  }`;

  function makeStateTexture(gl, width, height) {
    // Immutable storage with a full mip chain. The renderer samples the mips
    // to show cell density when one screen pixel covers several cells.
    const levels = Math.floor(Math.log2(Math.max(width, height))) + 1;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, levels, gl.R8, width, height);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }

  function makeCountTexture(gl, width, height) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, width, height);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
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
    const { FULLSCREEN_VS, program } = GOL.gl;
    const stepProg = program(gl, FULLSCREEN_VS, STEP_FS);
    const uState = gl.getUniformLocation(stepProg, "uState");
    const uSize = gl.getUniformLocation(stepProg, "uSize");
    const uWrap = gl.getUniformLocation(stepProg, "uWrap");

    const countProg = program(gl, FULLSCREEN_VS, COUNT_FS);
    const uCountState = gl.getUniformLocation(countProg, "uState");
    const uCountSize = gl.getUniformLocation(countProg, "uSize");

    const vao = gl.createVertexArray();

    const tex = [makeStateTexture(gl, width, height), makeStateTexture(gl, width, height)];
    const fbo = [makeFbo(gl, tex[0]), makeFbo(gl, tex[1])];

    const countW = Math.ceil(width / BLOCK);
    const countH = Math.ceil(height / BLOCK);
    const countTex = makeCountTexture(gl, countW, countH);
    const countFbo = makeFbo(gl, countTex);
    const countBuf = new Uint8Array(countW * countH * 4);
    const pbo = gl.createBuffer();
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo);
    gl.bufferData(gl.PIXEL_PACK_BUFFER, countBuf.byteLength, gl.STREAM_READ);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    let pending = null;

    let src = 0;
    let wrap = false;
    let generation = 0;
    // Bumped on every change of the board, so callers can tell when to redraw or recount.
    let version = 0;
    let mipVersion = -1;

    const upload = new Uint8Array(width * height);
    const pixel = new Uint8Array(1);
    const readPixel = new Uint8Array(4);

    function bindDrawTarget() {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    }

    function uploadState() {
      gl.bindTexture(gl.TEXTURE_2D, tex[src]);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, width, height, gl.RED, gl.UNSIGNED_BYTE, upload);
      version += 1;
    }

    function clear() {
      upload.fill(0);
      generation = 0;
      uploadState();
    }

    // cells: one byte per cell, 0 or 1, row by row.
    function loadCells(cells) {
      for (let i = 0; i < upload.length; i++) upload[i] = cells[i] ? 255 : 0;
      generation = 0;
      uploadState();
    }

    function paint(x, y, value) {
      if (x < 0 || y < 0 || x >= width || y >= height) return;
      pixel[0] = value ? 255 : 0;
      gl.bindTexture(gl.TEXTURE_2D, tex[src]);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, 1, 1, gl.RED, gl.UNSIGNED_BYTE, pixel);
      version += 1;
    }

    // Reads one cell back. This waits for the GPU, so it is only used at the start of a stroke.
    function getCell(x, y) {
      if (x < 0 || y < 0 || x >= width || y >= height) return 0;
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo[src]);
      gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, readPixel);
      bindDrawTarget();
      return readPixel[0] > 127 ? 1 : 0;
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
      version += 1;
      bindDrawTarget();
    }

    function steps(count) {
      for (let i = 0; i < count; i++) step();
    }

    function runCountPass() {
      gl.bindVertexArray(vao);
      gl.useProgram(countProg);
      gl.bindFramebuffer(gl.FRAMEBUFFER, countFbo);
      gl.viewport(0, 0, countW, countH);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex[src]);
      gl.uniform1i(uCountState, 0);
      gl.uniform2i(uCountSize, width, height);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    function sumCounts() {
      let n = 0;
      for (let i = 0; i < countBuf.length; i += 4) n += countBuf[i] + countBuf[i + 1] * 256;
      return n;
    }

    // Starts counting the live cells without waiting for the GPU. Collect the result with pollCount.
    function requestCount() {
      if (pending) return false;
      runCountPass();
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo);
      gl.readPixels(0, 0, countW, countH, gl.RGBA, gl.UNSIGNED_BYTE, 0);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      pending = {
        sync: gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0),
        generation,
        version,
      };
      gl.flush();
      bindDrawTarget();
      return true;
    }

    // Returns { population, generation, version } once a requested count is ready, else null.
    function pollCount() {
      if (!pending) return null;
      const status = gl.clientWaitSync(pending.sync, 0, 0);
      if (status === gl.TIMEOUT_EXPIRED) return null;
      gl.deleteSync(pending.sync);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo);
      gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, countBuf);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      const result = { population: sumCounts(), generation: pending.generation, version: pending.version };
      pending = null;
      return result;
    }

    // Counts right away. Waits for the GPU, so it is meant for tests and the console.
    function population() {
      runCountPass();
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      gl.readPixels(0, 0, countW, countH, gl.RGBA, gl.UNSIGNED_BYTE, countBuf);
      bindDrawTarget();
      return sumCounts();
    }

    function prepareMips() {
      if (mipVersion === version) return;
      gl.bindTexture(gl.TEXTURE_2D, tex[src]);
      gl.generateMipmap(gl.TEXTURE_2D);
      mipVersion = version;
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
      get version() {
        return version;
      },
      get countPending() {
        return pending !== null;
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
      getCell,
      requestCount,
      pollCount,
      population,
      prepareMips,
    };
  }

  GOL.createSim = createSim;
})(window.GOL = window.GOL || {});
