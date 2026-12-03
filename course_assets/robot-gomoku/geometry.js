/* Small WebGL renderer for the robot lab. World coordinates use Y for height. */
(() => {
  "use strict";

  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1]*b[2] - a[2]*b[1], a[2]*b[0] - a[0]*b[2], a[0]*b[1] - a[1]*b[0]];
  const unit = a => a.map(v => v / Math.hypot(...a));
  const identityAxes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const rgbCache = new Map();
  function rgb(hex) {
    if (!rgbCache.has(hex)) {
      const n = parseInt(hex.slice(1), 16);
      rgbCache.set(hex, [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]);
    }
    return rgbCache.get(hex);
  }

  function program(gl, vert, frag, uniforms, attributes) {
    const handle = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
      gl.attachShader(handle, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(handle);
    if (!gl.getProgramParameter(handle, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(handle));
    const fields = {handle};
    for (const name of uniforms) fields[name] = gl.getUniformLocation(handle, name);
    for (const name of attributes) fields[name] = gl.getAttribLocation(handle, name);
    return fields;
  }

  const solidVertex = `
    attribute vec3 pos, normal;
    uniform mat4 vp, model;
    uniform mat3 normalMatrix;
    varying vec3 worldNormal, worldPos;
    void main() {
      vec4 p = model * vec4(pos, 1.0);
      worldNormal = normalMatrix * normal;
      worldPos = p.xyz;
      gl_Position = vp * p;
    }`;
  const solidFragment = `
    precision mediump float;
    uniform vec3 color, eye;
    varying vec3 worldNormal, worldPos;
    void main() {
      vec3 n = normalize(worldNormal);
      vec3 light = normalize(vec3(-0.42, 0.84, 0.48));
      vec3 halfLight = normalize(light + normalize(eye - worldPos));
      float diffuse = max(dot(n, light), 0.0);
      float gloss = pow(max(dot(n, halfLight), 0.0), 36.0);
      gl_FragColor = vec4(color * (0.67 + 0.36 * diffuse) + vec3(0.12 * gloss), 1.0);
    }`;
  const lineVertex = `
    attribute vec3 pos, ink;
    varying vec3 color;
    void main() { gl_Position = vec4(pos, 1.0); color = ink; }`;
  const lineFragment = `
    precision mediump float;
    varying vec3 color;
    void main() { gl_FragColor = vec4(color, 1.0); }`;
  const labelVertex = `
    attribute vec2 corner;
    uniform vec3 anchor;
    uniform vec2 extent;
    varying vec2 uv;
    void main() {
      gl_Position = vec4(anchor.xy + corner * extent, anchor.z, 1.0);
      uv = (corner * vec2(1.0,-1.0) + 1.0) * 0.5;
    }`;
  const labelFragment = `
    precision mediump float;
    uniform sampler2D glyph;
    varying vec2 uv;
    void main() {
      vec4 c = texture2D(glyph, uv);
      if (c.a < 0.01) discard;
      gl_FragColor = c;
    }`;

  function buildMesh(gl, triangles) {
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(triangles), gl.STATIC_DRAW);
    return {buffer, count: triangles.length / 6};
  }
  function boxMesh(gl) {
    const tris = [];
    for (let axis = 0; axis < 3; axis++) {
      for (const sign of [-1, 1]) {
        const n = [0,0,0];
        n[axis] = sign;
        for (const [u,v] of [[-1,-1],[1,-1],[1,1],[-1,-1],[1,1],[-1,1]]) {
          const p = n.map(k => k / 2);
          p[(axis + 1) % 3] = u / 2;
          p[(axis + 2) % 3] = v / 2;
          tris.push(...p, ...n);
        }
      }
    }
    return buildMesh(gl, tris);
  }
  function cylinderMesh(gl, sides) {
    const tris = [];
    for (let i = 0; i < sides; i++) {
      const ring = [i, i+1].map(k => {
        const a = 2 * Math.PI * k / sides;
        return [Math.cos(a), 0, Math.sin(a)];
      });
      for (const [k, y] of [[0,-0.5],[1,-0.5],[1,0.5],[0,-0.5],[1,0.5],[0,0.5]]) {
        const [x, , z] = ring[k];
        tris.push(x, y, z, ...ring[k]);
      }
      for (const sign of [-1, 1]) {
        for (const [x, , z] of [[0,0,0], ...ring]) tris.push(x, sign / 2, z, 0, sign, 0);
      }
    }
    return buildMesh(gl, tris);
  }
  function sphereMesh(gl) {
    const tris = [];
    const rings = 10, sectors = 20;
    for (let i = 0; i < rings; i++) {
      for (let j = 0; j < sectors; j++) {
        for (const [a,b] of [[0,0],[0,1],[1,1],[0,0],[1,1],[1,0]]) {
          const lat = Math.PI * ((i + a) / rings - 0.5), lon = 2 * Math.PI * (j + b) / sectors;
          const p = [Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon)];
          tris.push(...p, ...p);
        }
      }
    }
    return buildMesh(gl, tris);
  }

  class RobotGeometry {
    constructor(canvas) {
      this.canvas = canvas;
      const gl = this.gl = canvas.getContext("webgl", {alpha: false, depth: true, antialias: true});
      if (!gl) throw new Error("当前浏览器未提供 WebGL。");
      this.solid = program(gl, solidVertex, solidFragment, ["vp","model","normalMatrix","color","eye"], ["pos","normal"]);
      this.stroke = program(gl, lineVertex, lineFragment, [], ["pos","ink"]);
      this.text = program(gl, labelVertex, labelFragment, ["anchor","extent","glyph"], ["corner"]);
      this.cube = boxMesh(gl);
      this.ball = sphereMesh(gl);
      this.tubes = new Map();
      this.glyphs = new Map();
      this.lineBuffer = gl.createBuffer();
      this.quad = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1,1,-1,-1,1,1,1]), gl.STATIC_DRAW);
      this.lines = [];
      this.labels = [];
      gl.clearColor(0.075, 0.135, 0.18, 1);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
    }

    begin(width, height, {yaw, pitch, distance, target}) {
      this.width = Math.max(1, width);
      this.height = Math.max(1, height);
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.round(this.width * ratio), h = Math.round(this.height * ratio);
      if (this.canvas.width !== w) this.canvas.width = w;
      if (this.canvas.height !== h) this.canvas.height = h;
      const gl = this.gl, p = this.solid;
      gl.viewport(0, 0, w, h);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const right = [Math.cos(yaw), 0, -Math.sin(yaw)];
      const back = [Math.sin(yaw)*Math.cos(pitch), Math.sin(pitch), Math.cos(yaw)*Math.cos(pitch)];
      const up = cross(back, right);
      const eye = target.map((v,i) => v + distance * back[i]);
      const f = 1 / Math.tan(37 * Math.PI / 360);
      const sx = f * this.height / this.width, near = 0.15, far = 300;
      const zScale = (far + near) / (near - far), zOffset = 2*far*near / (near - far);
      this.matrix = new Float32Array(16);
      for (let i = 0; i < 3; i++) {
        this.matrix.set([sx*right[i], f*up[i], zScale*back[i], -back[i]], i*4);
      }
      this.matrix.set([-sx*dot(right,eye), -f*dot(up,eye), zOffset-zScale*dot(back,eye), dot(back,eye)], 12);
      gl.useProgram(p.handle);
      gl.uniformMatrix4fv(p.vp, false, this.matrix);
      gl.uniform3fv(p.eye, eye);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1, 1);
      this.lines.length = 0;
      this.labels.length = 0;
    }

    project([x, y, z]) {
      const m = this.matrix;
      const clip = i => m[i]*x + m[i+4]*y + m[i+8]*z + m[i+12];
      const depth = clip(3), nx = clip(0)/depth, ny = clip(1)/depth;
      return {x: (nx+1)*this.width/2, y: (1-ny)*this.height/2, depth, nx, ny, nz: clip(2)/depth};
    }

    draw(mesh, center, scales, axes, color) {
      const gl = this.gl, p = this.solid;
      const model = new Float32Array(16), normals = new Float32Array(9);
      for (let i = 0; i < 3; i++) {
        for (let j = 0; j < 3; j++) {
          model[i*4+j] = axes[i][j] * scales[i];
          normals[i*3+j] = axes[i][j] / scales[i];
        }
      }
      model.set(center, 12);
      model[15] = 1;
      gl.uniformMatrix4fv(p.model, false, model);
      gl.uniformMatrix3fv(p.normalMatrix, false, normals);
      gl.uniform3fv(p.color, rgb(color));
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buffer);
      gl.enableVertexAttribArray(p.pos);
      gl.vertexAttribPointer(p.pos, 3, gl.FLOAT, false, 24, 0);
      gl.enableVertexAttribArray(p.normal);
      gl.vertexAttribPointer(p.normal, 3, gl.FLOAT, false, 24, 12);
      gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
    }

    box(center, size, color) { this.draw(this.cube, center, size, identityAxes, color); }
    sphere(center, radii, color) { this.draw(this.ball, center, radii, identityAxes, color); }
    cylinder(a, b, radius, color, sides = 16) {
      const delta = b.map((v,i) => v-a[i]), length = Math.hypot(...delta);
      if (length < 0.00001 || radius <= 0) return;
      const axis = delta.map(v => v / length);
      const x = unit(cross(axis, Math.abs(axis[2]) > 0.95 ? [1,0,0] : [0,0,1]));
      const center = a.map((v,i) => (v + b[i]) / 2);
      if (!this.tubes.has(sides)) this.tubes.set(sides, cylinderMesh(this.gl, sides));
      this.draw(this.tubes.get(sides), center, [radius,length,radius], [x,axis,cross(x,axis)], color);
    }

    line(a, b, color, width = 1) {
      const p = this.project(a), q = this.project(b);
      if (p.depth <= 0.15 || q.depth <= 0.15) return;
      const dx = q.x-p.x, dy = q.y-p.y, length = Math.hypot(dx,dy);
      if (length < 0.001) return;
      const ox = dy*width/(length*this.width), oy = dx*width/(length*this.height);
      const ink = rgb(color);
      for (const [v, sign] of [[p,-1],[q,-1],[q,1],[p,-1],[q,1],[p,1]]) {
        this.lines.push(v.nx + sign*ox, v.ny + sign*oy, v.nz - 0.00001, ...ink);
      }
    }

    label(at, text, color, px = 12) {
      const p = this.project(at);
      if (p.depth > 0.15) this.labels.push({p, text: String(text), color, px});
    }

    glyph(text, color, px) {
      const key = [text, color, px].join("|");
      if (this.glyphs.has(key)) return this.glyphs.get(key);
      const canvas = document.createElement("canvas"), ctx = canvas.getContext("2d");
      const font = `600 ${Math.ceil(px*2)}px system-ui, sans-serif`;
      ctx.font = font;
      canvas.width = Math.ceil(ctx.measureText(text).width) + 8;
      canvas.height = Math.ceil(px*3.4) + 4;
      ctx.font = font;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = color;
      ctx.fillText(text, canvas.width/2, canvas.height/2);
      const gl = this.gl, texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
      const result = {texture, w: canvas.width/2, h: canvas.height/2};
      this.glyphs.set(key, result);
      return result;
    }

    finish() {
      const gl = this.gl;
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.disableVertexAttribArray(this.solid.pos);
      gl.disableVertexAttribArray(this.solid.normal);
      if (this.lines.length) {
        const p = this.stroke;
        gl.useProgram(p.handle);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.lineBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(this.lines), gl.STREAM_DRAW);
        gl.enableVertexAttribArray(p.pos);
        gl.vertexAttribPointer(p.pos, 3, gl.FLOAT, false, 24, 0);
        gl.enableVertexAttribArray(p.ink);
        gl.vertexAttribPointer(p.ink, 3, gl.FLOAT, false, 24, 12);
        gl.drawArrays(gl.TRIANGLES, 0, this.lines.length / 6);
        gl.disableVertexAttribArray(p.pos);
        gl.disableVertexAttribArray(p.ink);
      }
      if (!this.labels.length) return;
      const p = this.text;
      gl.useProgram(p.handle);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
      gl.enableVertexAttribArray(p.corner);
      gl.vertexAttribPointer(p.corner, 2, gl.FLOAT, false, 0, 0);
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform1i(p.glyph, 0);
      for (const label of this.labels) {
        const {texture,w,h} = this.glyph(label.text, label.color, label.px);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.uniform3f(p.anchor, label.p.nx, label.p.ny, label.p.nz - 0.00002);
        gl.uniform2f(p.extent, w/this.width, h/this.height);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      gl.disableVertexAttribArray(p.corner);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    dispose() {
      const gl = this.gl;
      for (const mesh of [this.cube, this.ball, ...this.tubes.values()]) gl.deleteBuffer(mesh.buffer);
      gl.deleteBuffer(this.lineBuffer);
      gl.deleteBuffer(this.quad);
      for (const glyph of this.glyphs.values()) gl.deleteTexture(glyph.texture);
      for (const p of [this.solid, this.stroke, this.text]) gl.deleteProgram(p.handle);
    }
  }
  window.RobotGeometry = RobotGeometry;
})();
