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
uniform vec2 uRes; uniform float uTime, uDensity, uErode, uShift, uResidual;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
  return mix(mix(h(i),h(i+vec2(1.,0.)),f.x),mix(h(i+vec2(0.,1.)),h(i+vec2(1.,1.)),f.x),f.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*n(p);p=p*2.03+vec2(1.7,9.2);a*=.5;}return v;}
void main(){
  vec2 uv=gl_FragCoord.xy/uRes; float asp=uRes.x/uRes.y; vec2 p=vec2(uv.x*asp,uv.y);
  float t=uTime;
  // layers drift at different speeds (parallax) and the wind (uShift) carries them sideways and up
  vec2 w1=vec2(uShift*0.55, uShift*0.12), w2=vec2(uShift*0.95, uShift*0.22), w3=vec2(uShift*0.30, 0.);
  vec2 q=vec2(fbm(p*1.5+w3+vec2(t*.030,0.)),fbm(p*1.5+w3+vec2(5.2,1.3)-t*.025));
  float f=fbm(p*2.1+w1+2.3*q+vec2(t*.05,-t*.02));
  float f2=fbm(p*4.6+w2-q*1.6+vec2(-t*.06,t*.03));
  float big=fbm(p*.65+w3*.6+vec2(t*.015,t*.01));          // large-scale pockets: some places thin out first
  float dens=smoothstep(.18,.85,f*.72+f2*.38);
  float field=f*.55+f2*.25+big*.45;                       // ~0..1.2
  // erosion: the threshold rises, so the fog tears into wisps, shrinks to patches and thins out unevenly
  float thr=-.15+uErode*1.3;
  float soft=mix(.55,.22,uErode);
  float body=smoothstep(thr,thr+soft,field);
  float a=uDensity*body*mix(.55,1.,dens)+uResidual*dens;
  a=clamp(a,0.,.97);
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
        <div class="pi-pair pa"><span>P</span><span>A</span></div>
        <div class="pi-pair th"><span>T</span><span>H</span></div>
      </div></div>
      <button class="pi-replay" type="button">replay intro</button>`;
    root.appendChild(el);

    const $ = s => el.querySelector(s), $$ = s => [...el.querySelectorAll(s)];
    const bg = $('.pi-bg'), ghosts = $$('.pi-ghost'), shadows = $$('.pi-shadow');
    const pairs = $$('.pi-pair'), canvas = $('.pi-fog'), fb = $('.pi-fog-fb');

    /* ---------- fog (WebGL) ---------- */
    const fog = { density: 0.9, erode: 0, shift: 0, residual: 0.1 };
    let gl = null, prog, loc = {}, running = true;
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
        ['uRes','uTime','uDensity','uErode','uShift','uResidual'].forEach(k => loc[k] = gl.getUniformLocation(prog, k));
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

    const t0 = performance.now();
    function draw() {
      if (!running) return;
      if (gl) {
        gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform2f(loc.uRes, canvas.width, canvas.height);
        gl.uniform1f(loc.uTime, (performance.now() - t0) / 1000);
        gl.uniform1f(loc.uDensity, fog.density); gl.uniform1f(loc.uErode, fog.erode); gl.uniform1f(loc.uShift, fog.shift); gl.uniform1f(loc.uResidual, fog.residual);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      } else {
        fb.style.opacity = Math.max(fog.density * (1 - fog.erode), fog.residual * 0.6);
      }
    }
    gsap.ticker.add(draw);

    /* ---------- timeline ---------- */
    let tl = null;
    function reset() {
      gsap.set(bg, { filter: 'blur(8px)', scale: 1.0 });
      gsap.set(ghosts, { opacity: 0, filter: 'blur(16px)', y: 12 });
      gsap.set(shadows, { opacity: 0, scale: 0.9 });
      gsap.set(pairs, { opacity: 0, filter: 'blur(8px)' });
      fog.density = 0.9; fog.erode = 0; fog.shift = 0; fog.residual = 0.1;
    }
    function play() {
      if (tl) tl.kill();
      reset();
      tl = gsap.timeline({ onComplete: () => { opts.onIntroComplete && opts.onIntroComplete(); } });
      const END = 5.2;                         // slower, calmer dispersal (was 3.6s)
      const fade = (targets, vars, at) => tl.to(targets, vars, at);

      // 0.4–1.3  PA TH develops through the thick fog (like photo paper)
      fade(pairs[0], { opacity: 1, filter: 'blur(0px)', duration: 0.9, ease: 'power2.out' }, 0.4);
      fade(pairs[1], { opacity: 1, filter: 'blur(0px)', duration: 0.9, ease: 'power2.out' }, 0.5);
      // 1.3–1.9  silence
      // 1.9–2.5  it dissolves back into the haze, for good
      fade(pairs, { opacity: 0, filter: 'blur(10px)', duration: 0.6, ease: 'power2.in' }, 1.9);
      // 2.3–3.6  fog parts, picture sharpens, figures materialise
      fade(bg, { filter: 'blur(0px)', duration: END - 2.3, ease: 'sine.inOut' }, 2.3);
      // natural dispersal: the wind picks up, the fog tears into wisps and thins out unevenly
      fade(fog, { erode: 1, duration: END - 2.3, ease: 'sine.inOut' }, 2.3);
      fade(fog, { shift: 3.2, duration: END - 2.3, ease: 'power1.inOut' }, 2.3);
      fade(fog, { density: 0.25, duration: END - 2.3, ease: 'power1.inOut' }, 2.3);
      const ghostIn = (i, at) => {          // every figure lands exactly at END
        const d = END - at;
        fade(ghosts[i], { opacity: 1, filter: 'blur(0px)', y: 0, duration: d, ease: 'power2.out' }, at);
        fade(shadows[i], { opacity: 1, scale: 1, duration: d, ease: 'power2.out' }, at);
      };
      ghostIn(1, 2.9); ghostIn(2, 2.9);    // II and III first (centre) …
      ghostIn(0, 3.05); ghostIn(3, 3.05);    // … then I and IV, 0.15s later
      // onComplete fires when the timeline ends, at END
      return tl;
    }
    play();

    $('.pi-replay').addEventListener('click', play);

    return {
      replay: play,
      get timeline() { return tl; },
      destroy() {
        running = false; if (tl) tl.kill(); gsap.ticker.remove(draw);
        removeEventListener('resize', resize); root.innerHTML = '';
      },
    };
  }

  window.PathIntro = { mount };
})();
