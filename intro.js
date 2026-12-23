/* Labyrinth entrance. Same interface as the old intro, so script.js stays untouched:
 *   PathIntro.mount(host, { base:'img/', onIntroClearing, onIntroComplete })
 * Scroll, swipe, click, arrow keys walk forward. Every figure is a stop; a click on it opens its page. */
(function () {
  'use strict';
  const LABELS = false;                 // names above the figures
  const SHEET = 14, WALK = 99, END = SHEET + WALK;                    // units on the timeline
  const STOPS = [0, SHEET + 16, SHEET + 36, SHEET + 56, SHEET + 76, END];
  // x: centre of the figure in the frame, w: size of the name
  const FIG = [
    { id: 'bh',   back: 'bhBack', name: 'by herline', logo: () => (window.BH_LOGO || {}).src, x: .462, w: 'min(24vw,330px)' },
    { id: 'ai',   back: 'aiBack', name: 'Aiuta',      logo: () => (window.AI_LOGO || {}).src, x: .545, w: 'min(17vw,230px)' },
    { id: 'ex',   back: 'exBack', name: 'ExtaEasy',   logo: () => (window.EX_MARK || {}).src, x: .463, w: 'min(27vw,360px)' },
    { id: 'path', back: 'ptBack', name: 'path',       logo: () => 'img/path-title.png',       x: .546, w: 'min(38vw,520px)' },
  ];
  const AGAIN = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" aria-hidden="true"><path d="M5.2 8.2A8 8 0 1 1 4 12.4"/><path d="M4.6 3.8v4.7h4.7"/></svg>';
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const smooth = u => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
  const pad = (n, l) => String(n).padStart(l, '0');

  /* ---------- the film: rendered stills projected on the real geometry of the curtains, seen by a free camera ---------- */
  const HASH = 'float h2(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}';
  const DEBUG = /labdebug/.test(location.search);
  // pictures are unpacked off the main thread where the browser can do it
  let bitmaps = null;
  const canBitmap = () => bitmaps || (bitmaps = (async () => {
    try {
      const c = document.createElement('canvas'); c.width = 1; c.height = 2; const x = c.getContext('2d'); x.fillStyle = '#f00'; x.fillRect(0, 0, 1, 1); x.fillStyle = '#00f'; x.fillRect(0, 1, 1, 1);
      const b = await createImageBitmap(await new Promise(r => c.toBlob(r)), { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
      x.clearRect(0, 0, 1, 2); x.drawImage(b, 0, 0); return x.getImageData(0, 0, 1, 1).data[2] > 128;
    } catch (e) { return false; }
  })());
  const plain = d => new Promise(r => { const i = new Image(); i.onload = () => (i.decode ? i.decode().catch(() => {}) : Promise.resolve()).then(() => r(i)); i.onerror = () => r(null); i.src = d; });
  async function picture(d, pre) {
    if (await canBitmap()) try {
      const k = d.indexOf(','), b = atob(d.slice(k + 1)), u = new Uint8Array(b.length); for (let i = 0; i < u.length; i++) u[i] = b.charCodeAt(i);
      return await createImageBitmap(new Blob([u], { type: d.slice(5, d.indexOf(';')) }), { imageOrientation: 'flipY', premultiplyAlpha: pre ? 'premultiply' : 'none', colorSpaceConversion: 'none' });
    } catch (e) { /* the ordinary way */ }
    return plain(d);
  }

  // the cloth travels packed: differences between neighbouring points, then deflate
  async function unpack(C) {
    if (C.raw) return C;
    const b = Uint8Array.from(atob(C.z), ch => ch.charCodeAt(0)), z = new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    const n = C.n, nn = n * n, N = nn * 3, keys = C.keys, out = new ArrayBuffer(N * 2 * keys + N * (C.meta.length - keys)); let i = 0;
    C.meta.forEach((m, k) => {
      const K = k < keys, a = K ? new Uint16Array(out, k * N * 2, N) : new Int8Array(out, keys * N * 2 + (k - keys) * N, N);
      for (let c = 0; c < 3; c++) for (let j = 0; j < n; j++) for (let x = 0; x < n; x++) {
        const v = K ? z[i] | z[i + N] << 8 : z[i], o = (j * n + x) * 3 + c; i++;
        a[o] = ((v >>> 1) ^ -(v & 1)) + (x ? a[o - 3] : 0) + (j ? a[o - n * 3] : 0) - (x && j ? a[o - n * 3 - 3] : 0);
      }
      if (K) i += N;
    });
    C.raw = new Uint8Array(out); return C;
  }

  function makeSheet(canvas, C) {
    const T = window.THREE; if (!T || !C) return null;
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: true, powerPreference: 'high-performance' }); if (!gl) return null;
    const R = new T.WebGLRenderer({ canvas, context: gl, antialias: true, alpha: true }); R.outputColorSpace = T.LinearSRGBColorSpace; R.setClearColor(0, 0); R.debug.checkShaderErrors = DEBUG;
    const tex = i => { const t = new T.Texture(i), b = !i.naturalWidth; t.colorSpace = T.NoColorSpace; t.generateMipmaps = false; t.minFilter = T.LinearFilter; t.flipY = !b; t.premultiplyAlpha = !b; t.needsUpdate = true; return t; };
    /* the sheet: a simulated cloth; every rendered picture is pinned to it, the cloth itself moves continuously */
    const VS = 2 * Math.atan(18 / 50 * 9 / 16) * 180 / Math.PI, sScene = new T.Scene(), sCam = new T.PerspectiveCamera(VS, 16 / 9, .1, 30), sRef = sCam.clone();
    for (const c of [sCam, sRef]) { c.up.set(0, 0, 1); c.position.set(-.25, -2.7, 1.58); c.lookAt(0, 0, 1.42); c.updateMatrixWorld(); c.updateProjectionMatrix(); }
    {
      const n = C.n, N3 = n * n * 3, u8 = C.raw, F0 = []; let o = 0;
      C.meta.forEach((m, i) => {
        const a = new Float32Array(N3);
        if (i < C.keys) { const q = new Uint16Array(u8.buffer.slice(o, o + N3 * 2)); o += N3 * 2; for (let k = 0; k < N3; k++) a[k] = m[1][k % 3] + q[k] * m[2][k % 3]; }
        else { const q = new Int8Array(u8.buffer, o, N3), A = F0[m[1]], B = F0[m[2]], u = (m[0] - m[1]) / (m[2] - m[1]); o += N3; for (let k = 0; k < N3; k++) a[k] = A[k] * (1 - u) + B[k] * u + q[k] * m[3]; }
        F0[m[0]] = a;
      });
      // twice as fine, along smooth curves
      const M = 2 * n - 1, fine = a => {
        const h = new Float32Array(n * M * 3), r = new Float32Array(M * M * 3);
        const line = (src, dst, si, ds, di, dd) => { for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const g = j => src[si + ds * clamp(j, 0, n - 1) + k]; dst[di + dd * 2 * i + k] = g(i); if (i < n - 1) dst[di + dd * (2 * i + 1) + k] = (9 * (g(i) + g(i + 1)) - g(i - 1) - g(i + 2)) / 16; } };
        for (let j = 0; j < n; j++) line(a, h, j * n * 3, 3, j * M * 3, 3);
        for (let i = 0; i < M; i++) line(h, r, i * 3, M * 3, i * 3, M * 3);
        return r;
      };
      const step = Math.min(innerWidth, innerHeight) < 600 ? 2 : 1, K = []; for (let i = 0; i < F0.length; i += step) K.push({ i, t: null, _p: null, get p() { return this._p || (this._p = fine(F0[this.i])); } });
      const g = new T.BufferGeometry(), at4 = ['p0', 'position', 'p2', 'p3'].map((nm, i) => { const b = new T.BufferAttribute(new Float32Array(K[0].p), 3); b.setUsage(T.DynamicDrawUsage); g.setAttribute(nm, b); return b; }), ix = [];
      for (let j = 0; j < M - 1; j++) for (let i = 0; i < M - 1; i++) { const a = j * M + i; ix.push(a, a + 1, a + M + 1, a, a + M + 1, a + M); } g.setIndex(ix);
      const u = { tA: { value: null }, tB: { value: null }, f: { value: 0 }, time: { value: 0 }, idle: { value: 1 }, gain: { value: .68 }, grain: { value: 1 }, pv: { value: new T.Matrix4().multiplyMatrices(sRef.projectionMatrix, sRef.matrixWorldInverse) } };
      const mesh = new T.Mesh(g, new T.ShaderMaterial({ uniforms: u, side: T.DoubleSide, transparent: true,
        vertexShader: `attribute vec3 p0,p2,p3; uniform float f,time,idle; uniform mat4 pv; varying vec3 a,b;
          void main(){ vec4 q; vec3 e=idle*(vec3(normalize(position.xy+1e-4),0.)*.010+vec3(0.,0.,.012*smoothstep(1.35,1.6,position.z))); q=pv*vec4(position+e,1.); a=q.xyw; q=pv*vec4(p2+e,1.); b=q.xyw;
            vec3 w=.5*(2.*position+(p2-p0)*f+(2.*p0-5.*position+4.*p2-p3)*f*f+(3.*position-p0-3.*p2+p3)*f*f*f);
            w+=e; float k=idle*(1.7-w.z); w.x+=k*(.007*sin(time*.9+w.z*2.)+.003*sin(time*1.7+w.x*6.)); w.y+=k*.006*sin(time*.7+w.x*3.);
            gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`,
        fragmentShader: `uniform sampler2D tA,tB; uniform float f,time,grain,gain; varying vec3 a,b; ${HASH}
          void main(){ vec4 A=texture2D(tA,a.xy/a.z*.5+.5), B=texture2D(tB,b.xy/b.z*.5+.5), c=A*(1.-f)+B*f; if(c.a<.02) discard; vec3 k=c.rgb/c.a*gain;
            gl_FragColor=vec4(k+(h2(gl_FragCoord.xy+fract(time)*517.)-.5)*.014*grain,smoothstep(.05,.95,c.a)); }` }));
      mesh.frustumCulled = false; sScene.add(mesh); let was = -1;
      let have = 0;                                                                          // how many pictures in a row are on the card
      return { K, get have() { return have; }, add(k, image) { const t = tex(image); K[k].t = t; K[k].p; R.initTexture(t); while (have < K.length && K[have].t) have++; },
        size(w, h, q) { R.setPixelRatio(q); R.setSize(w, h, false); },
        draw(x, now, box) {
          const v = Math.min(clamp(x, 0, 1) * (K.length - 1.001), have - 1.001), i = Math.floor(v);
          if (i !== was) { was = i; [i - 1, i, i + 1, i + 2].forEach((k, j) => { at4[j].array.set(K[clamp(k, 0, K.length - 1)].p); at4[j].needsUpdate = true; }); u.tA.value = K[i].t; u.tB.value = K[i + 1].t; }
          u.f.value = v - i; u.time.value = now / 1000; u.idle.value = 1 - smooth(x * 6); u.gain.value = .92 + .08 * smooth(x * 19 / 9);
          sCam.setViewOffset(box.w, box.h, -box.x, -box.y, box.vw, box.vh); sCam.updateProjectionMatrix(); R.render(sScene, sCam);
        },
        free() { K.forEach(k => k.t && k.t.dispose()); g.dispose(); R.dispose(); const x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); } };
    }
  }

  function makeFilm(canvas, D, img) {
    const T = window.THREE; if (!T || !D) return null;
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' }); if (!gl) return null;
    const R = new T.WebGLRenderer({ canvas, context: gl, antialias: true }); R.debug.checkShaderErrors = DEBUG;
    R.outputColorSpace = T.LinearSRGBColorSpace; R.setClearColor(0x000000, 1);
    const tex = (i, mip = true) => { const t = new T.Texture(i); t.colorSpace = T.NoColorSpace; t.flipY = !!i.naturalWidth; t.generateMipmaps = mip; t.minFilter = mip ? T.LinearMipmapLinearFilter : T.LinearFilter; t.anisotropy = Math.min(8, R.capabilities.getMaxAnisotropy()); t.needsUpdate = true; return t; };
    const scene = new T.Scene(), VF = 2 * Math.atan(18 / 28 * 9 / 16) * 180 / Math.PI;
    const cam = new T.PerspectiveCamera(VF, 16 / 9, .08, 80); cam.up.set(0, 0, 1);

    /* path */
    const P = D.path, at = t => { const x = clamp(t, 0, 99) * 4, i = Math.min(Math.floor(x), P.length - 2), u = x - i, a = P[Math.max(i - 1, 0)], b = P[i], c = P[i + 1], d = P[Math.min(i + 2, P.length - 1)]; return b.map((_, k) => .5 * (2 * b[k] + (c[k] - a[k]) * u + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * u * u + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * u * u * u)); };

    /* stills */
    const N = D.views.length, VW = 2 * Math.atan(18 / 24 * 9 / 16) * 180 / Math.PI, V = D.views.map((t, i) => {
      const c = new T.PerspectiveCamera(VW, 16 / 9, .08, 80), p = at(t); c.up.set(0, 0, 1); c.position.set(p[0], p[1], p[2]); c.lookAt(p[3], p[4], p[5]); c.updateMatrixWorld(); c.updateProjectionMatrix();
      const rt = new T.WebGLRenderTarget(1280, 720, { type: T.HalfFloatType, format: T.RGBAFormat, minFilter: T.NearestFilter, magFilter: T.NearestFilter });
      return { c, rt, col: tex(img['v' + i]), pv: new T.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse), pos: c.position.clone() };
    });
    const U = { cA: { value: [] }, dA: { value: [] }, pv: { value: [] }, ps: { value: [] }, wt: { value: new T.Vector4() }, lit: { value: 0 }, time: { value: 0 }, eye: { value: new T.Vector3() }, grain: { value: 1 }, day: { value: 0 } };
    const film = `
      uniform sampler2D cA[4]; uniform sampler2D dA[4]; uniform mat4 pv[4]; uniform vec3 ps[4]; uniform vec4 wt; uniform float lit,time,grain; uniform vec3 eye;
      varying vec3 vW; varying vec2 vUv; ${HASH}
      float seen(sampler2D d, vec2 u, float r){ vec2 e=vec2(.8/1280.,.8/720.); float b=.045+.012*r, s=0.;
        s+=step(r-b,texture2D(d,u+e).r); s+=step(r-b,texture2D(d,u-e).r); s+=step(r-b,texture2D(d,u+vec2(e.x,-e.y)).r); s+=step(r-b,texture2D(d,u+vec2(-e.x,e.y)).r); return s*.25; }
      #define VIEW(i,WT) { vec4 q=pv[i]*vec4(vW,1.); if(q.w>.05){ vec2 u=q.xy/q.w*.5+.5; vec2 m=min(u,1.-u); float k=smoothstep(0.,.035,min(m.x,m.y)); if(k>0.){ k*=seen(dA[i],u,distance(vW,ps[i])); float ww=k*(WT); sum+=ww; col+=texture2D(cA[i],u).rgb*ww; } } }`;
    const mat = (cloth) => new T.ShaderMaterial({ uniforms: Object.assign({ cloth: { value: cloth } }, U), side: T.DoubleSide, depthWrite: !!cloth,
      vertexShader: `uniform float time,cloth; uniform vec3 eye; varying vec3 vW; varying vec2 vUv;
        void main(){ vUv=uv; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; float k=cloth*(1.-uv.y)*(1.-uv.y);          // the cloth breathes, more so when you pass close by
          float near=exp(-dot(w.xy-eye.xy,w.xy-eye.xy)*.35); float a=(.010+.034*near)*k;
          w.x+=a*sin(time*1.1+w.y*1.7+w.x*2.3); w.y+=a*1.2*sin(time*.9+w.x*2.9); gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `uniform float cloth; ${film}
        void main(){ vec3 col=vec3(0.); float sum=0.; VIEW(0,wt.x) VIEW(1,wt.y) VIEW(2,wt.z) VIEW(3,wt.w)
          vec3 back=mix(vec3(.035,.004,.008),vec3(.16,.004,.010),cloth); col=(col+back*.0004)/(sum+.0004);
          float d=distance(vW,eye); if(cloth>.5){ vec2 p=vUv*vec2(5200.,11000.); float f=1.-smoothstep(.2,.7,max(length(dFdx(p)),length(dFdy(p)))*.5); col*=1.+sin(p.x*3.1416)*sin(p.y*3.1416)*.05*f; }
          col+=(h2(gl_FragCoord.xy+fract(time)*517.)-.5)*.016*grain; gl_FragColor=vec4(col*lit,1.); }` });
    const depthMat = new T.ShaderMaterial({ side: T.DoubleSide, uniforms: { ps0: { value: new T.Vector3() } }, vertexShader: 'varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }', fragmentShader: 'uniform vec3 ps0; varying vec3 vW; void main(){ gl_FragColor=vec4(distance(vW,ps0),0.,0.,1.); }' });

    /* curtains */
    const geo = D.meshes.map(m => {
      const b = atob(m.q), u8 = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u8[i] = b.charCodeAt(i); const q = new Uint16Array(u8.buffer), n = m.nx * m.ny, p = new Float32Array(n * 3), uv = new Float32Array(n * 2), ix = [];
      for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) p[i * 3 + k] = m.lo[k] + q[i * 3 + k] * m.sc[k]; uv[i * 2] = (i % m.nx) / (m.nx - 1); uv[i * 2 + 1] = m.v[Math.floor(i / m.nx)]; }
      for (let j = 0; j < m.ny - 1; j++) for (let i = 0; i < m.nx - 1; i++) { const a = j * m.nx + i; ix.push(a, a + 1, a + m.nx + 1, a, a + m.nx + 1, a + m.nx); }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(p, 3)); g.setAttribute('uv', new T.BufferAttribute(uv, 2)); g.setIndex(ix); g.computeBoundingSphere(); return g;
    });
    const clothMat = mat(1), solid = new T.Group(); scene.add(solid);
    for (const p of D.panels) { const o = new T.Mesh(geo[p.m], clothMat); o.position.set(p.x, p.y, 0); o.rotation.z = p.r; o.scale.set(p.sx, p.s, p.s); solid.add(o); }
    const GY = D.D * 4, fg = new T.PlaneGeometry(40, GY + .25 + 14), floor = new T.Mesh(fg, mat(0)); floor.position.set(0, (GY + .25 - 14) / 2, 0); floor.renderOrder = 1; solid.add(floor);

    /* daylight behind the last curtain */
    const PW = 36 / 28 * 11.2 * 1.8, basic = (map, frag, extra) => new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: Object.assign({ map: { value: map }, a: { value: 1 }, sway: { value: 0 } }, extra || {}, U), vertexShader: 'uniform float time,sway; varying vec2 vUv; varying vec3 vW; void main(){ vUv=uv; vec3 p=position; p.x+=sway*sin(time*.8)*uv.y*uv.y; vec4 w=modelMatrix*vec4(p,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }', fragmentShader: `uniform sampler2D map; uniform float a,lit,time,grain,day; uniform vec3 eye; varying vec2 vUv; varying vec3 vW; ${HASH} ${frag}` });
    const sky = new T.Mesh(new T.PlaneGeometry(PW, PW * 9 / 16), basic(tex(img.arches), 'void main(){ vec3 c=texture2D(map,vUv).rgb; c=mix(c*c*.6,c,day)*day; gl_FragColor=vec4(c,1.); }')); sky.material.transparent = false; sky.material.depthWrite = true;
    sky.position.set(D.xs[4], GY + .7 + 11.2, 1.55); sky.rotation.x = Math.PI / 2; scene.add(sky);
    // light spilling in on the floor and in the air
    const glow = new T.Mesh(new T.PlaneGeometry(3.4, 5.2), basic(null, 'void main(){ vec2 p=vUv-vec2(.5,1.); float g=exp(-p.x*p.x*9.)*smoothstep(0.,1.,vUv.y); gl_FragColor=vec4(vec3(.80,.86,.78)*g*day*.42*lit*a,1.); }')); glow.material.blending = T.AdditiveBlending; glow.position.set(D.xs[4], GY - 2.45, .004); glow.renderOrder = 2; scene.add(glow);

    /* figures, with their reflection and shadow */
    const F = ['g1', 'g3', 'g2', 'g4'].map((k, i) => {                       // by herline, Aiuta, ExtaEasy, path
      const t = tex(img[k]), h = D.hs[k[1] - 1] * 1.03, w = h * (img[k].naturalWidth || img[k].width) / (img[k].naturalHeight || img[k].height), g = new T.Group(), pg = new T.PlaneGeometry(w, h, 1, 24); pg.translate(0, h / 2 - h * .029, 0);
      const WEAVE = 'vec2 p=vUv*vec2(520.,1050.); float f=1.-smoothstep(.5,1.5,max(length(dFdx(p)),length(dFdy(p)))); float n=(sin(p.x*6.283)*sin(p.y*6.283))*.018*f+(h2(floor(p*.5))-.5)*.035*f;';
      const body = new T.Mesh(pg, basic(t, `void main(){ vec4 c=texture2D(map,vUv); ${WEAVE} vec3 r=c.rgb*mix(vec3(.86,.79,.78),vec3(1.0,.965,.95),smoothstep(0.,.75,vUv.y)); r*=1.+n; float rim=smoothstep(.1,.95,texture2D(map,vUv+vec2(.05,0.),5.).a*.6+texture2D(map,vUv+vec2(.03,0.),4.).a*.4); r=mix(r*vec3(1.05,.72,.72),r,.55+.45*rim); r+=(h2(gl_FragCoord.xy+fract(time)*517.)-.5)*.016*grain; gl_FragColor=vec4(r*lit,c.a*a); }`)); body.rotation.x = Math.PI / 2; body.material.uniforms.sway.value = .016; body.renderOrder = 4;
      const refl = new T.Mesh(pg, basic(t, 'void main(){ vec4 c=vec4(0.); for(int i=-3;i<=3;i++) c+=texture2D(map,vUv+vec2(float(i)*.006,abs(float(i))*.004),2.5); c/=7.; gl_FragColor=vec4(c.rgb*.8*lit,c.a*a*.20*(1.-smoothstep(0.,.55,vUv.y))); }')); refl.rotation.x = -Math.PI / 2; refl.renderOrder = 2;
      const sh = new T.Mesh(new T.PlaneGeometry(w * 1.5, .9), basic(null, 'void main(){ vec2 p=(vUv-.5)*2.; gl_FragColor=vec4(0.,0.,0.,a*.62*smoothstep(1.,0.,length(p))); }')); sh.position.z = .003; sh.renderOrder = 3;
      g.add(body, refl, sh); scene.add(g); return { g, w, h, mats: [body.material, refl.material, sh.material] };
    });

    /* dust in the light */
    const n = 320, dp = new Float32Array(n * 3), ds = new Float32Array(n); for (let i = 0; i < n; i++) { dp[i * 3] = (Math.random() - .5) * 5; dp[i * 3 + 1] = Math.random() * (GY + 6) - 6; dp[i * 3 + 2] = Math.random() * 3.6; ds[i] = Math.random(); }
    const dg = new T.BufferGeometry(); dg.setAttribute('position', new T.BufferAttribute(dp, 3)); dg.setAttribute('s', new T.BufferAttribute(ds, 1));
    const pr = { value: 1 }; const dust = new T.Points(dg, new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: Object.assign({ px: pr }, U), vertexShader: 'attribute float s; uniform float time,px; varying float v; void main(){ vec3 p=position; p.x+=.25*sin(time*.13+s*40.); p.z=mod(p.z+time*.02*(s-.4),3.6); p.y+=.2*sin(time*.1+s*70.); vec4 q=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*q; gl_PointSize=min(px*(.5+s)*.011/-q.z,px*.006); v=(.25+.75*s)*smoothstep(.3,1.2,-q.z)*(.6+.4*sin(time*.7+s*90.)); }', fragmentShader: 'uniform float lit,grain; varying float v; void main(){ float d=length(gl_PointCoord-.5); gl_FragColor=vec4(vec3(1.,.72,.62)*smoothstep(.5,.0,d)*v*.30*lit*grain,1.); }' })); dust.frustumCulled = false; dust.renderOrder = 5; scene.add(dust);

    let view = { x: 0, y: 0, w: 1, h: 1, vw: 1, vh: 1 }; const v3 = new T.Vector3(), tgt = new T.Vector3();
    const project = (x, y, z) => { v3.set(x, y, z).applyMatrix4(cam.matrixWorldInverse).applyMatrix4(cam.projectionMatrix); return [(v3.x + 1) / 2 * view.vw, (1 - v3.y) / 2 * view.vh]; };
    R.autoClear = false;
    const api = {
      rush: null, hover: -1, lift: [0, 0, 0, 0],
      size(w, h, q) { R.setPixelRatio(q); R.setSize(w, h, false); pr.value = h * q; },
      async warm(alive) {
        const rest = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });      // let the page breathe between the pieces
        // the shaders are built by the driver in the background, meanwhile the pictures go to the card one by one
        R.compile(scene, cam); scene.overrideMaterial = depthMat; R.compile(scene, cam); scene.overrideMaterial = null;
        for (const t of [...V.map(v => v.col), ...F.map(f => f.mats[0].uniforms.map.value), sky.material.uniforms.map.value]) { if (!alive()) return; R.initTexture(t); if (t.image.close) t.image.close(); await rest(); }
        const ext = gl.getExtension('KHR_parallel_shader_compile');
        if (ext) for (let k = 0; k < 400 && R.info.programs.some(p => !gl.getProgramParameter(p.program, ext.COMPLETION_STATUS_KHR)); k++) { if (!alive()) return; await new Promise(r => setTimeout(r, 16)); }
        // what each still can see: a depth map from its own camera
        scene.children.forEach(o => { o.userData.on = o.visible; });
        for (const v of V) {
          if (!alive()) return;
          scene.children.forEach(o => { o.visible = o === solid; }); scene.overrideMaterial = depthMat; R.setClearColor(0xffffff, 1);
          depthMat.uniforms.ps0.value.copy(v.pos); R.setRenderTarget(v.rt); R.clear(); R.render(scene, v.c);
          R.setRenderTarget(null); R.setClearColor(0x000000, 1); scene.overrideMaterial = null; scene.children.forEach(o => { o.visible = o.userData.on; }); await rest();
        }
        for (const t of [0, 16, 90]) { if (!alive()) return; api.draw(t, 1, 1, 0, { x: 0, y: 0 }, view); await rest(); }
      },
      draw(t, lit, life, now, m, box) {
        view = box; R.clear(); const p = at(t), s = now / 1000;
        // a camera on a shoulder: slow drift, and a little parallax from the pointer
        const j = life * .9; cam.position.set(p[0] + j * (.010 * Math.sin(s * .53) + .006 * Math.sin(s * 1.31 + 2)) + m.x * .10 * life, p[1], p[2] + j * (.008 * Math.sin(s * .71 + 1) + .004 * Math.sin(s * 1.7)) - m.y * .045 * life);
        tgt.set(p[3] + j * .012 * Math.sin(s * .47 + 3), p[4], p[5] + j * .010 * Math.sin(s * .61)); cam.lookAt(tgt);
        cam.setViewOffset(box.w, box.h, -box.x, -box.y, box.vw, box.vh); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
        let i = 0; while (i < N - 2 && t > D.views[i + 1]) i++;
        const u = smooth((t - D.views[i]) / (D.views[i + 1] - D.views[i])), id = [i, i + 1, Math.max(i - 1, 0), Math.min(i + 2, N - 1)];
        U.cA.value = id.map(k => V[k].col); U.dA.value = id.map(k => V[k].rt.texture); U.pv.value = id.map(k => V[k].pv); U.ps.value = id.map(k => V[k].pos);
        U.wt.value.set(1 - u + .0001, u + .0001, .012 * (1 - u), .012 * u); U.lit.value = lit; U.time.value = s; U.grain.value = life; U.eye.value.copy(cam.position); U.day.value = smooth((t - 77) / 11);
        glow.material.uniforms.a.value = smooth((96 - t) / 5);
        F.forEach((f, k) => {
          const st = 16 + 20 * k, e = smooth((t - (st - 11)) / 10.5); f.g.visible = t > st - 11 && t < st + 20;
          f.g.position.set(D.xs[k] * (3.7 - 2.7 * e), D.D * k + 2.75, 0);
          // a figure under the pointer rises a little, as in the arches; on a click it rushes at you
          const l = api.lift[k] += ((api.hover === k ? 1 : 0) - api.lift[k]) * .07; f.mats[0].uniforms.sway.value = .016 + .02 * l; f.g.children[0].position.z = l * (.045 + .012 * Math.sin(s * 1.6));
          const r = api.rush && api.rush.i === k ? api.rush : null, z = r ? 1 - 1 / r.s : 0; f.mats[0].uniforms.a.value = r ? r.a : 1; f.mats[1].uniforms.a.value = f.mats[2].uniforms.a.value = r ? clamp(1 - z * 3, 0, 1) : 1;
          if (r) { f.g.position.x += (cam.position.x - f.g.position.x) * z; f.g.position.y += (cam.position.y - f.g.position.y) * z; f.g.position.z += (cam.position.z - .68 * f.h) * z; }
          f.g.rotation.z = Math.atan2(cam.position.x - f.g.position.x, -(cam.position.y - f.g.position.y)) * .8;
        });
        if (lit > 0) R.render(scene, cam);
      },
      figure(k) { const f = F[k], g = f.g.position, a = project(g.x, g.y, f.h), b = project(g.x, g.y, 0), c = project(g.x + f.w / 2, g.y, f.h / 2); return { x: a[0], top: a[1], h: b[1] - a[1], w: (c[0] - a[0]) * 2 }; },
      free() { V.forEach(v => { v.rt.dispose(); v.col.dispose(); }); geo.forEach(g => g.dispose()); R.dispose(); const x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); },
    };
    return api;
  }

  let last = null;
  function mount(root, opts) {
    opts = opts || {}; last = { root, opts };
    const gsap = window.gsap, base = (opts.base || 'img/') + 'walk/';
    const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
    root.innerHTML = `<div class="pi" tabindex="0" aria-label="Entrance">
      <canvas class="pi-gl"></canvas><canvas class="pi-sh"></canvas><canvas class="pi-cl"></canvas><div class="pi-vig"></div><div class="pi-hit"></div>
      <h1 class="pi-sr">Welcome to my Mind</h1><div class="pi-hello" aria-hidden="true"><span>Welcome</span><span>to my Mind</span></div>
      ${FIG.map((f, i) => `<div class="pi-name" data-i="${i}"><button type="button" aria-label="Open ${f.name}">${LABELS ? `<img alt="${f.name}" src="${f.logo()}" style="width:${f.w}">` : ''}</button></div>`).join('')}
      <div class="pi-count">${['I', 'II', 'III', 'IV'].map((n, i) => `<button type="button" aria-label="Go to ${FIG[i].name}">${n}</button>`).join('')}</div>
      <button class="pi-again" type="button" aria-label="Start again">${AGAIN}</button></div>`;
    const el = root.firstElementChild, glc = el.querySelector('.pi-gl'), cv = el.querySelector('.pi-sh'), clc = el.querySelector('.pi-cl'), cx = cv.getContext('2d'), vig = el.querySelector('.pi-vig');
    const hello = el.querySelector('.pi-hello'), again = el.querySelector('.pi-again');
    const names = [...el.querySelectorAll('.pi-name')], count = [...el.querySelectorAll('.pi-count button')];

    let alive = true; glc.style.opacity = 0;                             // shown once everything is on the graphics card
    /* ---------- loading: everything sits in small scripts, so it also opens from a folder ---------- */
    // `ready`: the sheet can be pulled. `lab`: the labyrinth behind it is there too. The first takes a moment, the second goes on in the background.
    let ready = false, lab = false, dawn = 0, first = null, film = null, sheet = null;
    const script = n => new Promise(r => { if (window['LAB_' + n]) return r(window['LAB_' + n]); const t = document.createElement('script'); t.src = base + n + '.js'; t.onload = () => r(window['LAB_' + n]); t.onerror = () => r(null); document.head.appendChild(t); });
    if (!opts.start) { const i = new Image(); i.onload = () => { first = i; }; i.src = base + 'sheet0.webp'; }
    (async () => {
      const files = Promise.all(['scene', 'film0', 'film1', 'film2', 'film3', 'arches'].map(script));
      const curtain = (async () => {                                     // 1. the sheet
        const [pics, C] = await Promise.all([script('sheet'), script('cloth')]); if (!alive || !pics || !C) return;
        try { sheet = makeSheet(clc, await unpack(C)); } catch (e) { console.warn(e); } if (!sheet) return;
        size(); let next = 0;
        const worker = async () => { while (alive && next < sheet.K.length) { const k = next++, im = await picture(pics[sheet.K[k].i], true); if (!alive) return; if (im) sheet.add(k, im); if (im && im.close) im.close(); if (sheet.have >= 6 && !opts.start) ready = true; } };
        await Promise.all([worker(), worker(), worker(), worker()]);
      })();
      if (opts.start) curtain.catch(() => {}); else await curtain;
      const parts = await files; if (!alive) return;                     // 2. the labyrinth
      const sc = parts[0], pics = Object.assign({}, ...parts.slice(1)), got = {}, keys = Object.keys(pics);
      const worker = async () => { while (alive && keys.length) { const k = keys.shift(); got[k] = await picture(pics[k]); } };
      await Promise.all([worker(), worker(), worker(), worker()]); if (!alive) return;
      try { film = makeFilm(glc, sc, got); } catch (e) { console.warn('3D is not available', e); }
      if (!film) { ready = true; skip(); return; }
      size(); await film.warm(() => alive); if (!alive) return;
      ready = lab = true; glc.style.opacity = 1;
    })();

    /* ---------- drawing ---------- */
    const m = { x: 0, y: 0, tx: 0, ty: 0 };
    let lean = 0, painted = false, vw = 0, vh = 0, q = Math.min(devicePixelRatio || 1, 2);
    function size() {
      vw = innerWidth; vh = innerHeight; const d = Math.min(devicePixelRatio || 1, 2);
      cv.width = Math.round(vw * d); cv.height = Math.round(vh * d); cx.setTransform(d, 0, 0, d, 0, 0); painted = false;
      if (film) film.size(vw, vh, q); if (sheet) sheet.size(vw, vh, d);
    }
    // on narrow screens the crop follows the figure
    function focus(p) {
      if (vw / vh > 1.6) return .5;
      const K = [[0, .462], [SHEET, .5], ...FIG.map((f, i) => [STOPS[i + 1], f.x]), [END - 8, .5], [END, .5]];
      for (let i = 0; i < K.length - 1; i++) if (p <= K[i + 1][0]) return K[i][1] + (K[i + 1][1] - K[i][1]) * smooth((p - K[i][0]) / (K[i + 1][0] - K[i][0]));
      return .5;
    }
    function draw(p, now) {
      const life = smooth((END - 5 - p) / 12), w = Math.max(vw, vh * 16 / 9), h = w * 9 / 16;
      const x = clamp(vw / 2 - focus(p) * w, vw - w, 0), y = (vh - h) / 2;
      vig.style.opacity = life;
      // the camera picks up speed while the sheet is still leaving: one movement, no seam
      const e = p - SHEET, t = e < -11 ? 0 : e < 11 ? (e + 11) * (e + 11) / 44 : Math.min(e, WALK), z = 1 + .22 * lean;
      const box = { x: x * z + (vw / 2 - vw / 2 * z), y: y * z + (vh * .52 - vh * .52 * z), w: w * z, h: h * z, vw, vh };
      const low = vh * .23 * clamp((1.42 - vw / vh) / .07, 0, 1) * (1 - smooth(p / 2.4)), sb = { ...box, y: box.y + low };
      const cloth = sheet && sheet.have >= 6 && p < 19;
      if (lab) film.draw(t, smooth((p - 2) / 13) * dawn, life, now, m, box);
      clc.style.visibility = cloth ? 'visible' : 'hidden'; if (cloth) sheet.draw(p / 19, now, sb);
      cv.style.visibility = cloth || p > .5 ? 'hidden' : 'visible';
      if (!painted && first) { painted = true; cx.clearRect(0, 0, vw, vh); cx.imageSmoothingQuality = 'high'; cx.drawImage(first, x, y + low, w, h); }
    }

    /* ---------- walking ---------- */
    let cur = opts.start || 0, to = cur, vel = 0, tween = null, lastIn = 0, over = false, open = null, raf = 0;
    const stopAhead = v => STOPS.find(s => s > v + .01), stopBehind = v => [...STOPS].reverse().find(s => s < v - .01);
    let late = 0, goal = 0, tearing = false;                       // a walk that waits for the labyrinth
    let mid = cur, gate = 0, held = 0, lastAt = 0, wasDrag = false;
    const kill = () => { if (tween) { tween.kill(); tween = null; } mid = cur; };
    // The camera is in your hand: it goes where you pull it, as far as you pull it, and it has weight.
    function pull(d, fresh, at, swipe) {
      if (over || open || tearing || !d) return;
      const now = performance.now(), hand = fresh; at = at || now; fresh = fresh || swipe || at - lastAt > 220; lastAt = at; lastIn = now;
      if (!ready) { to = clamp(to + d, 0, .6); return; }
      if (tween) { kill(); to = cur + vel * .4; fresh = true; }
      if (fresh && !hand && STOPS.some(v => v && Math.abs(v - to) < .06) && !(held && now - held > (swipe ? 50 : 180))) return;                                            // you have just arrived: the figure keeps you for a moment
      if (fresh) gate = to;
      if (STOPS.some(s => s && Math.abs(s - cur) < 2)) d *= .9;                                // beside a figure you slow down
      const lim = d > 0 ? STOPS.find(s => s > gate + .06) : [...STOPS].reverse().find(s => s < gate - .06);   // one movement never carries you past the next figure
      to = clamp(to + d, cur - 11, cur + 11); if (lim !== undefined) to = d > 0 ? Math.min(to, Math.max(lim, gate)) : Math.max(to, Math.min(lim, gate)); to = clamp(to, 0, lab ? END : HOLD);
    }
    const HOLD = 13;                                                      // the sheet is off, the curtains are still dark: wait here if need be
    function settle(dt, now) {
      if (drag || now - lastIn < 240) return;
      if (to > 0 && to < SHEET + 2) { const g = to < 5 ? 0 : lab ? SHEET + 2 : HOLD; to += clamp(g - to, -dt * 4.5, dt * 5); }   // let go early and the sheet falls back, late and it slips off
      else if (to > END - 9) to = Math.min(END, to + dt * 4);                                                   // the light takes you
      else { const s = STOPS.find(v => v && Math.abs(v - to) < 2.6); if (s) to += (s - to) * (1 - Math.exp(-dt * 1.5)); }
    }
    function glide(dir) {
      if (over || open || tearing || (tween && Math.abs(goal - cur) > 1.2)) return;
      walkTo(dir > 0 ? stopAhead(tween ? goal : cur) : stopBehind(tween ? goal : cur));
    }
    function walkTo(s, T) {
      if (s === undefined || over || open || tearing || Math.abs(s - cur) < .01) return;
      late = lab ? 0 : s; if (!ready) return; if (!lab) { s = Math.min(s, HOLD); if (Math.abs(s - cur) < .01) return; }
      kill(); goal = s; if (calm) { to = cur = s; vel = 0; return; }
      const a = cur, d = s - a, len = Math.abs(d); T = T || (Math.min(s, cur) < 1 ? clamp(len * .29, 1.4, 9) : clamp(len * .26, 1.4, 7));
      const v = vel * T, c3 = 10 * d - 6 * v, c4 = 8 * v - 15 * d, c5 = 6 * d - 3 * v; let t = 0;
      tween = { left: T, kill() {}, step(dt) {
        t += dt; this.left = T - t; const u = Math.min(1, t / T);
        cur = to = clamp(a + u * (v + u * u * (c3 + u * (c4 + u * c5))), 0, END); vel = (v + u * u * (3 * c3 + u * (4 * c4 + u * 5 * c5))) / T;
        if (u >= 1) { tween = null; vel = 0; cur = to = s; }
      } };
    }
    function skip() { if (over) return; kill(); over = true; finish(); }

    function hud(p) {
      const k = 1 - smooth(p / (vw / vh < 1.42 ? 1.7 : 6));
      hello.style.opacity = k; hello.style.transform = `translateY(${(1 - k) * -2.5}vh)`; hello.style.visibility = k ? 'visible' : 'hidden';
      const near0 = p < 1; again.classList.toggle('off', near0);
      film && (film.hover = hov);
      FIG.forEach((f, i) => {
        const n = names[i], on = Math.abs(p - STOPS[i + 1]) < 1.7, b = n.firstElementChild;
        n.classList.toggle('on', on && !over && !tearing && !!film); count[i].classList.toggle('on', p > STOPS[i + 1] - 3);
        if (on && film) { const r = film.figure(i); b.style.left = r.x + 'px'; b.style.top = r.top + 'px'; b.style.width = r.w + 'px'; b.style.height = Math.min(r.h, vh - r.top - 64) + 'px'; }
      });
    }
    let last2 = performance.now(), slow = 0, seen = 0;
    function loop(now) {
      if (!alive) return; raf = requestAnimationFrame(loop);
      const dt = Math.min(.05, (now - last2) / 1000); seen += 1; if (seen > 40 && lab && cur > SHEET) slow = slow * .96 + (now - last2) * .04; last2 = now;
      if (slow > 26 && q > 1 && lab) { q = Math.max(1, q - .35); slow = 12; film.size(vw, vh, q); }          // keep it fluid on weaker machines
      if (lab) dawn = Math.min(1, dawn + dt / 1.1);
      if (late && (lab || (ready && !tween && cur < 1))) { const d = late; late = 0; walkTo(d); if (tween) tween.go = true; }
      if (!STOPS.some(v => v && Math.abs(v - cur) < .5)) held = 0; else if (!held) held = now;   // when you reached the figure
      if (tween) { tween.step(dt); mid = cur; }
      else if (!open && !tearing) {
        settle(dt, now); if (Math.abs(mid - cur) > 14) mid = cur;
        const W0 = drag ? 8 : 5.2, n = 4, h = dt / n;                                        // closer to the hand while you hold it, softer after
        for (let i = 0; i < n; i++) { mid += (to - mid) * (1 - Math.exp(-h * 16)); vel += (W0 * W0 * (mid - cur) - 2 * W0 * vel) * h; cur += vel * h; }
        cur = clamp(cur, 0, END); if (Math.abs(to - cur) < .003 && Math.abs(vel) < .006) { cur = mid = to; vel = 0; }
      }
      m.x += (m.tx - m.x) * (1 - Math.exp(-dt * 4)); m.y += (m.ty - m.y) * (1 - Math.exp(-dt * 4));
      if (!open) { draw(cur, now); hud(cur); }
      if (cur >= END - .12 && !over) { over = true; finish(); }
    }

    /* ---------- the end: the picture melts into the live arches, the figures appear ---------- */
    function finish() {
      el.style.pointerEvents = 'none'; names.forEach(n => n.classList.remove('on'));
      gsap.to(el.querySelectorAll('.pi-count,.pi-again'), { opacity: 0, duration: .4 });
      opts.onIntroClearing && opts.onIntroClearing();
      gsap.to(el, { opacity: 0, duration: cur > END - 1 ? 2.8 : 1.1, ease: 'sine.inOut', onComplete() { opts.onIntroComplete && opts.onIntroComplete(); api.destroy(); finale(); } });
    }

    /* ---------- project pages opened from the labyrinth ---------- */
    const LOGO = [undefined, 'ai', 'ex', 'pt'], INK = ['BH_LOGO', 'AI_LOGO', 'EX_LOGO', 'PT_LOGO'], PAPER = ['#000', '#F3F1EC', '#F3F1EC', '#F3F2EE'];
    let hov = -1;
    const arches = () => (window.HERLINE_CLOTH || {}).gl;            // the cloth of the arches lives in script.js
    function opened(i) {
      const f = FIG[i], s = document.getElementById(f.id), bk = document.getElementById(f.back);
      open = f; hov = -1; s.classList.add('in-walk'); bk.dataset.t = bk.textContent; bk.textContent = 'back to labyrinth';
    }
    function enter(i) {
      if (open || over || tearing || !film) return; kill(); to = cur; vel = 0;
      const f = FIG[i], s = document.getElementById(f.id), G = arches(), gc = document.getElementById('gl'); if (!s) return;
      const H = window.HERLINE_CLOTH || {}, pages = H.PAGES, away = () => H.openPage(i, '#labyrinth-' + (i + 1));      // every figure has a page of its own
      if (!G || !window[INK[i]] || calm) {
        if (pages) { tearing = true; away(); return; }
        s.hidden = false; s.scrollTop = 0; s.style.overflowY = 'auto'; opened(i); document.getElementById(f.back).style.opacity = 1;
        if (i === 0) document.getElementById('orderBot').classList.add('show');
        gsap.fromTo(s, { opacity: 0 }, { opacity: 1, duration: .8, ease: 'power1.out', clearProps: 'opacity' }); return;
      }
      // same choreography and same cloth as enter() in script.js
      tearing = true; el.classList.add('tear');
      const r = film.figure(i), rush = film.rush = { i, s: 1, a: 1 }, o = { lean: 0 }, u = { p: 0, flat: 0, logoA: 0, inv: 0 }, t0 = performance.now();
      G.setOrigin(r.x, r.top + r.h * .2, r.h * .55, r.h * .9); G.setLogo(LOGO[i]);
      Object.assign(G.fx, { white: i ? 0 : 1, inv: 0, logoA: 0, logo: !i || !pages });
      gc.style.zIndex = 21; gc.style.display = 'block'; gc.style.opacity = 1; s.style.overflow = 'hidden';
      const paint = () => { G.fx.logoA = u.logoA; G.fx.inv = u.inv; G.render(u.p, u.flat, (performance.now() - t0) / 1000); }; paint();
      const tl = gsap.timeline({ onUpdate: paint, onComplete() {
        if (pages) { document.getElementById('veil').style.zIndex = 22; away(); return; }
        const hero = document.getElementById('hero'), x = document.createElement('i'), y = document.createElement('i');
        H.show[i](x, y); hero.style.visibility = ''; H.state.paused = false; H.state.busy = true;
        opened(i); tearing = false; film.rush = null; lean = 0; gsap.delayedCall(.4, () => { gc.style.zIndex = ''; });
      } });
      tl.to(o, { lean: 1, duration: 1.2, ease: 'power2.in', onUpdate() { lean = o.lean; } }, 0)
        .to(rush, { s: 3.2, duration: .8, ease: 'power3.in' }, 0).to(rush, { a: 0, duration: .25, ease: 'none' }, .6)
        .to(u, { p: 1, duration: .75, ease: 'power1.in' }, 0).to(u, { logoA: 1, duration: .45, ease: 'power1.inOut' }, .25).to(u, { flat: 1, duration: .45, ease: 'sine.inOut' }, .5);
      if (i === 0 && !pages) tl.to(u, { inv: 1, duration: .25, ease: 'sine.inOut' }, 1.15);
      tl.to({}, { duration: .05 }, 1.4).timeScale(.72);
    }
    let leaving = false;
    function leave() {
      if (leaving) return; leaving = true;
      const f = open, s = document.getElementById(f.id), bk = document.getElementById(f.back), vl = document.getElementById('veil');
      s.style.overflow = 'hidden'; gsap.set(vl, { clipPath: 'none', background: PAPER[FIG.indexOf(f)], zIndex: 22 });
      gsap.timeline().to(vl, { opacity: 1, duration: .85, ease: 'sine.inOut' })
        .add(() => { gsap.killTweensOf(bk); s.hidden = true; s.style.overflow = ''; s.classList.remove('in-walk'); document.getElementById('orderBot').classList.remove('show', 'dark'); bk.style.opacity = 0; bk.textContent = bk.dataset.t; open = null; el.classList.remove('tear'); el.focus({ preventScroll: true }); })
        .to(vl, { opacity: 0, duration: 1.6, ease: 'sine.inOut', onComplete() { gsap.set(vl, { background: '', zIndex: '' }); leaving = false; } });
    }
    const backClick = e => { if (!open || !e.target.closest) return; if (e.target.closest('#' + open.back)) { e.stopImmediatePropagation(); e.preventDefault(); leave(); } };

    /* ---------- input ---------- */
    // The whole window listens, not the picture: Safari does not always deliver the wheel over a 3D canvas.
    let tail = 0, tailAt = 0;
    // Back from a tab by a trackpad swipe: the swipe is still coasting and would walk on, past the last figure into the arches.
    // Until the trackpad has been still for a moment, the wheel is not listened to.
    let coasting = !!opts.start, coastAt = performance.now(); const born = coastAt;
    const wheel = e => {
      if (open || over || e.ctrlKey || !el.isConnected) return;
      e.preventDefault(); e.stopPropagation();
      if (coasting) { const t = performance.now(), still = t - coastAt > 400 && t - born > 1200; coastAt = t; if (!still) return; coasting = false; }
      const u = e.deltaMode === 1 ? 32 : 1, d = clamp((Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX) * u, -160, 160), a = Math.abs(d), now = performance.now();
      if (now - tailAt > 220) tail = 0; tailAt = now;
      const swipe = a > tail * 1.5 + 5 || (held && now - held > 420 && a > 12);              // a new swipe while the trackpad is still coasting from the last one
      tail = a > tail ? a : tail * .9 + a * .1;
      pull(d * .036, false, e.timeStamp, swipe);
    };
    let drag = null;
    const down = e => { wasDrag = false; if (e.button || e.target.closest('.pi-count,.pi-again')) return; drag = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, d: 0, r: 0, first: true }; el.classList.add('held'); };
    const move = e => {
      m.tx = (e.clientX / vw - .5) * 2; m.ty = (e.clientY / vh - .5) * 2;
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y, k = (e.pointerType === 'mouse' ? 46 : 54) / vh; drag.x = e.clientX; drag.y = e.clientY; drag.d += Math.hypot(dx, dy);
      const r = Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0), away = r - drag.r; drag.r = r;
      if (drag.d < 3) return; wasDrag = true;
      pull((cur < SHEET && to < SHEET ? away : -dy) * k, drag.first); drag.first = false;         // the sheet comes off in any direction, the labyrinth is pulled towards you
    };
    const upp = e => {
      if (!drag) return; el.classList.remove('held');
      if (!wasDrag && !e.target.closest('.pi-name')) glide(cur > 1 && e.clientX < vw * .25 ? -1 : 1);
      else if (wasDrag) pull(clamp(vel * .5, -6, 6), false, performance.now());
      drag = null;
    };
    const cancel = () => { drag = null; el.classList.remove('held'); };
    const key = e => {
      if (open) { if (e.key === 'Escape') leave(); return; } if (over || !el.isConnected) return;
      if (e.target.closest && e.target.closest('button') && (e.key === 'Enter' || e.key === ' ')) return;
      if (['ArrowDown', 'ArrowRight', 'PageDown', ' ', 'Enter'].includes(e.key)) { e.preventDefault(); glide(1); }
      if (['ArrowUp', 'ArrowLeft', 'PageUp'].includes(e.key)) { e.preventDefault(); glide(-1); }
    };
    addEventListener('wheel', wheel, { passive: false, capture: true });
    el.addEventListener('pointerdown', down); addEventListener('pointermove', move); addEventListener('pointerup', upp); addEventListener('pointercancel', cancel);
    addEventListener('keydown', key); addEventListener('resize', size); document.addEventListener('click', backClick, true);
    names.forEach((n, i) => { const b = n.firstElementChild; b.addEventListener('click', () => { if (!wasDrag) enter(i); }); b.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') hov = i; }); b.addEventListener('pointerleave', () => { hov = -1; }); });
    count.forEach((b, i) => b.addEventListener('click', () => walkTo(STOPS[i + 1])));
    el.querySelector('.pi-again').addEventListener('click', () => { if (tearing || open || over) return; kill(); gsap.to([glc, clc], { opacity: 0, duration: .6, ease: 'sine.inOut', onComplete() { kill(); to = cur = vel = 0; gsap.to([glc, clc], { opacity: 1, duration: 1.2, ease: 'sine.inOut' }); } }); });
    window.__lab = { get ready() { return lab; }, get sheet() { return ready; }, get cur() { return cur; }, get film() { return film; }, go(p) { kill(); to = cur = mid = p; vel = 0; lastIn = performance.now() + 60000; }, get to() { return to; }, get vel() { return vel; } };
    size(); hud(cur); if (cur) gsap.fromTo(el, { opacity: 0 }, { opacity: 1, duration: 1.2 }); raf = requestAnimationFrame(loop);
    if (!cur) gsap.fromTo(hello.children, { opacity: 0 }, { opacity: 1, duration: 1.1, stagger: .25, ease: 'sine.out' });

    const api = {
      replay() {}, get progress() { return cur; }, glide,
      destroy() {
        alive = false; cancelAnimationFrame(raf); kill(); if (film) film.free(); if (sheet) sheet.free(); removeEventListener('pointermove', move); removeEventListener('pointerup', upp); removeEventListener('pointercancel', cancel);
        removeEventListener('wheel', wheel, { capture: true }); removeEventListener('keydown', key); removeEventListener('resize', size); document.removeEventListener('click', backClick, true); if (el.isConnected) el.remove();
      },
    };
    return api;
  }

  /* ---------- after the labyrinth: "Go into your Mind" and the questions, over the live arches ---------- */
  function restart(start) {
    const w = document.querySelector('.we'); if (w) w.remove();
    mount(last.root, Object.assign({}, last.opts, { start: start || 0 }));
  }
  function againInArches() {                         // stays on the arches screen for good
    const hero = document.getElementById('hero'); if (!hero || hero.querySelector('.pi-again')) return;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'pi-again'; b.innerHTML = AGAIN; b.setAttribute('aria-label', 'Start again'); b.onclick = () => restart(0); hero.appendChild(b);
  }
  function finale() {
    againInArches();
    if (document.querySelector('.we')) return;
    const gsap = window.gsap, Q = (window.QUESTIONS && window.QUESTIONS.length) ? window.QUESTIONS : ['Who are you?'];
    const KEY = 'path.whoami.v1'; let store = {}; try { store = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) {}
    const ans = store.a || {}; let k = 0;
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ k: 0, a: ans })); } catch (e) {} };
    const w = document.createElement('section'); w.className = 'we'; w.setAttribute('aria-label', 'Questions');
    w.innerHTML = '<div class="we-fog"></div><div class="we-in"></div>'; document.body.appendChild(w);
    const fog = w.firstElementChild, box = w.lastElementChild;
    const swap = fn => gsap.to(box, { opacity: 0, duration: .6, ease: 'sine.inOut', onComplete() { fn(); w.scrollTop = 0; gsap.to(box, { opacity: 1, duration: 1.2, ease: 'sine.inOut' }); } });
    const close = () => { gsap.to(w, { opacity: 0, duration: .8, onComplete() { w.remove(); } }); w.classList.remove('ask'); };
    const start = () => { box.innerHTML = '<h2>Go into your Mind</h2><button class="we-go" type="button"><span>answer to yourself</span></button><button class="we-go we-back" type="button"><span>← back to labyrinth</span></button>'; box.querySelector('.we-back').onclick = () => { restart(STOPS[4]); }; box.querySelector('.we-go').onclick = () => { w.classList.add('ask'); gsap.to(fog, { opacity: 1, duration: 1.6 }); swap(ask); }; };
    const ask = () => {
      box.innerHTML = '<div class="we-q"><h3></h3><textarea rows="1" placeholder="write here…" aria-label="Your answer"></textarea><div class="we-nav"><button type="button">← Back</button><button type="button">Next →</button></div></div>';
      const h = box.querySelector('h3'), a = box.querySelector('textarea'), [b, n] = box.querySelectorAll('.we-nav button');
      h.textContent = Q[k]; a.value = ans[k] || '';
      const grow = () => { a.style.height = 'auto'; a.style.height = a.scrollHeight + 'px'; }; grow();
      const go = d => { ans[k] = a.value; save(); if (k + d >= Q.length) return swap(done); if (k + d < 0) { k = 0; w.classList.remove('ask'); gsap.to(fog, { opacity: 0, duration: .8 }); return swap(start); } k += d; swap(ask); };
      if (k === Q.length - 1) n.textContent = 'Finish';
      a.oninput = () => { ans[k] = a.value; save(); grow(); }; b.onclick = () => go(-1); n.onclick = () => go(1);
      a.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); go(1); } };
      setTimeout(() => a.focus({ preventScroll: true }), 400);
    };
    const done = () => {
      w.classList.add('end'); box.innerHTML = '<h2>Go deeper</h2><p style="font-size:20px;letter-spacing:.16em">INSIDE YOUR MIND</p><dl class="we-a"></dl><button class="we-go" type="button"><span>come back to my mind</span></button>';
      const dl = box.querySelector('dl');
      Q.forEach((q, i) => { if (!(ans[i] || '').trim()) return; const t = document.createElement('dt'), d = document.createElement('dd'); t.textContent = q; d.textContent = ans[i]; dl.append(t, d); });
      box.querySelector('.we-go').onclick = close;
    };
    start(); gsap.to(w, { opacity: 1, duration: 1.6, delay: .3 });
    // choosing a figure in the arches closes the invitation
    document.addEventListener('click', function f(e) { if (!w.isConnected) return document.removeEventListener('click', f, true); if (!w.classList.contains('ask') && e.target.closest && e.target.closest('.col,.mi')) { close(); document.removeEventListener('click', f, true); } }, true);
  }

  window.PathIntro = { mount, idle(root, opts) { last = { root, opts }; againInArches(); } };
})();
