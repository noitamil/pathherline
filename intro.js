/* PathIntro — cinematic start scene.
 *   const intro = PathIntro.mount(el, { onIntroComplete, base: 'img/' });
 *   intro.replay(); intro.destroy();
 * Needs GSAP on the page. The fog is a WebGL fbm shader (CSS fallback if WebGL is missing). */
(function () {
  'use strict';

  const GHOSTS = [
    { n: 'I',   src: 'ghost-1-by_herline.png', cx: 0.164, shw: 0.075 },
    { n: 'II',  src: 'ghost-2-extaeasy.png',   cx: 0.391, shw: 0.110 },
    { n: 'III', src: 'ghost-3-aiuta.png',      cx: 0.611, shw: 0.075 },
    { n: 'IV',  src: 'ghost-4-path.png',       cx: 0.838, shw: 0.098 },
  ];
  const FOOT_Y = 0.858;

  const VERT = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
  const FRAG = `
precision highp float;
uniform vec2 uRes; uniform float uTime, uDensity, uClear, uResidual; uniform sampler2D uWipe;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
  return mix(mix(h(i),h(i+vec2(1.,0.)),f.x),mix(h(i+vec2(0.,1.)),h(i+vec2(1.,1.)),f.x),f.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*n(p);p=p*2.03+vec2(1.7,9.2);a*=.5;}return v;}
void main(){
  vec2 uv=gl_FragCoord.xy/uRes; float asp=uRes.x/uRes.y; vec2 p=vec2(uv.x*asp,uv.y);
  float t=uTime;
  vec2 q=vec2(fbm(p*1.5+vec2(t*.030,0.)),fbm(p*1.5+vec2(5.2,1.3)-t*.025));
  float f=fbm(p*2.1+2.3*q+vec2(t*.05,-t*.02));
  float f2=fbm(p*4.6-q*1.6+vec2(-t*.06,t*.03));
  float dens=smoothstep(.18,.85,f*.72+f2*.38);
  float veil=mix(.62,1.,dens);
  // clearing grows from the centre outwards: the fog is pushed to the sides
  float dx=abs(uv.x-.5)*2.+(f-.5)*.45;
  float r=-.2+uClear*1.7;
  float mask=smoothstep(r-.3,r+.1,dx);
  // the cursor wipes the fog away: soft, slightly ragged edge that follows the fog's own texture
  float w=texture2D(uWipe,uv).r;
  w=smoothstep(.05,.75,w+(f-.5)*.22*step(.02,w));
  mask*=1.-w;
  float a=mix(uResidual*dens*(1.-w), uDensity*veil, mask);
  vec3 col=mix(vec3(.74,.77,.77),vec3(.97,.97,.955),dens);
  gl_FragColor=vec4(col*a,a);
}`;

  function mount(root, opts) {
    opts = opts || {};
    const base = opts.base || 'img/';
    const gsap = window.gsap;
    root.innerHTML = '';
    const el = document.createElement('div');
    el.className = 'pi';
    el.innerHTML = `
      <div class="pi-frame">
        <img class="pi-layer pi-bg" src="${base}bg-ruins.jpg" alt="">
        ${GHOSTS.map((g, i) => `<div class="pi-shadow" data-i="${i}" style="left:${g.cx * 100}%;top:${FOOT_Y * 100}%;width:${g.shw * 100}%"><i></i></div>`).join('')}
        ${GHOSTS.map((g, i) => `<img class="pi-layer pi-ghost" data-i="${i}" src="${base}${g.src}" alt="">`).join('')}
      </div>
      <canvas class="pi-fog"></canvas>
      <div class="pi-fog-fb"></div>
      <div class="pi-frame pi-titleframe"><div class="pi-title">
        <div class="pi-pair path"><span>P</span><span>A</span><span>T</span><span>H</span></div>
      </div></div>
      <div class="pi-hint">move your cursor</div>
      <button class="pi-replay" type="button">replay intro</button>`;
    root.appendChild(el);

    if (opts.replay === false) el.querySelector('.pi-replay').style.display = 'none';
    const $ = s => el.querySelector(s), $$ = s => [...el.querySelectorAll(s)];
    const bg = $('.pi-bg'), ghosts = $$('.pi-ghost'), shadows = $$('.pi-shadow');
    const pairs = $$('.pi-pair'), canvas = $('.pi-fog'), fb = $('.pi-fog-fb'), hint = $('.pi-hint');

    /* ---------- fog (WebGL) ---------- */
    const fog = { density: 0.68, clear: 0, residual: 0.1 };
    let gl = null, prog, loc = {}, running = true, wipeTex = null;
    try {
      gl = canvas.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false });
      if (gl) {
        const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o);
          if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
        prog = gl.createProgram();
        gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
        gl.linkProgram(prog); gl.useProgram(prog);
        const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
        const a = gl.getAttribLocation(prog, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
        ['uRes','uTime','uDensity','uClear','uResidual','uWipe'].forEach(k => loc[k] = gl.getUniformLocation(prog, k));
        wipeTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, wipeTex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.uniform1i(loc.uWipe, 0);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      }
    } catch (e) { console.warn('fog shader failed, using CSS fog', e); gl = null; }
    if (!gl) canvas.style.display = 'none';

    const SCALE = 0.5;     // fog is soft: render at half resolution
    function resize() {
      if (!gl) return;
      canvas.width = Math.max(2, Math.round(innerWidth * SCALE)); canvas.height = Math.max(2, Math.round(innerHeight * SCALE));
      gl.viewport(0, 0, canvas.width, canvas.height);
    }
    resize(); addEventListener('resize', resize);

    /* ---------- the cursor's wipe map: low-res, soft white stamps along the path ---------- */
    const WW = 192, WH = 108, wipe = document.createElement('canvas');
    wipe.width = WW; wipe.height = WH;
    const wctx = wipe.getContext('2d', { willReadFrequently: true });
    let wipeDirty = true;
    function wipeClear() { wctx.fillStyle = '#000'; wctx.fillRect(0, 0, WW, WH); wipeDirty = true; }
    wipeClear();
    const BRUSH = 15;                                   // radius in wipe pixels (about 8% of the screen width)
    function stamp(x, y) {
      const g = wctx.createRadialGradient(x, y, 0, x, y, BRUSH);
      g.addColorStop(0, 'rgba(255,255,255,.55)'); g.addColorStop(.55, 'rgba(255,255,255,.30)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      wctx.fillStyle = g; wctx.fillRect(x - BRUSH, y - BRUSH, BRUSH * 2, BRUSH * 2);
    }

    const t0 = performance.now();
    function draw() {
      if (!running) return;
      if (gl) {
        if (wipeDirty) { gl.bindTexture(gl.TEXTURE_2D, wipeTex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, wipe); wipeDirty = false; }
        gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform2f(loc.uRes, canvas.width, canvas.height);
        gl.uniform1f(loc.uTime, (performance.now() - t0) / 1000);
        gl.uniform1f(loc.uDensity, fog.density); gl.uniform1f(loc.uClear, fog.clear); gl.uniform1f(loc.uResidual, fog.residual);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      } else {
        fb.style.opacity = Math.max(fog.density * (1 - Math.max(fog.clear, state.cover / FINISH_AT)), fog.residual * 0.6);
      }
    }
    gsap.ticker.add(draw);

    /* ---------- interaction: the fog parts wherever the cursor moves ---------- */
    const FINISH_AT = 0.22;      // share of the screen wiped before the rest clears by itself
    const IDLE_MS = 7000;        // nobody moved at all (touch, no mouse): it clears by itself
    const state = { cover: 0, fin: 0, finishing: false, local: [0, 0, 0, 0], shown: [0, 0, 0, 0], bgP: 0, moved: false };
    let tl = null, last = null, idleTimer = null, sampleAt = 0, done = false;

    function onMove(e) {
      if (state.finishing) return;
      const x = e.clientX / innerWidth * WW, y = e.clientY / innerHeight * WH;
      if (!state.moved) { state.moved = true; clearTimeout(idleTimer); gsap.to(hint, { opacity: 0, duration: 0.8, overwrite: true }); }
      if (last) {
        const dx = x - last.x, dy = y - last.y, d = Math.hypot(dx, dy), step = BRUSH * 0.3;
        for (let k = step; k < d; k += step) stamp(last.x + dx * k / d, last.y + dy * k / d);
      }
      stamp(x, y); last = { x, y }; wipeDirty = true;
    }
    function onLeave() { last = null; }

    // frame (16:9, object-fit: cover) to viewport, so every figure reads the fog right in front of it
    function ghostBox(g) {
      const vw = innerWidth, vh = innerHeight, fw = Math.max(vw, vh * 16 / 9), fh = fw * 9 / 16, ox = (vw - fw) / 2, oy = (vh - fh) / 2;
      const c = v => Math.min(1, Math.max(0, v));
      const x0 = c((ox + (g.cx - 0.075) * fw) / vw), x1 = c((ox + (g.cx + 0.075) * fw) / vw);
      const y0 = c((oy + 0.32 * fh) / vh), y1 = c((oy + 0.88 * fh) / vh);
      return [Math.floor(x0 * WW), Math.floor(y0 * WH), Math.max(1, Math.ceil((x1 - x0) * WW)), Math.max(1, Math.ceil((y1 - y0) * WH))];
    }
    function sample() {
      const all = wctx.getImageData(0, 0, WW, WH).data;
      let s = 0; for (let i = 0; i < all.length; i += 16) s += all[i];
      state.cover = s / (all.length / 16) / 255;                               // mean wipe, 0..1
      GHOSTS.forEach((g, i) => {
        const [x, y, w, h] = ghostBox(g), d = wctx.getImageData(x, y, w, h).data; let t = 0;
        for (let k = 0; k < d.length; k += 4) t += d[k];
        state.local[i] = Math.min(1, t / (d.length / 4) / 255 / 0.4);
      });
    }

    const sm = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
    function frame() {
      if (!running) return;
      const now = performance.now();
      if (!state.finishing && now > sampleAt) {
        sampleAt = now + 90; sample();
        if (state.cover >= FINISH_AT) finish();
      }
      const k = 1 - Math.pow(0.0015, gsap.ticker.deltaRatio() / 60);          // frame-rate independent easing
      state.bgP += (Math.min(1, state.cover / FINISH_AT) - state.bgP) * k;
      const F = state.fin;
      gsap.set(bg, { filter: `blur(${(8 * (1 - Math.max(state.bgP * 0.9, F))).toFixed(2)}px)` });
      const pOp = Math.max(0, Math.min(1 - state.bgP * 1.5, 1 - F));
      gsap.set(pairs, { opacity: pOp, filter: `blur(${(10 * (1 - pOp)).toFixed(2)}px)` });
      GHOSTS.forEach((g, i) => {
        state.shown[i] += (sm(0.12, 0.85, state.local[i]) - state.shown[i]) * k;
        const v = Math.max(state.shown[i], F);
        gsap.set(ghosts[i], { opacity: v, filter: `blur(${(16 * (1 - v)).toFixed(2)}px)`, y: 12 * (1 - v) });
        gsap.set(shadows[i], { opacity: v, scale: 0.9 + 0.1 * v });
      });
      fog.clear = F; fog.density = 0.68 * (1 - F);
    }
    gsap.ticker.add(frame);

    function finish() {
      if (state.finishing) return;
      state.finishing = true; clearTimeout(idleTimer);
      gsap.to(hint, { opacity: 0, duration: 0.6, overwrite: true });
      tl = gsap.to(state, { fin: 1, duration: 2.8, ease: 'sine.inOut', onComplete() {
        if (done) return; done = true; opts.onIntroComplete && opts.onIntroComplete(); } });
    }

    function play() {
      if (tl) tl.kill(); clearTimeout(idleTimer);
      Object.assign(state, { cover: 0, fin: 0, finishing: false, bgP: 0, moved: false });
      state.local.fill(0); state.shown.fill(0); last = null; done = false; sampleAt = 0;
      wipeClear();
      gsap.set(hint, { opacity: 0 });
      gsap.to(hint, { opacity: 0.55, duration: 1.4, delay: 1.2, overwrite: true });   // quiet nudge, once PATH has been read
      idleTimer = setTimeout(finish, IDLE_MS);
      fog.density = 0.68; fog.clear = 0; fog.residual = 0.1;
      return tl;
    }
    addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('pointerleave', onLeave);
    el.style.touchAction = 'none';
    play();

    $('.pi-replay').addEventListener('click', play);

    return {
      replay: play,
      get timeline() { return tl; },
      destroy() {
        running = false; if (tl) tl.kill(); clearTimeout(idleTimer); gsap.ticker.remove(draw); gsap.ticker.remove(frame);
        removeEventListener('pointermove', onMove); document.removeEventListener('pointerleave', onLeave);
        removeEventListener('resize', resize); root.innerHTML = '';
      },
    };
  }

  window.PathIntro = { mount };
})();
