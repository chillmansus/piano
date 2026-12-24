// Draws the moving background and the notes with WebGL. The page keeps working without it (see `ok`).
import { COMMON, SCENES } from './scenes.js';
import { MATERIALS } from './skins.js';

const rgb = (h) => [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const PAD = 22, FLOATS = 11;
const NOTE_VS = `attribute vec2 at;attribute vec2 aq;attribute vec2 ab;attribute vec4 as_;attribute float aa;uniform vec2 V;varying vec2 q;varying vec2 b;varying vec4 s;varying float al;
void main(){q=aq;b=ab;s=as_;al=aa;gl_Position=vec4(at.x/V.x*2.-1.,1.-at.y/V.y*2.,0.,1.);}`;
// s: x random, y hand (0 right, 1 left), z state (0 falling, 1 waiting, 2 hit), w shade for black keys
const noteFS = (m) => `${COMMON}varying vec2 q;varying vec2 b;varying vec4 s;varying float al;uniform vec3 e0,e1,l0,l1;
vec4 body(vec2 q,vec2 b,float d,vec3 a,vec3 e,float s){${m.body}}
void main(){vec2 r=vec2(min(min(b.x,b.y),7.));vec2 k=abs(q)-b+r;float d=length(max(k,0.))+min(max(k.x,k.y),0.)-r.x;vec2 qq=q;
{vec2 q=qq;float s=s.x;d+=${m.warp};}
vec3 a=mix(e0,l0,s.y),e=mix(e1,l1,s.y);vec4 c=body(q,b,min(d,0.),a,e,s.x);float w=step(.5,s.z)*step(s.z,1.5),h=step(1.5,s.z);
c.rgb*=s.w;c.rgb+=vec3(.16+.14*sin(T*6.))*w+vec3(.5)*h;c.rgb+=vec3(1.)*w*ss(2.2,0.,abs(d+1.2))*.8;
float m=ss(.8,-.8,d);float g=exp(-max(d,0.)*.17)*(c.w*.62+w*.5+h*.7)*ss(${PAD}.,${PAD - 8}.,d);vec3 gc=mix(a,e,.25)*g*(1.-m);
gl_FragColor=vec4(clamp(c.rgb,0.,1.)*m+gc,m+(1.-m)*g*.35)*al;}`;
const FULL_VS = 'attribute vec2 at;varying vec2 v;void main(){v=at*.5+.5;gl_Position=vec4(at,0.,1.);}';
const sceneFS = (body) => `${COMMON}varying vec2 v;vec3 scene(vec2 u,vec2 p){${body}}
void main(){vec2 u=v;vec3 c=scene(u,vec2((u.x-.5)*A,u.y-.5));c=max(c,0.);c=c/(1.+max(vec3(0.),c-.85)*.7);c+=(h2(gl_FragCoord.xy)-.5)/200.;gl_FragColor=vec4(c*Dim,1.);}`;
const COPY_FS = 'precision mediump float;uniform sampler2D X;uniform mat3 M;varying vec2 v;void main(){gl_FragColor=vec4(clamp(M*texture2D(X,v).rgb,0.,1.),1.);}';

export function createGfx(canvas) {
  const opts = { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'default' };
  let gl = null; try { gl = canvas.getContext('webgl', opts); } catch { /* fall through */ }
  if (!gl) return { ok: false };
  const highp = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT);
  if (!highp || !highp.precision) return { ok: false };
  let progs = new Map(), quad, notesBuf, fbo, W = 1, H = 1, dpr = 1, ground = 1, scale = 0.6, tick = 0, slow = 0, lastT = 0, lastKey = '';
  const errors = [];
  function program(key, vs, fs) {
    let p = progs.get(key); if (p !== undefined) return p;
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const id = gl.createProgram(), a = sh(gl.VERTEX_SHADER, vs), b = sh(gl.FRAGMENT_SHADER, fs);
    gl.attachShader(id, a); gl.attachShader(id, b); gl.bindAttribLocation(id, 0, 'at'); gl.linkProgram(id);
    if (!gl.getProgramParameter(id, gl.LINK_STATUS) && !gl.isContextLost()) { errors.push(`${key}: ${gl.getShaderInfoLog(b) || gl.getProgramInfoLog(id)}`); progs.set(key, null); return null; }
    const loc = {}; p = { id, u: (n) => (n in loc ? loc[n] : (loc[n] = gl.getUniformLocation(id, n))), a: (n) => gl.getAttribLocation(id, n) };
    progs.set(key, p); return p;
  }
  function target(w, h) {
    const tex = gl.createTexture(), f = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { tex, f, w, h };
  }
  const drop = (t) => { if (t) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.f); } };
  function init() {
    progs = new Map(); fbo = null; lastKey = '';
    quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    notesBuf = gl.createBuffer();
  }
  init();
  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
  canvas.addEventListener('webglcontextrestored', init);
  function full(p) { gl.bindBuffer(gl.ARRAY_BUFFER, quad); for (let i = 1; i < 6; i++) gl.disableVertexAttribArray(i); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
  function scene(bg, t, hit, dim, w, h, aspect) {
    const p = program(`s:${bg.scene}`, FULL_VS, sceneFS(SCENES[bg.scene])); if (!p) return false;
    gl.useProgram(p.id); gl.viewport(0, 0, w, h); gl.disable(gl.BLEND);
    gl.uniform1f(p.u('T'), t); gl.uniform1f(p.u('K'), hit); gl.uniform1f(p.u('A'), aspect); gl.uniform1f(p.u('Dim'), dim); gl.uniform4fv(p.u('P'), bg.p);
    bg.colors.forEach((c, i) => gl.uniform3fv(p.u(`c${i}`), rgb(c)));
    full(p); return true;
  }
  const flat = (hex, dim) => { const c = rgb(hex); gl.clearColor(c[0] * dim, c[1] * dim, c[2] * dim, 1); gl.clear(gl.COLOR_BUFFER_BIT); };
  function drawNotes(notes, skin, t, vw, vh) {
    const mat = MATERIALS[skin.mat], p = mat && program(`n:${skin.mat}`, NOTE_VS, noteFS(mat)); if (!p || !notes.length) return;
    const data = new Float32Array(notes.length * 6 * FLOATS); let o = 0;
    for (const n of notes) {
      const bx = n.w / 2, by = n.h / 2, cx = n.x + bx, cy = n.y + by, X = bx + PAD, Y = by + PAD;
      for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [-1, 1], [1, -1], [1, 1]]) { data.set([cx + i * X, cy + j * Y, i * X, -j * Y, bx, by, n.seed, n.left ? 1 : 0, n.state || 0, n.shade || 1, n.alpha ?? 1], o); o += FLOATS; }
    }
    gl.useProgram(p.id); gl.bindBuffer(gl.ARRAY_BUFFER, notesBuf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    for (const [n, size, off] of [['at', 2, 0], ['aq', 2, 2], ['ab', 2, 4], ['as_', 4, 6], ['aa', 1, 10]]) { const a = p.a(n); if (a >= 0) { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, size, gl.FLOAT, false, FLOATS * 4, off * 4); } }
    gl.uniform2f(p.u('V'), vw, vh); gl.uniform1f(p.u('T'), t);
    gl.uniform3fv(p.u('e0'), rgb(skin.R[0])); gl.uniform3fv(p.u('e1'), rgb(skin.R[1])); gl.uniform3fv(p.u('l0'), rgb(skin.L[0])); gl.uniform3fv(p.u('l1'), rgb(skin.L[1]));
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.drawArrays(gl.TRIANGLES, 0, notes.length * 6);
  }
  return {
    ok: true, errors, get scale() { return scale; }, set scale(v) { scale = v; },
    resize(w, h, ratio, groundY) { W = w; H = h; dpr = ratio; ground = groundY; canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); lastKey = ''; },
    // `moving` false keeps the last picture of the background, which saves battery.
    render({ bg, skin, notes, t, hit = 0, dim = 1, moving = true, mix = [1, 0, 0, 0, 1, 0, 0, 0, 1] }) {
      if (gl.isContextLost()) return;
      const w = Math.max(2, Math.round(W * scale)), h = Math.max(2, Math.round(ground * scale)), key = `${bg.id}|${w}|${h}|${dim}`;
      if (!fbo || fbo.w !== w || fbo.h !== h) { drop(fbo); fbo = target(w, h); lastKey = ''; }
      if (key !== lastKey || (moving && ++tick % 2 === 0)) { gl.bindFramebuffer(gl.FRAMEBUFFER, fbo.f); if (!scene(bg, t, hit, dim, w, h, W / ground)) flat(bg.colors[0], dim); lastKey = key; }
      // too slow for this device: draw the background with fewer pixels
      if (lastT && moving) { const ms = performance.now() - lastT; if (ms < 200) slow = slow * 0.96 + ms * 0.04; if (slow > 27 && scale > 0.26) { scale = Math.max(0.25, scale * 0.8); slow = 16; } }
      lastT = performance.now();
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.disable(gl.BLEND);
      gl.viewport(0, 0, canvas.width, canvas.height); flat('07090c', 1);
      const c = program('copy', FULL_VS, COPY_FS); gl.useProgram(c.id); gl.viewport(0, canvas.height - Math.round(ground * dpr), canvas.width, Math.round(ground * dpr));
      gl.bindTexture(gl.TEXTURE_2D, fbo.tex); gl.uniformMatrix3fv(c.u('M'), false, mix); full(c);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.enable(gl.SCISSOR_TEST); gl.scissor(0, canvas.height - Math.round(ground * dpr), canvas.width, Math.round(ground * dpr));
      drawNotes(notes, skin, t, W, H); gl.disable(gl.SCISSOR_TEST);
    },
    // Small still picture for the gallery, painted into a 2D canvas.
    thumb(out, { bg, skin, t = 7 }) {
      if (gl.isContextLost()) return false;
      const w = out.width, h = out.height, f = target(w, h), css = w / 2; let ok = true;
      if (bg) ok = scene(bg, t, 0, 1, w, h, w / h); else { gl.viewport(0, 0, w, h); flat('10131a', 1); }
      if (skin) { const u = css / 100, vh = (h / w) * css; gl.viewport(0, 0, w, h); drawNotes([{ x: 20 * u, y: vh * 0.12, w: 24 * u, h: vh * 0.62, seed: 0.31, alpha: 1 }, { x: 56 * u, y: vh * 0.28, w: 24 * u, h: vh * 0.62, seed: 0.72, left: 1, alpha: 1 }], skin, t, css, vh); }
      const px = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); drop(f); gl.bindFramebuffer(gl.FRAMEBUFFER, null); lastKey = '';
      const c = out.getContext('2d'), im = c.createImageData(w, h);
      for (let y = 0; y < h; y++) im.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
      for (let i = 3; i < im.data.length; i += 4) im.data[i] = 255;
      c.putImageData(im, 0, 0); return ok;
    },
  };
}
