(() => {
'use strict';

/* ------------------------------------------------------------------ *
 *  Config
 * ------------------------------------------------------------------ */
// cx   – x‑centre of the figure inside the 16:9 frame (0..1)
// shw  – width of the grass shadow (fraction of tile width)
const PROJECTS = [
  { n: 'I',   name: 'by_herline', src: 'img/ghost-1-by_herline.png', cx: 0.164, shw: 0.085 },
  { n: 'II',  name: 'extaeasy',   src: 'img/ghost-2-extaeasy.png',   cx: 0.391, shw: 0.125 },
  { n: 'III', name: 'aiuta',      src: 'img/ghost-3-aiuta.png',      cx: 0.611, shw: 0.085 },
  { n: 'IV',  name: 'path',       src: 'img/ghost-4-path.png',       cx: 0.838, shw: 0.110 },
];
const BG = 'img/bg-ruins.jpg';
const FOOT_Y = 0.858;    // where figures touch the grass (fraction of tile height)
const HEAD_Y = 0.625;    // top of the figures
const CHEST_Y = 0.74;
const TILES = 4;         // even number: mirrored pairs => period of 2 tiles

const $ = (s, r = document) => r.querySelector(s);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

const hero = $('#hero'), stage = $('#stage'), track = $('#track');
const marquee = $('#marquee'), mtrack = $('#mtrack');
const page = $('#page'), glCanvas = $('#gl'), veil = $('#veil');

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
      <img class="bg${k % 2 ? ' flip' : ''}" src="${BG}" alt="" draggable="false">
      ${PROJECTS.map((p, i) => `<div class="sh" data-i="${i}" style="left:${p.cx * 100}%;top:${FOOT_Y * 100}%;width:${p.shw * 100}%"><i></i></div>`).join('')}
      ${PROJECTS.map((p, i) => `<div class="g" data-i="${i}"><div class="bob">
          <img src="${p.src}" alt="" draggable="false">
          <span class="num" style="left:${p.cx * 100}%;top:${HEAD_Y * 100}%">${p.n}</span>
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
  const i = +col.dataset.i;
  const ghost = col.closest('.tile').querySelector(`.g[data-i="${i}"] img`);
  enter(i, ghost);
});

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
function wrapped() { const P = state.W * 2; return ((state.off % P) + P) % P; }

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
  track.style.transform = `translate3d(${-w}px,0,0)`;

  // hover target
  let want = -1;
  if (!state.busy) {
    if (state.mHover >= 0) want = state.mHover;
    else if (!state.overMarquee && pointer.inside && !state.dragging) {
      const u = (((pointer.x + w) % state.W) + state.W) % state.W / state.W;
      want = Math.min(3, Math.floor(u * 4));
    }
  } else want = state.active;
  setActive(want);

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
const VERT = `
uniform float uP, uTime, uSeed, uScaleMul;
uniform vec3 uOrigin;
uniform vec2 uStart;
varying vec3 vW; varying vec2 vQ; varying float vFold;
${NOISE}
void main(){
  vec2 q = position.xy;
  float r = length(q) * 2.0;
  vec2 dir = normalize(q + vec2(1e-5));
  float e = uP * uP * (3.0 - 2.0 * uP);
  float grow = pow(uP, 0.7);
  vec2 size = mix(uStart, vec2(4.3) * uScaleMul, grow);
  vec2 p = q * size;

  // soft, organic pleats: ridged noise warped by a slow swirl, plus a few long radial drapes
  vec2 w = q + 0.25 * vec2(n(q * 2.0 + uSeed), n(q * 2.0 - uSeed)) ;
  float r1 = 1.0 - abs(2.0 * n(w * 3.1 + uSeed + uTime * 0.15) - 1.0);
  float r2 = 1.0 - abs(2.0 * n(w * 6.3 - uSeed - uTime * 0.2) - 1.0);
  float drape = sin(atan(dir.y, dir.x) * 3.0 + n(dir * 1.3 + uSeed) * 4.0) * smoothstep(0.1, 0.5, r);
  float folds = (r1 * 0.65 + r2 * 0.35) * 2.0 - 1.1 + drape * 0.6;
  float amp = 0.15 * smoothstep(0.02, 0.35, uP) * (0.35 + r);

  float z = pow(e, 1.15) * 4.45;                       // flies at the camera
  z -= pow(r, 1.5) * 0.95 * (0.4 + 0.6 * uP);          // edges trail: dome / billow
  z += folds * amp;
  p += (vec2(n(q * 3.0 + uTime * 0.5 + uSeed), n(q * 3.0 - uTime * 0.4 + uSeed)) - 0.5) * 0.22 * uP;

  vec2 o = uOrigin.xy * (1.0 - pow(uP, 1.2));          // drifts to screen centre
  vec3 pos = vec3(o + p, z);
  vW = pos; vQ = q; vFold = folds;
  gl_Position = projectionMatrix * viewMatrix * vec4(pos, 1.0);
}`;
const FRAG = `
uniform float uP, uTime, uSeed, uFlat;
varying vec3 vW; varying vec2 vQ; varying float vFold;
${NOISE}
void main(){
  vec3 N = normalize(cross(dFdx(vW), dFdy(vW)));
  if (N.z < 0.0) N = -N;
  vec3 L = normalize(vec3(-0.45, 0.65, 0.62));
  float shade = smoothstep(-0.2, 0.95, dot(N, L));
  float contrast = 0.6 * smoothstep(0.0, 0.3, uP);
  float s = mix(1.0, shade, contrast);
  vec3 base = vec3(0.953, 0.949, 0.933);
  vec3 dark = vec3(0.64, 0.63, 0.61);
  vec3 col = mix(dark, base, s);
  col *= 1.0 - 0.05 * (0.5 + 0.5 * vFold) * contrast;
  col = mix(col, base, uFlat);

  float d2 = length(vQ * vec2(1.15, 1.0)) * 2.0;
  float edge = 1.0 + (n(normalize(vQ + vec2(1e-5)) * 2.0 + uSeed + uTime * 0.5) - 0.5) * 0.4;
  edge = mix(edge, 2.4, smoothstep(0.5, 0.88, uP));
  float a = 1.0 - smoothstep(edge - 0.08, edge, d2);
  a *= smoothstep(0.0, 0.14, uP);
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
    const geo = new THREE.PlaneGeometry(1, 1, 90, 90);
    const mk = (seed, mul, order) => {
      const mat = new THREE.ShaderMaterial({
        vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
        uniforms: {
          uP: { value: 0 }, uTime: { value: 0 }, uSeed: { value: seed }, uFlat: { value: 0 },
          uScaleMul: { value: mul }, uOrigin: { value: new THREE.Vector3() }, uStart: { value: new THREE.Vector2(0.3, 0.5) },
        },
      });
      const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = order; scene.add(m); return m;
    };
    const back = mk(4.1, 0.9, 0), front = mk(1.7, 1.0, 1);
    const api = {
      renderer, camera, meshes: [back, front],
      resize() {
        renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
        renderer.setSize(innerWidth, innerHeight, false);
        camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
      },
      halfH: Math.tan(THREE.MathUtils.degToRad(22.5)) * 5,
      render(p, flat, time) {
        back.material.uniforms.uP.value = clamp((p - 0.1) / 0.9, 0, 1);
        front.material.uniforms.uP.value = p;
        for (const m of [back, front]) { m.material.uniforms.uFlat.value = flat; m.material.uniforms.uTime.value = time; }
        renderer.render(scene, camera);
      },
      setOrigin(sx, sy, gw, gh) {
        const hh = api.halfH, hw = hh * (innerWidth / innerHeight);
        const x = (sx / innerWidth * 2 - 1) * hw, y = -(sy / innerHeight * 2 - 1) * hh;
        const w = gw / innerHeight * 2 * hh, h = gh / innerHeight * 2 * hh;
        for (const m of [back, front]) {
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

  const tl = gsap.timeline({ onComplete: () => showPage(i, clone, g) });
  const stageOrigin = `${gx}px ${chest}px`;
  gsap.set(stage, { transformOrigin: stageOrigin });
  tl.to(stage, { scale: 1.14, duration: 0.95, ease: 'power2.in' }, 0)
    .to([marquee], { opacity: 0, duration: 0.3 }, 0)
    .to(clone, { scale: 3.6, x: (state.vw / 2 - gx) * 0.5, y: (state.vh / 2 - chest) * 0.35,
      duration: 0.62, ease: 'power3.in' }, 0);

  if (gl) {
    gl.setOrigin(gx, top + gh * 0.45, gh * 0.55, gh);
    glCanvas.style.display = 'block'; glCanvas.style.opacity = 1;
    const u = { p: 0, flat: 0 }, t0 = performance.now();
    const draw = () => gl.render(u.p, u.flat, (performance.now() - t0) / 1000);
    tl.to(u, { p: 1, duration: 0.75, ease: 'power2.in', onUpdate: draw }, 0.1)
      .to(u, { flat: 1, duration: 0.3, ease: 'power1.in', onUpdate: draw }, 0.55);
  } else {
    // fallback: expanding milk-white disc
    gsap.set(veil, { clipPath: `circle(0px at ${gx}px ${chest}px)`, opacity: 1 });
    tl.to(veil, { clipPath: `circle(${Math.hypot(state.vw, state.vh)}px at ${gx}px ${chest}px)`,
      duration: 0.75, ease: 'power2.in' }, 0.1);
  }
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
async function boot() {
  const imgs = [...track.querySelectorAll('img')];
  const loaded = Promise.all(imgs.map(im => im.decode ? im.decode().catch(() => {}) : Promise.resolve()));
  await Promise.race([loaded, new Promise(r => setTimeout(r, 5000))]);
  if (document.fonts && document.fonts.ready) { await Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 1500))]); }
  measure();
  buildMarquee();
  gl = initGL();
  state.off = state.W * 0.02;
  document.body.classList.add('ready');
  gsap.to(veil, { opacity: 0, duration: 1.1, ease: 'power1.out' });
  last = performance.now();
  requestAnimationFrame(tick);
}
if (window.gsap) boot(); else addEventListener('load', boot);
})();
