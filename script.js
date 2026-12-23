(() => {
'use strict';

/* ------------------------------------------------------------------ *
 *  Config
 * ------------------------------------------------------------------ */
// cx   – x‑centre of the figure inside the 16:9 frame (0..1)
// shw  – width of the grass shadow (fraction of tile width)
const PROJECTS = [
  { n: 'I',   name: 'by_herline', src: 'img/ghost-1-by_herline.png', cx: 0.164, shw: 0.085 },
  { n: 'II',  name: 'aiuta',      src: 'img/ghost-2-aiuta.png',      cx: 0.391, shw: 0.085 },
  { n: 'III', name: 'extaeasy',   src: 'img/ghost-3-extaeasy.png',   cx: 0.611, shw: 0.125 },
  { n: 'IV',  name: 'my path',       src: 'img/ghost-4-path.png',       cx: 0.838, shw: 0.110 },
];
const BG = 'img/bg-ruins.jpg';
const FOOT_Y = 0.858;    // where figures touch the grass (fraction of tile height)
const HEAD_Y = 0.625;    // top of the figures
const CHEST_Y = 0.74;
// Every figure opens its own page. bg = the page's first colour, so the cloth hands over without a flash.
// Set PAGES to null to go back to the old sections inside index.html.
const PAGES = [
  { url: 'by_herline/', bg: '#ffffff' },
  { url: 'aiuta/',      bg: '#3906f2' },
  { url: 'extaeasy/',   bg: '#eceae6' },
  { url: 'path/',       bg: '#000000' },
];
const TILES = 4;         // the world repeats every tile; the track is shifted by one tile so a left neighbour always exists
// tile = picture columns 100…1900 (pillar → pillar) of the 2000px frame
const tx = c => ((c * 2000 - 100) / 1800) * 100;   // frame fraction → % of tile width

const $ = (s, r = document) => r.querySelector(s);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

const hero = $('#hero'), stage = $('#stage'), track = $('#track');
const marquee = $('#marquee'), mtrack = $('#mtrack');
const page = $('#page'), glCanvas = $('#gl'), veil = $('#veil');
const ptEl = $('#path'), ptBack = $('#ptBack');
const aiEl = $('#ai'), aiBack = $('#aiBack'), aiScroll = $('#aiScroll');
const exEl = $('#ex'), exBack = $('#exBack'), exScroll = $('#exScroll'), exImg = $('#exImg');
const bhEl = $('#bh'), bhScroll = $('#bhScroll'), bhBack = $('#bhBack');
if (window.EX_MARK) $('#exMark').src = window.EX_MARK.src;
if (window.AI_LOGO) { $('#aiImg').src = window.AI_LOGO.src; $('#aiMark').src = window.AI_LOGO.src; }
if (window.BH_LOGO) { $('#bhLogo').src = window.BH_LOGO.src; $('#itLogo').src = window.BH_LOGO.src; $('#s4Logo').src = window.BH_LOGO.src; }

const state = {
  off: 0, vel: 0,                 // camera offset (px) and its velocity
  W: 0, vw: innerWidth, vh: innerHeight,
  active: -1, mHover: -1, overMarquee: false,
  dragging: false, moved: 0,
  busy: false, paused: false,
  mOff: 0, mSpeed: 1, gw: 1,
};
const pointer = { x: 0, y: 0, inside: false, mouse: false };

/* ------------------------------------------------------------------ *
 *  Build the world
 * ------------------------------------------------------------------ */
function buildTiles() {
  let html = '';
  for (let k = 0; k < TILES; k++) {
    html += `<div class="tile" data-k="${k}">
      <img class="bg" src="${BG}" alt="" draggable="false">
      ${PROJECTS.map((p, i) => `<div class="sh" data-i="${i}" style="left:${tx(p.cx)}%;top:${FOOT_Y * 100}%;width:${p.shw * 2000 / 18}%"><i></i></div>`).join('')}
      ${PROJECTS.map((p, i) => `<div class="g" data-i="${i}"><div class="bob">
          <img src="${p.src}" alt="" draggable="false">
          <span class="num" style="left:${tx(p.cx)}%;top:${HEAD_Y * 100}%">${p.n}</span>
        </div></div>`).join('')}
      <div class="cols">${PROJECTS.map((p, i) =>
        `<button class="col" type="button" data-i="${i}" tabindex="${k ? -1 : 0}" aria-label="${p.n} — ${p.name}"></button>`).join('')}
      </div>
    </div>`;
  }
  track.innerHTML = html;
}
buildTiles();
const indexed = [...track.querySelectorAll('.sh,.g')];   // elements that react to hover

/* ------------------------------------------------------------------ *
 *  Marquee (JS-driven so it can ease to a stop on hover)
 * ------------------------------------------------------------------ */
function buildMarquee() {
  const unit = PROJECTS.map((p, i) =>
    `<button class="mi" type="button" data-i="${i}">${p.n} - ${p.name}</button><span class="dot">·</span>`).join('');
  mtrack.innerHTML = `<div class="grp">${unit}</div>`;
  const grp = mtrack.firstElementChild;
  const uw = grp.getBoundingClientRect().width || 600;
  const n = Math.max(1, Math.ceil((innerWidth * 1.15) / uw));
  grp.innerHTML = unit.repeat(n);
  state.gw = grp.getBoundingClientRect().width;
  const twin = grp.cloneNode(true);
  twin.setAttribute('aria-hidden', 'true');
  twin.querySelectorAll('button').forEach(b => b.tabIndex = -1);
  mtrack.appendChild(twin);
}

/* ------------------------------------------------------------------ *
 *  Active (hover) state
 * ------------------------------------------------------------------ */
function setActive(i) {
  if (i === state.active) return;
  state.active = i;
  const apply = el => {
    const idx = +el.dataset.i;
    el.classList.toggle('on', i >= 0 && idx === i);
    el.classList.toggle('dim', i >= 0 && idx !== i);
  };
  indexed.forEach(apply);
  mtrack.querySelectorAll('.mi').forEach(apply);
}

marquee.addEventListener('mouseenter', () => { state.overMarquee = true; });
marquee.addEventListener('mouseleave', () => { state.overMarquee = false; state.mHover = -1; });
mtrack.addEventListener('mouseover', e => {
  const b = e.target.closest('.mi'); state.mHover = b ? +b.dataset.i : -1;
});
mtrack.addEventListener('mouseout', e => {
  if (!e.relatedTarget || !e.relatedTarget.closest || !e.relatedTarget.closest('.mi')) state.mHover = -1;
});
mtrack.addEventListener('click', e => {
  const b = e.target.closest('.mi'); if (b) enterFromMarquee(+b.dataset.i);
});

/* ------------------------------------------------------------------ *
 *  Pointer: edge panning, drag, wheel
 * ------------------------------------------------------------------ */
window.addEventListener('pointermove', e => {
  pointer.mouse = e.pointerType === 'mouse';
  pointer.x = e.clientX; pointer.y = e.clientY;
  pointer.inside = pointer.mouse;
});
document.documentElement.addEventListener('mouseleave', () => { pointer.inside = false; });
document.documentElement.addEventListener('mouseenter', () => { if (pointer.mouse) pointer.inside = true; });

let drag = null;
stage.addEventListener('pointerdown', e => {
  if (state.busy || (e.pointerType === 'mouse' && e.button !== 0)) return;
  drag = { id: e.pointerId, x: e.clientX, t: performance.now(), v: 0, captured: false };
  state.moved = 0;
});
window.addEventListener('pointermove', e => {
  if (!drag || e.pointerId !== drag.id) return;
  const now = performance.now(), dx = e.clientX - drag.x, dt = Math.max(1, now - drag.t) / 1000;
  state.moved += Math.abs(dx);
  if (state.moved > 6) {
    if (!drag.captured) { try { stage.setPointerCapture(e.pointerId); } catch (_) {} drag.captured = true; }
    state.dragging = true; stage.classList.add('dragging');
    state.off -= dx;
    drag.v = drag.v * 0.6 + (-dx / dt) * 0.4;
  }
  drag.x = e.clientX; drag.t = now;
});
const endDrag = e => {
  if (!drag || e.pointerId !== drag.id) return;
  if (state.dragging) state.vel = clamp(drag.v, -2600, 2600);
  drag = null; state.dragging = false; stage.classList.remove('dragging');
  setTimeout(() => { state.moved = 0; }, 0);
};
window.addEventListener('pointerup', endDrag);
window.addEventListener('pointercancel', endDrag);

stage.addEventListener('wheel', e => {
  if (state.busy) return;
  e.preventDefault();
  const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
  state.off += d * 0.9;
}, { passive: false });

// click on an arch column
track.addEventListener('click', e => {
  const col = e.target.closest('.col');
  if (!col || state.moved > 6 || state.busy) return;
  const i = zoneAt(e.clientX, e.clientY);
  if (i < 0 || i !== +col.dataset.i) return;
  const ghost = col.closest('.tile').querySelector(`.g[data-i="${i}"] img`);
  enter(i, ghost);
});

/* hit zone: only the figure itself and a little space around it (not the whole arch) */
const ZONE = { hw: 0.052, top: 0.555, bot: 0.885 };       // half-width as frame fraction, vertical range as frame fractions
function zoneAt(px, py, stay = -1) {   // `stay`: the figure already active keeps a slightly wider zone (no flicker at the edge)
  const W = state.W, H = W / 1.6, w = wrapped();
  const top = track.getBoundingClientRect().top;
  const y = (py - top) / H;
  const m = stay >= 0 ? 0.05 : 0;
  if (y < ZONE.top - m || y > ZONE.bot + m) return -1;
  const pos = (((px + w) % W) + W) % W;
  for (let i = 0; i < PROJECTS.length; i++) {
    const c = tx(PROJECTS[i].cx) / 100 * W, hw = ZONE.hw * (i === stay ? 1.4 : 1) * 2000 / 1800 * W;
    if (Math.min(Math.abs(pos - c), Math.abs(pos - c - W), Math.abs(pos - c + W)) <= hw) return i;
  }
  return -1;
}

/* edge-scroll speed target (px/s) */
function edgeTarget() {
  if (!pointer.inside || state.busy || state.dragging || state.overMarquee) return 0;
  const p = pointer.x / state.vw;
  const max = Math.min(1500, state.vw * 0.8);
  if (p < 0.25) return -Math.pow((0.25 - p) / 0.25, 1.4) * max;
  if (p > 0.75) return  Math.pow((p - 0.75) / 0.25, 1.4) * max;
  return 0;
}

/* ------------------------------------------------------------------ *
 *  Main loop
 * ------------------------------------------------------------------ */
let last = performance.now();
const hov = { want: -1, since: 0 };
function wrapped() { const P = state.W; return ((state.off % P) + P) % P; }

function tick(now) {
  requestAnimationFrame(tick);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (state.paused) return;

  if (!state.dragging) {
    state.vel += (edgeTarget() - state.vel) * (1 - Math.exp(-dt * 4.5));
    if (Math.abs(state.vel) < 0.05) state.vel = 0;
    state.off += state.vel * dt;
  }
  const w = wrapped();
  track.style.transform = `translate3d(${-(w + state.W)}px,0,0)`;

  // hover target
  let want = -1;
  if (!state.busy) {
    if (state.mHover >= 0) want = state.mHover;
    else if (!state.overMarquee && pointer.inside && !state.dragging) {
      want = zoneAt(pointer.x, pointer.y, state.active);
    }
  } else want = state.active;
  track.style.cursor = (!state.busy && state.mHover < 0 && want >= 0) ? 'pointer' : '';
  if (want !== hov.want) { hov.want = want; hov.since = now; }
  if (state.busy || want === -1 || now - hov.since > 160) setActive(want);

  // marquee
  const target = state.overMarquee ? 0 : 1;
  state.mSpeed += (target - state.mSpeed) * (1 - Math.exp(-dt * 6));
  state.mOff = (state.mOff + 46 * state.mSpeed * dt) % state.gw;
  mtrack.style.transform = `translate3d(${-state.mOff}px,0,0)`;
}

function measure() {
  state.vw = innerWidth; state.vh = innerHeight;
  const t = track.firstElementChild; state.W = t ? t.offsetWidth : state.vw;
}
let rzT;
addEventListener('resize', () => {
  measure(); clearTimeout(rzT); rzT = setTimeout(buildMarquee, 150);
  if (gl) gl.resize();
});

/* ------------------------------------------------------------------ *
 *  WebGL cloth (Three.js)
 * ------------------------------------------------------------------ */
const NOISE = `
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
  return mix(mix(h(i),h(i+vec2(1.0,0.0)),f.x),mix(h(i+vec2(0.0,1.0)),h(i+vec2(1.0,1.0)),f.x),f.y);}
`;
const FOLDS = `
float ridge(vec2 p){ return 1.0 - abs(2.0 * n(p) - 1.0); }
// fabric height: pleats fanning out from the "head" point above the sheet + irregular ridges
float H(vec2 q, float seed, float fq, float t){
  vec2 d = q - vec2(0.0, 0.62);
  float L = length(d);
  float a = atan(d.x, -d.y);
  float warp = n(vec2(a * 2.5 + seed, L * 3.0 - t * 0.25));
  float pl = sin(a * (14.0 * fq) + warp * 4.0 + seed) * smoothstep(0.05, 0.6, L - 0.1);
  vec2 w = q + 0.22 * vec2(n(q * 2.0 + seed), n(q * 2.0 - seed));
  float rg = ridge(w * 3.0 * fq + seed + t * 0.1) * 0.65 + ridge(w * 6.2 * fq - seed) * 0.35;
  return pl * 0.6 + (rg * 2.0 - 1.1) * 0.5;
}
`;
const VERT = `
uniform float uP, uTime, uSeed, uScaleMul, uShadow, uFlat;
uniform vec3 uOrigin;
uniform vec2 uStart;
varying vec3 vW; varying vec2 vQ; varying float vFold; varying vec3 vN;
${NOISE}
${FOLDS}
vec3 P(vec2 q){
  float r = length(q) * 2.0;
  float e = uP * uP * (3.0 - 2.0 * uP);
  float grow = pow(uP, 0.65);
  vec2 size = mix(uStart, vec2(4.3) * uScaleMul, grow);
  vec2 p = q * size;

  float folds = H(q, uSeed, 1.0, uTime);
  float calm = 1.0 - uFlat;                              // geometry settles when the sheet relaxes
  float amp = 0.2 * smoothstep(0.02, 0.3, uP) * (0.35 + r) * calm;
  float rip = sin(r * 7.5 - uP * 13.0 + uSeed) * exp(-r * 0.9) * (1.0 - 0.55 * uP);   // shaken open

  float z = pow(e, 1.15) * 4.45;                       // flies at the camera
  z -= pow(r, 1.5) * 0.95 * (0.4 + 0.6 * uP) * calm;   // edges trail: billow
  z += folds * amp + rip * amp * 1.2;

  float tw = (1.0 - uP) * 0.5 * sin(uSeed) * calm;     // slow twist while unfurling
  p = mat2(cos(tw), -sin(tw), sin(tw), cos(tw)) * p;
  p += (vec2(n(q * 3.0 + uTime * 0.5 + uSeed), n(q * 3.0 - uTime * 0.4 + uSeed)) - 0.5) * 0.2 * uP * calm;

  vec2 o = uOrigin.xy * (1.0 - pow(uP, 1.2));          // drifts to screen centre
  o.x += sin(uP * 3.14159) * 0.28 * sin(uSeed * 2.0);  // gentle sideways swing
  vec3 pos = vec3(o + p, z);
  if (uShadow > 0.5) pos += vec3(0.06, -0.09, -0.12) * (0.3 + uP);   // cast shadow sits behind
  return pos;
}
void main(){
  vec2 q = position.xy;
  vec3 pos = P(q);
  const float d = 0.004;
  vec3 N = normalize(cross(P(q + vec2(d, 0.0)) - pos, P(q + vec2(0.0, d)) - pos));   // smooth normal
  vN = N.z < 0.0 ? -N : N;
  vW = pos; vQ = q; vFold = H(q, uSeed, 1.0, uTime);
  gl_Position = projectionMatrix * viewMatrix * vec4(pos, 1.0);
}`;
// the 'by herline' print on the back of the cloth: same vertex shader, so it folds and billows with the sheet
const FRAG_LOGO = `
uniform float uP, uFlat, uLogoA, uInv, uScaleMul;
uniform vec2 uStart; uniform vec4 uLogo; uniform sampler2D uTex;
varying vec2 vQ; varying vec3 vN;
void main(){
  vec2 size = mix(uStart, vec2(4.3) * uScaleMul, pow(uP, 0.65));
  vec2 uv = (vQ * size - uLogo.zw) / uLogo.xy + 0.5;
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) discard;
  float a = texture2D(uTex, uv).a * uLogoA;
  vec3 ink = mix(vec3(0.035), vec3(1.0), uInv);
  float lit = dot(normalize(vN), normalize(vec3(-0.5, 0.62, 0.6)));
  ink *= mix(0.8 + 0.4 * smoothstep(-0.3, 0.9, lit), 1.0, uFlat) * (1.0 - uInv) + uInv;   // faint fold shading on the print
  gl_FragColor = vec4(ink, a);
}`;
const FRAG = `
uniform float uP, uTime, uSeed, uFlat, uShadow, uWhite, uInv;
varying vec3 vW; varying vec2 vQ; varying float vFold; varying vec3 vN;
${NOISE}
${FOLDS}
void main(){
  vec2 sq = vec2(vQ.x * 1.1, vQ.y);
  float d2 = pow(pow(abs(sq.x), 3.0) + pow(abs(sq.y), 3.0), 1.0 / 3.0) * 2.0;   // soft square
  float edge = 1.0 + (n(normalize(vQ + vec2(1e-5)) * 2.5 + uSeed + uTime * 0.5) - 0.5) * 0.45;
  edge = mix(edge, 2.4, smoothstep(0.5, 0.88, uP));
  float fade = smoothstep(0.0, 0.14, uP);

  if (uShadow > 0.5) {                                  // soft shadow the sheet throws on the scene
    float a = 1.0 - smoothstep(edge - 0.5, edge + 0.05, d2);
    gl_FragColor = vec4(0.05, 0.06, 0.04, a * 0.36 * fade * (1.0 - uFlat));
    return;
  }

  float contrast = 0.9 * smoothstep(0.0, 0.25, uP);
  // fine per-pixel pleats (bump mapping) on top of the smooth geometry
  const float eps = 0.004;
  float h0 = H(vQ, uSeed, 2.2, uTime);
  float hx = H(vQ + vec2(eps, 0.0), uSeed, 2.2, uTime);
  float hy = H(vQ + vec2(0.0, eps), uSeed, 2.2, uTime);
  vec3 bump = vec3((h0 - hx) / eps, (h0 - hy) / eps, 0.0) * 0.0042;

  vec3 N = normalize(normalize(vN) + bump * contrast);
  vec3 L = normalize(vec3(-0.5, 0.62, 0.6));
  float lit = dot(N, L);
  float shade = smoothstep(-0.3, 0.9, lit);
  float s = mix(1.0, shade, contrast);
  vec3 base = mix(vec3(0.953, 0.949, 0.933), vec3(1.0), uWhite);
  vec3 dark = vec3(0.66, 0.645, 0.62);
  vec3 col = mix(dark, base, pow(s, 0.9));
  float rim = smoothstep(0.55, 1.0, d2 / max(edge, 0.001));      // light bleeding through the thin rim
  col = mix(col, vec3(0.99, 0.985, 0.97), rim * 0.5 * (1.0 - uFlat));
  col = mix(col, base, uFlat);
  col = mix(col, vec3(0.0), uInv);                               // polarity flip: milk/white -> black

  float a = (1.0 - smoothstep(edge - 0.07, edge, d2)) * fade;
  gl_FragColor = vec4(col, a);
}`;

function initGL() {
  if (!window.THREE) return null;
  try {
    const renderer = new THREE.WebGLRenderer({ canvas: glCanvas, alpha: true, antialias: true });
    renderer.setClearColor(0x000000, 0);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 30);
    camera.position.z = 5;
    const geo = new THREE.PlaneGeometry(1, 1, 140, 140);
    const tex = window.BH_LOGO ? new THREE.TextureLoader().load(window.BH_LOGO.src) : null;
    if (tex) tex.anisotropy = 4;
    const texEx = window.EX_LOGO ? new THREE.TextureLoader().load(window.EX_LOGO.src) : null;
    if (texEx) texEx.anisotropy = 4;
    const texAi = window.AI_LOGO ? new THREE.TextureLoader().load(window.AI_LOGO.src) : null;
    if (texAi) texAi.anisotropy = 4;
    const texPt = window.PT_LOGO ? new THREE.TextureLoader().load(window.PT_LOGO.src) : null;
    if (texPt) texPt.anisotropy = 4;
    const mk = (seed, mul, order, shadow = false, frag = FRAG) => {
      const mat = new THREE.ShaderMaterial({
        vertexShader: VERT, fragmentShader: frag, transparent: true, depthWrite: false, side: THREE.DoubleSide,
        uniforms: {
          uP: { value: 0 }, uTime: { value: 0 }, uSeed: { value: seed }, uFlat: { value: 0 },
          uScaleMul: { value: mul }, uShadow: { value: shadow ? 1 : 0 }, uWhite: { value: 0 }, uInv: { value: 0 }, uLogoA: { value: 0 },
          uLogo: { value: new THREE.Vector4(0.2, 0.06, 0, 0) }, uTex: { value: tex }, uOrigin: { value: new THREE.Vector3() }, uStart: { value: new THREE.Vector2(0.3, 0.5) },
        },
      });
      const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = order; scene.add(m); return m;
    };
    const back = mk(4.1, 0.9, 1), front = mk(1.7, 1.0, 2), shade = mk(1.7, 1.0, 0, true);
    const logo = mk(1.7, 1.0, 3, false, FRAG_LOGO); logo.visible = false;
    const all = [back, front, shade, logo];
    const api = {
      renderer, camera, meshes: all, fx: { white: 0, inv: 0, logoA: 0, logo: false },
      resize() {
        renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
        renderer.setSize(innerWidth, innerHeight, false);
        camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
      },
      halfH: Math.tan(THREE.MathUtils.degToRad(22.5)) * 5,
      render(p, flat, time) {
        back.material.uniforms.uP.value = clamp((p - 0.1) / 0.9, 0, 1);
        front.material.uniforms.uP.value = p;
        shade.material.uniforms.uP.value = p; logo.material.uniforms.uP.value = p;
        logo.visible = api.fx.logo;
        for (const m of all) {
          const u = m.material.uniforms;
          u.uFlat.value = flat; u.uTime.value = time; u.uWhite.value = api.fx.white; u.uInv.value = api.fx.inv; u.uLogoA.value = api.fx.logoA;
        }
        renderer.render(scene, camera);
      },
      setLogo(which) {
        const L = which === 'ex' ? window.EX_LOGO : which === 'ai' ? window.AI_LOGO : which === 'pt' ? window.PT_LOGO : window.BH_LOGO; if (!L) return;
        logo.material.uniforms.uTex.value = which === 'ex' ? texEx : which === 'ai' ? texAi : which === 'pt' ? texPt : tex;
        const viewH = 2 * Math.tan(THREE.MathUtils.degToRad(22.5)) * 0.55, viewW = viewH * (innerWidth / innerHeight);
        const frac = innerWidth < 700 && which !== 'ex' ? (which === 'ai' ? 0.64 : which === 'pt' ? 0.84 : 0.62) : L.width;
        const w = frac * viewW;
        logo.material.uniforms.uLogo.value.set(w, w / L.aspect, (L.cx - 0.5) * viewW, -(L.cy - 0.5) * viewH);
      },
      setOrigin(sx, sy, gw, gh) {
        const hh = api.halfH, hw = hh * (innerWidth / innerHeight);
        const x = (sx / innerWidth * 2 - 1) * hw, y = -(sy / innerHeight * 2 - 1) * hh;
        const w = gw / innerHeight * 2 * hh, h = gh / innerHeight * 2 * hh;
        for (const m of all) {
          m.material.uniforms.uOrigin.value.set(x, y, 0);
          m.material.uniforms.uStart.value.set(w * 0.8, h * 0.7);
        }
      },
    };
    api.resize();
    api.render(0, 0, 0);          // warm-up: compile shaders before first click
    return api;
  } catch (err) {
    console.warn('WebGL unavailable, using fallback transition', err);
    return null;
  }
}
let gl = null;

/* ------------------------------------------------------------------ *
 *  Transition: ghost → cloth → project page
 * ------------------------------------------------------------------ */
function enterFromMarquee(i) {
  if (state.busy) return;
  state.busy = true;
  // pick the instance of figure i closest to the screen centre
  const pickInstance = () => {
    let best = null, bd = Infinity;
    track.querySelectorAll(`.g[data-i="${i}"] img`).forEach(img => {
      const r = img.getBoundingClientRect();
      const x = r.left + PROJECTS[i].cx * r.width;
      const d = Math.abs(x - state.vw / 2);
      if (d < bd) { bd = d; best = { img, x }; }
    });
    return best;
  };
  const b = pickInstance();
  state.busy = false;
  if (Math.abs(b.x - state.vw / 2) > state.vw * 0.3) {
    state.busy = true; state.vel = 0; setActive(i);
    const o = { v: state.off };
    gsap.to(o, {
      v: state.off + (b.x - state.vw / 2), duration: 0.6, ease: 'power2.inOut',
      onUpdate: () => { state.off = o.v; },
      onComplete: () => { state.busy = false; const n = pickInstance(); enter(i, n.img); },
    });
  } else enter(i, b.img);
}

function enter(i, ghostImg) {
  if (state.busy) return;
  state.busy = true; state.vel = 0; setActive(i);
  const p = PROJECTS[i];
  const r = ghostImg.getBoundingClientRect();           // full frame box incl. current levitation
  const gx = r.left + p.cx * r.width;
  const top = r.top + HEAD_Y * r.height, bot = r.top + (FOOT_Y + 0.005) * r.height;
  const chest = r.top + CHEST_Y * r.height;
  const gh = bot - top;

  // flying clone of the figure
  const clone = ghostImg.cloneNode();
  clone.className = 'rush';
  Object.assign(clone.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px',
    transformOrigin: `${p.cx * 100}% ${CHEST_Y * 100}%` });
  document.body.appendChild(clone);
  const g = ghostImg.closest('.g'); g.style.transition = 'none'; g.style.visibility = 'hidden';

  const bhFlow = i === 0 && gl && window.BH_LOGO;          // I - by_herline: cloth with the logo, then the black page
  const exFlow = i === 2 && gl && window.EX_LOGO;
  const aiFlow = i === 1 && gl && window.AI_LOGO;
  const ptFlow = i === 3 && gl && window.PT_LOGO;                              // II - extaeasy: milk page torn out from under the cloth
  const tl = gsap.timeline({ onComplete: () => (PAGES ? openPage(i) : bhFlow ? showBH(clone, g) : exFlow ? showEX(clone, g) : aiFlow ? showAI(clone, g) : ptFlow ? showPT(clone, g) : showPage(i, clone, g)) });
  if (bhFlow || exFlow || aiFlow || ptFlow) tl.timeScale(0.72);
  gsap.set(stage, { transformOrigin: `${gx}px ${chest}px` });
  // the world leans in, the figure surges forward, the other things step aside
  tl.to(stage, { scale: 1.22, duration: 1.2, ease: 'power2.in' }, 0)
    .to(marquee, { opacity: 0, y: 10, duration: 0.4, ease: 'power1.out' }, 0)
    .to(clone, { scale: 3.2, x: (state.vw / 2 - gx) * 0.45, y: (state.vh / 2 - chest) * 0.3,
      duration: 0.8, ease: 'power3.in' }, 0)
    .to(clone, { opacity: 0, duration: 0.25, ease: 'none' }, 0.6);

  if (bhFlow) {
    gl.setOrigin(gx, top + gh * 0.2, gh * 0.55, gh * 0.9); gl.setLogo();
    Object.assign(gl.fx, { white: 1, inv: 0, logoA: 0, logo: true });
    glCanvas.style.display = 'block'; glCanvas.style.opacity = 1;
    bhEl.style.overflow = 'hidden';                             // scroll stays locked during the whole transition
    const u = { p: 0, flat: 0, logoA: 0, inv: 0 }, t0 = performance.now();
    const draw = () => { gl.fx.logoA = u.logoA; gl.fx.inv = u.inv; gl.render(u.p, u.flat, (performance.now() - t0) / 1000); };
    draw();
    tl.to(u, { p: 1, duration: 0.75, ease: 'power1.in', onUpdate: draw }, 0)                  // 0.00-0.75 cloth flies in and fills the screen
      .to(u, { logoA: 1, duration: 0.45, ease: 'power1.inOut', onUpdate: draw }, 0.25)       // the print on its back unrolls with it
      .to(u, { flat: 1, duration: 0.45, ease: 'sine.inOut', onUpdate: draw }, 0.5)           // folds relax, logo settles dead centre
      .to(u, { inv: PAGES ? 0 : 1, duration: 0.25, ease: 'sine.inOut', onUpdate: draw }, 1.15)           // 1.15-1.40 white -> black, ink -> white
      .to({}, { duration: 0.05 }, 1.4);                                                       // timeline ends at 1.45
  } else if (exFlow) {                                        // II - extaeasy: same cloth, the lettering is printed on its back
    gl.setOrigin(gx, top + gh * 0.2, gh * 0.55, gh * 0.9); gl.setLogo('ex');
    Object.assign(gl.fx, { white: 0, inv: 0, logoA: 0, logo: !PAGES });     // new pages have their own covers: the cloth stays blank
    glCanvas.style.display = 'block'; glCanvas.style.opacity = 1;
    exEl.style.overflow = 'hidden';                             // scroll stays locked during the whole transition
    const u = { p: 0, flat: 0, logoA: 0 }, t0 = performance.now();
    const draw = () => { gl.fx.logoA = u.logoA; gl.render(u.p, u.flat, (performance.now() - t0) / 1000); };
    draw();
    tl.to(u, { p: 1, duration: 0.75, ease: 'power1.in', onUpdate: draw }, 0)                  // 0.00-0.75 cloth flies in and fills the screen
      .to(u, { logoA: 1, duration: 0.45, ease: 'power1.inOut', onUpdate: draw }, 0.25)       // the lettering unrolls with it
      .to(u, { flat: 1, duration: 0.45, ease: 'sine.inOut', onUpdate: draw }, 0.5)           // folds relax, lettering settles dead centre
      .to({}, { duration: 0.05 }, 1.4);
  } else if (aiFlow) {                                        // III - aiuta: same cloth, the lettering is printed on its back
    gl.setOrigin(gx, top + gh * 0.2, gh * 0.55, gh * 0.9); gl.setLogo('ai');
    Object.assign(gl.fx, { white: 0, inv: 0, logoA: 0, logo: !PAGES });     // new pages have their own covers: the cloth stays blank
    glCanvas.style.display = 'block'; glCanvas.style.opacity = 1;
    aiEl.style.overflow = 'hidden';                             // scroll stays locked during the whole transition
    const u = { p: 0, flat: 0, logoA: 0 }, t0 = performance.now();
    const draw = () => { gl.fx.logoA = u.logoA; gl.render(u.p, u.flat, (performance.now() - t0) / 1000); };
    draw();
    tl.to(u, { p: 1, duration: 0.75, ease: 'power1.in', onUpdate: draw }, 0)                  // 0.00-0.75 cloth flies in and fills the screen
      .to(u, { logoA: 1, duration: 0.45, ease: 'power1.inOut', onUpdate: draw }, 0.25)       // the lettering unrolls with it
      .to(u, { flat: 1, duration: 0.45, ease: 'sine.inOut', onUpdate: draw }, 0.5)           // folds relax, lettering settles dead centre
      .to({}, { duration: 0.05 }, 1.4);
  } else if (ptFlow) {                                        // IV - path: same cloth, the lettering is printed on its back
    gl.setOrigin(gx, top + gh * 0.2, gh * 0.55, gh * 0.9); gl.setLogo('pt');
    Object.assign(gl.fx, { white: 0, inv: 0, logoA: 0, logo: !PAGES });     // new pages have their own covers: the cloth stays blank
    glCanvas.style.display = 'block'; glCanvas.style.opacity = 1;
    ptEl.style.overflow = 'hidden';                             // scroll stays locked during the whole transition
    const u = { p: 0, flat: 0, logoA: 0 }, t0 = performance.now();
    const draw = () => { gl.fx.logoA = u.logoA; gl.render(u.p, u.flat, (performance.now() - t0) / 1000); };
    draw();
    tl.to(u, { p: 1, duration: 0.75, ease: 'power1.in', onUpdate: draw }, 0)                  // 0.00-0.75 cloth flies in and fills the screen
      .to(u, { logoA: 1, duration: 0.45, ease: 'power1.inOut', onUpdate: draw }, 0.25)       // the lettering unrolls with it
      .to(u, { flat: 1, duration: 0.45, ease: 'sine.inOut', onUpdate: draw }, 0.5)           // folds relax, lettering settles dead centre
      .to({}, { duration: 0.05 }, 1.4);
  } else if (gl) {
    gl.setOrigin(gx, top + gh * 0.2, gh * 0.55, gh * 0.9);
    glCanvas.style.display = 'block'; glCanvas.style.opacity = 1;
    const u = { p: 0, flat: 0 }, t0 = performance.now();
    const draw = () => gl.render(u.p, u.flat, (performance.now() - t0) / 1000);
    draw();
    // 0.9s of unfurling (folds stay visible while it covers the screen) …
    tl.to(u, { p: 1, duration: 0.9, ease: 'power1.in', onUpdate: draw }, 0.05)
    // … then the folds relax and the sheet melts into the milk-white page
      .to(u, { flat: 1, duration: 0.6, ease: 'sine.inOut', onUpdate: draw }, 0.85);
  } else {
    gsap.set(veil, { clipPath: `circle(0px at ${gx}px ${chest}px)`, opacity: 1 });
    tl.to(veil, { clipPath: `circle(${Math.hypot(state.vw, state.vh)}px at ${gx}px ${chest}px)`,
      duration: 0.9, ease: 'power2.in' }, 0.05);
  }
}

/* the cloth has covered the screen: melt into the page's colour, then open the page */
function openPage(i) {
  const p = PAGES[i];
  const go = () => {
    try { sessionStorage.setItem('fromArches', '1'); sessionStorage.setItem('backToLab', String(i + 1)); } catch (e) {}
    $('#hero').style.visibility = 'hidden';                     // a page kept in memory must not show the arches when it comes back
    history.replaceState(null, '', location.pathname);       // no tail in the address; browser Back lands in the labyrinth
    location.href = p.url;
  };
  if (i === 0 && gl) return go();                             // white sheet with the logo = the first screen of by_herline
  gsap.set(veil, { clipPath: 'none', background: p.bg });
  gsap.fromTo(veil, { opacity: 0 }, { opacity: 1, duration: 0.3, ease: 'power1.inOut', onComplete: go });
}
// a page restored from the browser cache is frozen in the middle of the transition: start it afresh
addEventListener('pageshow', e => { if (e.persisted && PAGES) { document.documentElement.style.cssText = 'background:#000;visibility:hidden'; try { sessionStorage.setItem('keepPlace', '1'); } catch (err) {} location.reload(); } });

function showBH(clone, g) {
  bhEl.hidden = false; bhEl.scrollTop = 0;
  hero.style.visibility = 'hidden'; state.paused = true;
  clone.remove(); g.style.visibility = ''; g.style.transition = '';
  gsap.set(stage, { clearProps: 'transform,transformOrigin' });
  gsap.set(marquee, { opacity: 1 });
  setActive(-1);
  gsap.set([bhScroll, bhBack], { opacity: 0 });
  gsap.to(glCanvas, { opacity: 0, duration: 0.3, ease: 'none', onComplete: () => {
    glCanvas.style.display = 'none'; gl.fx.logo = false; Object.assign(gl.fx, { white: 0, inv: 0, logoA: 0 });
    bhEl.style.overflowY = 'auto'; state.busy = false;           // vertical scroll is open from 1.45s
  } });
  gsap.to(bhScroll, { opacity: 0.55, y: 0, duration: 1.0, delay: 0.25, ease: 'power1.out' });
  gsap.to(bhBack, { opacity: 1, duration: 0.9, delay: 0.4, ease: 'power1.out' });
  $('#orderBot').classList.add('show');
}

function showEX(clone, g) {
  exEl.hidden = false; exEl.scrollTop = 0;
  hero.style.visibility = 'hidden'; state.paused = true;
  clone.remove(); g.style.visibility = ''; g.style.transition = '';
  gsap.set(stage, { clearProps: 'transform,transformOrigin' });
  gsap.set(marquee, { opacity: 1 });
  setActive(-1);
  gsap.set([exScroll, exBack], { opacity: 0 });
  gsap.to(glCanvas, { opacity: 0, duration: 0.3, ease: 'none', onComplete: () => {
    glCanvas.style.display = 'none'; gl.fx.logo = false; Object.assign(gl.fx, { white: 0, inv: 0, logoA: 0 });
    exEl.style.overflowY = 'auto'; state.busy = false;           // vertical scroll is open from 1.45s
  } });
  gsap.to(exScroll, { opacity: 0.6, duration: 1.0, delay: 0.25 });
  gsap.to(exBack, { opacity: 1, duration: 0.9, delay: 0.4 });
}

function showAI(clone, g) {
  aiEl.hidden = false; aiEl.scrollTop = 0;
  hero.style.visibility = 'hidden'; state.paused = true;
  clone.remove(); g.style.visibility = ''; g.style.transition = '';
  gsap.set(stage, { clearProps: 'transform,transformOrigin' });
  gsap.set(marquee, { opacity: 1 });
  setActive(-1);
  gsap.set([aiScroll, aiBack], { opacity: 0 });
  gsap.to(glCanvas, { opacity: 0, duration: 0.3, ease: 'none', onComplete: () => {
    glCanvas.style.display = 'none'; gl.fx.logo = false; Object.assign(gl.fx, { white: 0, inv: 0, logoA: 0 });
    aiEl.style.overflowY = 'auto'; state.busy = false;           // vertical scroll is open from 1.45s
  } });
  gsap.to(aiScroll, { opacity: 0.6, duration: 1.0, delay: 0.25 });
  gsap.to(aiBack, { opacity: 1, duration: 0.9, delay: 0.4 });
}

function showPT(clone, g) {
  ptEl.hidden = false; ptEl.scrollTop = 0;
  hero.style.visibility = 'hidden'; state.paused = true;
  clone.remove(); g.style.visibility = ''; g.style.transition = '';
  gsap.set(stage, { clearProps: 'transform,transformOrigin' });
  gsap.set(marquee, { opacity: 1 });
  setActive(-1);
  gsap.set(ptBack, { opacity: 0 });
  gsap.to(glCanvas, { opacity: 0, duration: 0.3, ease: 'none', onComplete: () => {
    glCanvas.style.display = 'none'; gl.fx.logo = false; Object.assign(gl.fx, { white: 0, inv: 0, logoA: 0 });
    ptEl.style.overflowY = 'auto'; state.busy = false;           // scroll opens at ~1.45s
  } });
  const q = (s) => ptEl.querySelectorAll(s);
  // «WHO AM I?» is already there: it was printed on the back of the cloth, so only the quiet frame fades in
  gsap.fromTo([...q('.pt-tl'), ...q('.pt-tr')], { opacity: 0, y: -8 }, { opacity: 1, y: 0, duration: 0.9, delay: 0.2, ease: 'power2.out' });
  gsap.fromTo(q('.pt-bc'), { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.9, delay: 0.5, ease: 'power2.out' });
  gsap.to(ptBack, { opacity: 1, duration: 0.9, delay: 0.5 });
}

function showPage(i, clone, g) {
  const p = PROJECTS[i];
  $('#pageNum').textContent = p.n;
  $('#pageTitle').textContent = p.name;
  page.hidden = false;
  hero.style.visibility = 'hidden'; state.paused = true;
  clone.remove(); g.style.visibility = ''; g.style.transition = '';
  gsap.set(stage, { clearProps: 'transform,transformOrigin' });
  gsap.set(marquee, { opacity: 1 });
  setActive(-1);
  const done = () => {
    glCanvas.style.display = 'none'; gsap.set(veil, { clearProps: 'clipPath', opacity: 0 });
    state.busy = false;
  };
  const target = gl ? glCanvas : veil;
  gsap.to(target, { opacity: 0, duration: 0.5, ease: 'power1.out', onComplete: done });
  gsap.fromTo(page.children, { y: 14, opacity: 0 },
    { y: 0, opacity: (idx, el) => el.classList.contains('page-num') ? 0.6 : el.classList.contains('page-sub') ? 0.5 : 1,
      duration: 0.9, stagger: 0.1, ease: 'power2.out', delay: 0.15, clearProps: 'transform' });
}

$('#bhBack').addEventListener('click', () => {
  if (state.busy) return;
  state.busy = true; bhEl.style.overflow = 'hidden';
  gsap.set(veil, { clipPath: 'none', background: '#000' });
  gsap.timeline()
    .to(veil, { opacity: 1, duration: 0.45, ease: 'power1.in' })
    .add(() => {
      bhEl.hidden = true; $('#orderBot').classList.remove('show'); hero.style.visibility = ''; state.paused = false; last = performance.now();
    })
    .set(veil, { background: '' })
    .to(veil, { opacity: 0, duration: 0.9, ease: 'power1.out', onComplete: () => { state.busy = false; } });
});

exBack.addEventListener('click', () => {
  if (state.busy) return;
  state.busy = true; exEl.style.overflow = 'hidden';
  gsap.set(veil, { clipPath: 'none', background: '#F3F1EC' });
  gsap.timeline()
    .to(veil, { opacity: 1, duration: 0.45, ease: 'power1.in' })
    .add(() => {
      exEl.hidden = true; $('#orderBot').classList.remove('show', 'dark'); hero.style.visibility = ''; state.paused = false; last = performance.now();
    })
    .set(veil, { background: '' })
    .to(veil, { opacity: 0, duration: 0.9, ease: 'power1.out', onComplete: () => { state.busy = false; } });
});

aiBack.addEventListener('click', () => {
  if (state.busy) return;
  state.busy = true; aiEl.style.overflow = 'hidden';
  gsap.set(veil, { clipPath: 'none', background: '#F3F1EC' });
  gsap.timeline()
    .to(veil, { opacity: 1, duration: 0.45, ease: 'power1.in' })
    .add(() => {
      aiEl.hidden = true; $('#orderBot').classList.remove('show', 'dark'); hero.style.visibility = ''; state.paused = false; last = performance.now();
    })
    .set(veil, { background: '' })
    .to(veil, { opacity: 0, duration: 0.9, ease: 'power1.out', onComplete: () => { state.busy = false; } });
});

ptBack.addEventListener('click', () => {
  if (state.busy) return;
  state.busy = true;
  gsap.set(veil, { clipPath: 'none', background: '#F3F2EE' });
  gsap.timeline()
    .to(veil, { opacity: 1, duration: 0.45, ease: 'power1.in' })
    .add(() => { ptEl.hidden = true; gsap.set(ptBack, { opacity: 0 }); hero.style.visibility = ''; state.paused = false; last = performance.now(); })
    .set(veil, { background: '' })
    .to(veil, { opacity: 0, duration: 0.9, ease: 'power1.out', onComplete: () => { state.busy = false; } });
});

/* PATH: questions, answers kept in localStorage */
(function () {
  const Q = (window.QUESTIONS && window.QUESTIONS.length) ? window.QUESTIONS : ['Who am I?'];
  const KEY = 'path.whoami.v1';
  let store = {}; try { store = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) {}
  let k = Math.min(+store.k || 0, Q.length - 1); const ans = store.a || {};
  const el = { c: $('#ptCount'), q: $('#ptQuestion'), a: $('#ptAnswer'), prev: $('#ptPrev'), next: $('#ptNext') };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ k, a: ans })); } catch (e) {} };
  const grow = () => { el.a.style.height = 'auto'; el.a.style.height = el.a.scrollHeight + 'px'; };
  const show = () => {
    el.c.textContent = String(k + 1).padStart(2, '0') + ' / ' + String(Q.length).padStart(2, '0');
    el.q.textContent = Q[k]; el.a.value = ans[k] || ''; grow();
    el.prev.disabled = k === 0; el.next.textContent = k === Q.length - 1 ? 'Finish ✓' : 'Next →';
  };
  const go = (d) => { ans[k] = el.a.value; save(); k = Math.max(0, Math.min(Q.length - 1, k + d)); save(); show(); };
  const entry = () => { ans[k] = el.a.value; return Q.map((q, i) => q + '\n' + ((ans[i] || '').trim() || '—')).join('\n\n'); };
  const finish = () => {
    ans[k] = el.a.value; save();
    const box = $('#ptQ'); box.classList.add('done'); el.c.textContent = ''; el.q.textContent = 'Think deeper.';
    setTimeout(() => {
      ptBack.click();                                           // same fade as «back to arches»: straight to the arches
      setTimeout(() => { k = 0; save(); box.classList.remove('done'); show(); ptEl.scrollTop = 0; }, 1200);
    }, 1900);
  };
  el.a.addEventListener('input', () => { ans[k] = el.a.value; save(); grow(); });
  el.a.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (k < Q.length - 1) go(1); else finish(); } });
  el.prev.addEventListener('click', () => go(-1));
  el.next.addEventListener('click', () => (k === Q.length - 1 ? finish() : go(1)));
  const flash = (b, t) => { const o = b.textContent; b.textContent = t; setTimeout(() => (b.textContent = o), 1400); };
  $('#ptCopy').addEventListener('click', async (e) => {
    const b = e.currentTarget, t = entry();
    try { await navigator.clipboard.writeText(t); } catch (err) { const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); }
    flash(b, 'Copied');
  });
  $('#ptSave').addEventListener('click', () => {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([entry()], { type: 'text/plain;charset=utf-8' }));
    a.download = 'who-am-i.txt'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 500);
  });
  $('#ptClear').addEventListener('click', (e) => {
    if (!confirm('Erase all your answers on this device?')) return;
    for (const x in ans) delete ans[x]; k = 0; save(); show();
  });
  show();
})();

$('#back').addEventListener('click', () => {
  if (state.busy) return;
  state.busy = true;
  gsap.set(veil, { clipPath: 'none' });
  gsap.timeline()
    .to(veil, { opacity: 1, duration: 0.35, ease: 'power1.in' })
    .add(() => {
      page.hidden = true; hero.style.visibility = ''; state.paused = false; last = performance.now();
    })
    .to(veil, { opacity: 0, duration: 0.9, ease: 'power1.out', onComplete: () => { state.busy = false; } });
});

/* ------------------------------------------------------------------ *
 *  Boot
 * ------------------------------------------------------------------ */
// the labyrinth (intro.js) pulls the same cloth off its figures and opens the same pages
window.HERLINE_CLOTH = { get gl() { return gl; }, show: [showBH, showAI, showEX, showPT], state, PAGES, openPage };

async function boot() {
  const imgs = [...track.querySelectorAll('img')];
  const loaded = Promise.all(imgs.map(im => im.decode ? im.decode().catch(() => {}) : Promise.resolve()));
  await Promise.race([loaded, new Promise(r => setTimeout(r, 5000))]);
  if (document.fonts && document.fonts.ready) { await Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 1500))]); }
  measure();
  buildMarquee();
  gl = initGL();
  // the hero starts framed exactly like the intro's last picture (same scale, same centre)
  state.off = (state.W - state.vw) / 2;
  document.body.classList.add('ready');
  gsap.to(veil, { opacity: 0, duration: 1.1, ease: 'power1.out' });
  last = performance.now();
  requestAnimationFrame(tick);
  playIntro();
}

/* Intro → hero hand-over: the hero waits underneath, the intro cross-fades into it. */
function playIntro() {
  if (!window.PathIntro || window.ENTRY_HASH === '#skip') return;
  let back = null;
  try { back = sessionStorage.getItem('backToLab'); sessionStorage.removeItem('backToLab'); } catch (e) {}
  const host = $('#intro'), at = back || (window.ENTRY_HASH.match(/^#labyrinth-([1-4])$/) || [])[1];
  if (!at && window.ENTRY_HASH === '#arches') { window.PathIntro.idle(host, { base: 'img/' }); return; }   // no intro, only the small "start again" sign
  state.busy = true;                       // hero ignores the pointer while the intro plays
  gsap.set(marquee, { opacity: 0 });
  const intro = window.PathIntro.mount(host, {
    base: 'img/', replay: false, start: at ? 10 + 20 * at : 0,       // back from a page: in front of the same figure
    onIntroClearing() {                    // unlock as soon as the fog has mostly parted
      const early = document.getElementById('labOnly'); if (early) early.remove();
      $('#hero').style.visibility = '';
      state.busy = false;
      host.firstElementChild.style.pointerEvents = 'none';
      gsap.to(marquee, { opacity: 1, duration: 1.0, ease: 'power1.out' });
    },
    onIntroComplete() {
      const pi = host.firstElementChild;
      pi.style.pointerEvents = 'none';
      gsap.to(pi, { opacity: 0, duration: 0.8, ease: 'power1.inOut', onComplete: () => intro.destroy() });
    },
  });
}

/* ---------- ITEMS: pages, tap-to-flip, light/dark chrome ---------- */
(() => {
  const pages = [...document.querySelectorAll('.it-page')], num = $('#itNum');
  let cur = 0;
  const go = n => {
    cur = (n + pages.length) % pages.length;
    pages.forEach((p, i) => p.classList.toggle('on', i === cur));
    num.textContent = `[ 0${cur + 1} / 0${pages.length} ]`;
  };
  $('#itPrev').addEventListener('click', () => go(cur - 1));
  $('#itNext').addEventListener('click', () => go(cur + 1));
  const coarse = matchMedia('(hover: none)');
  document.querySelectorAll('.it-card').forEach(c => {
    const hit = c.querySelector('.it-hit');
    if (!hit) return;                                   // the dress only plays its loop
    hit.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') c.classList.add('hov'); });
    hit.addEventListener('pointerleave', () => c.classList.remove('hov'));
    hit.addEventListener('click', () => { if (coarse.matches) c.classList.toggle('flip'); });
    c.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); c.classList.toggle('flip'); } });
  });
  const ob = $('#orderBot'), sec = $('#items');
  const chrome = () => {
    const r = sec.getBoundingClientRect(), vh = innerHeight;
    ob.classList.toggle('dark', r.top < vh - 50 && r.bottom > vh - 50);
    bhEl.classList.toggle('light', r.top < 40 && r.bottom > 40);
  };
  bhEl.addEventListener('scroll', chrome, { passive: true });
  addEventListener('resize', chrome);
})();

/* ---------- dress player: 169 frames in 5 sheets (10 x 4), 30 fps ---------- */
(() => {
  const el = document.querySelector('.it-anim');
  if (!el) return;
  const layers = [...el.children], COLS = 10, ROWS = 4, PER = 40, N = 169, FPS = 30;
  let t0 = 0, last = -1, shown = -1, raf = 0, seen = true;
  const draw = now => {
    raf = 0;
    if (!seen || document.hidden) return;
    const f = Math.floor((now - t0) / (1000 / FPS)) % N;
    if (f !== last) {
      last = f;
      const s = Math.floor(f / PER), k = f % PER;
      if (s !== shown) { if (shown >= 0) layers[shown].classList.remove('on'); layers[s].classList.add('on'); shown = s; }
      layers[s].style.backgroundPosition = `${(k % COLS) / (COLS - 1) * 100}% ${Math.floor(k / COLS) / (ROWS - 1) * 100}%`;
    }
    raf = requestAnimationFrame(draw);
  };
  const run = () => { if (!raf) { t0 = performance.now() - Math.max(last, 0) * (1000 / FPS); raf = requestAnimationFrame(draw); } };
  new IntersectionObserver(es => { seen = es[0].isIntersecting; if (seen) run(); }, { threshold: 0 }).observe(el);
  document.addEventListener('visibilitychange', run);
  run();
})();

/* lookbook: gentle reveal when it scrolls into view (no scroll-jacking) */
(() => {
  const lb = $('#lookbook');
  if (!lb) return;
  new IntersectionObserver((es, o) => { if (es[0].isIntersecting) { lb.classList.add('in'); o.disconnect(); } },
    { root: bhEl, threshold: 0.15 }).observe(lb);
})();

if (window.gsap) boot(); else addEventListener('load', boot);
})();
