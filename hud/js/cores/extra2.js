'use strict';
/* <<core:extra2 */
/* 三个新增核心（2026-12-29 第二批）：3D 地图 · 全息地球 (map) / 大脑 · 神经云 (brain) / 飞龙 · 粒子游龙 (dragon)。
   接口同 cores/*.js：SKCORES.<id> = function () -> { msg, frame(dt), dispose() }。
   配色每帧从 SKC 读取（uPri/uAcc/uHi），随皮肤即时更新；支持拖动 / 滚轮 / 双击重置。 */
(function () {
  const TAU = Math.PI * 2;
  const GLOW = (() => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const x = cv.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.28, 'rgba(255,255,255,.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(cv);
  })();
  const tri = (k, fb) => { try { const v = (typeof SKC !== 'undefined' && SKC[k]) || fb; return v.split(',').map(x => +x / 255); } catch (_) { return fb.split(',').map(x => +x / 255); } };
  const glowSprite = (parent, ro) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false })); s.renderOrder = ro; parent.add(s); return s; };
  const setCol = (u) => { const p = tri('pri', '127,219,255'), a = tri('acc', '255,174,107'), h = tri('hi', '228,248,255'); u.uPri.value.set(p[0], p[1], p[2]); u.uAcc.value.set(a[0], a[1], a[2]); u.uHi.value.set(h[0], h[1], h[2]); };
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

  /* ============================================================ 3D 地图 · 全息地球 (map) */
  SKCORES.map = function () {
    const lite = typeof small !== 'undefined' && small;
    const grp = new THREE.Group(); scene.add(grp);
    const tilt = new THREE.Group(); grp.add(tilt);
    const rig = new THREE.Group(); tilt.add(rig);
    const spinG = new THREE.Group(); rig.add(spinG);
    const R = 0.72;
    const FU = { uTime: { value: 0 }, uPixel: U.uPixel, uFade: { value: 0 }, uZoomP: { value: 1 }, uHit: { value: 0 }, uScan: { value: 0.4 },
      uPri: { value: new THREE.Vector3() }, uAcc: { value: new THREE.Vector3() }, uHi: { value: new THREE.Vector3() } };

    /* the globe: the bundled night-Earth texture, additive so city lights glow and oceans stay dark */
    const tex = new THREE.TextureLoader().load('media/earth/earth-night.jpg');
    const globe = new THREE.Mesh(new THREE.SphereGeometry(R, lite ? 36 : 56, lite ? 24 : 36),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false }));
    globe.rotation.y = -Math.PI / 2; globe.renderOrder = 899; spinG.add(globe);
    /* thin lat / lon graticule on top of the texture */
    { const v = [], al = [];
      const add = (p, q, a) => { v.push(...p, ...q); al.push(a, a); };
      const P = (lat, lon) => { const a = lat * Math.PI / 180, b = lon * Math.PI / 180; return [Math.cos(a) * Math.cos(b) * R * 1.003, Math.sin(a) * R * 1.003, -Math.cos(a) * Math.sin(b) * R * 1.003]; };
      [-60, -30, 0, 30, 60].forEach(lat => { for (let lon = -180; lon < 180; lon += 6) add(P(lat, lon), P(lat, lon + 6), lat === 0 ? 0.22 : 0.11); });
      for (let lon = -180; lon < 180; lon += 30) for (let lat = -84; lat < 84; lat += 6) add(P(lat, lon), P(lat + 6, lon), 0.11);
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('aO', new THREE.Float32BufferAttribute(al, 1));
      const L = new THREE.LineSegments(g, skAdd(FU, `attribute float aO; varying float vO; void main(){ vO=aO; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
        `uniform float uFade; uniform vec3 uPri,uHi; varying float vO; void main(){ gl_FragColor=vec4(mix(uPri,uHi,0.3)*vO*uFade,1.0); }`)); L.renderOrder = 900; spinG.add(L); }

    /* atmosphere rim */
    const atmo = new THREE.Mesh(new THREE.SphereGeometry(R * 1.14, 40, 26),
      new THREE.ShaderMaterial({ uniforms: Object.assign({}, FU), transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
        vertexShader: `varying vec3 vN; varying vec3 vV; void main(){ vec4 mv=modelViewMatrix*vec4(position,1.0); vN=normalize(normalMatrix*normal); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }`,
        fragmentShader: `uniform vec3 uPri,uHi; uniform float uFade; varying vec3 vN; varying vec3 vV; void main(){ float f=pow(1.0-abs(dot(vN,vV)),3.0); gl_FragColor=vec4(mix(uPri,uHi,0.35)*f*1.6*uFade,1.0); }` }));
    atmo.renderOrder = 902; rig.add(atmo);

    /* cities + great-circle arcs with travelling data pulses */
    const CITIES = [[26.07, 119.30], [39.9, 116.4], [31.2, 121.5], [40.7, -74.0], [51.5, -0.1], [35.7, 139.7], [33.9, 151.2], [25.2, 55.3], [48.9, 2.35], [1.35, 103.8], [-33.9, 18.4], [-23.5, -46.6]];
    const ll = (lat, lon, r) => { const a = lat * Math.PI / 180, b = lon * Math.PI / 180; return [Math.cos(a) * Math.cos(b) * r, Math.sin(a) * r, -Math.cos(a) * Math.sin(b) * r]; };
    const V3 = CITIES.map(c => ll(c[0], c[1], 1));
    const PAIRS = [[0, 1], [0, 4], [0, 3], [1, 5], [2, 9], [4, 3], [7, 4], [5, 6], [0, 10], [5, 3], [2, 7], [9, 6]];
    { const v = [], au = [], ai = [], ao = [];
      PAIRS.forEach(([a, b], k) => {
        const A = V3[a], B = V3[b], dot = clamp(A[0] * B[0] + A[1] * B[1] + A[2] * B[2], -1, 1), om = Math.acos(dot), so = Math.sin(om) || 1;
        const N = lite ? 20 : 34; let prev = null;
        for (let i = 0; i <= N; i++) { const t = i / N, w0 = Math.sin((1 - t) * om) / so, w1 = Math.sin(t * om) / so;
          const p = [A[0] * w0 + B[0] * w1, A[1] * w0 + B[1] * w1, A[2] * w0 + B[2] * w1];
          const rr = R * 1.012 + 0.035 + 0.23 * Math.sin(Math.PI * t), cur = p.map(x => x * rr);
          if (prev) { v.push(...prev.p, ...cur); au.push(prev.t, t); ai.push(k / PAIRS.length, k / PAIRS.length); ao.push(0.9, 0.9); }
          prev = { p: cur, t }; }
      });
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
      g.setAttribute('aU', new THREE.Float32BufferAttribute(au, 1)); g.setAttribute('aI', new THREE.Float32BufferAttribute(ai, 1)); g.setAttribute('aO', new THREE.Float32BufferAttribute(ao, 1));
      const arcs = new THREE.LineSegments(g, skAdd(FU,
        `uniform float uTime,uFade,uHit; uniform vec3 uPri,uAcc,uHi; attribute float aU,aI,aO; varying vec3 vC; varying float vA;
         void main(){ vec4 mv=modelViewMatrix*vec4(position,1.0); gl_Position=projectionMatrix*mv;
           float p=fract(aU - uTime*0.22 - aI*0.37); float b=exp(-pow((p-0.5)/0.085,2.0));
           vC=mix(mix(uPri,uAcc,aI*1.6),uHi,0.2+b*0.75); vA=(aO*(0.13+0.95*b)+uHit*0.3)*uFade; }`,
        `varying vec3 vC; varying float vA; void main(){ gl_FragColor=vec4(vC*vA,1.0); }`));
      arcs.renderOrder = 903; spinG.add(arcs); }
    { const pv = [], pr = [];
      CITIES.forEach(c => { const p = ll(c[0], c[1], R * 1.018); pv.push(p[0], p[1], p[2]); pr.push(Math.random()); });
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pv, 3)); g.setAttribute('aR', new THREE.Float32BufferAttribute(pr, 1));
      const pins = new THREE.Points(g, skAdd(FU, `uniform float uTime,uPixel,uFade,uZoomP,uHit; uniform vec3 uAcc,uHi; attribute float aR; varying vec3 vC; varying float vA;
        void main(){ vec4 mv=modelViewMatrix*vec4(position,1.0); gl_Position=projectionMatrix*mv;
          float pulse=0.7+0.3*sin(uTime*2.6+aR*12.0); gl_PointSize=(3.4+2.2*pulse+uHit*1.5)*uPixel*(6.4/-mv.z)*uZoomP;
          vC=mix(uAcc,uHi,0.45+0.35*pulse); vA=(0.55+0.45*pulse+uHit*0.3)*uFade; }`, SK_SOFT_F));
      pins.renderOrder = 904; spinG.add(pins); }

    /* scanning latitude ring + orbital ring */
    let scan;
    { const v = []; for (let i = 0; i < 128; i++) { const u0 = i / 128 * TAU, u1 = (i + 1) / 128 * TAU; v.push(Math.cos(u0), 0, Math.sin(u0), Math.cos(u1), 0, Math.sin(u1)); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
      scan = new THREE.LineSegments(g, skAdd(FU, `void main(){ gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
        `uniform float uFade,uHit; uniform vec3 uHi; void main(){ gl_FragColor=vec4(uHi*(0.5+uHit*0.3)*uFade,1.0); }`)); scan.renderOrder = 905; rig.add(scan); }
    { const g = new THREE.BufferGeometry(); const v = []; for (let i = 0; i < 160; i++) { const u0 = i / 160 * TAU, u1 = (i + 1) / 160 * TAU, r = 0.98; v.push(Math.cos(u0) * r, 0, Math.sin(u0) * r, Math.cos(u1) * r, 0, Math.sin(u1) * r); }
      g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
      const orbit = new THREE.LineSegments(g, skAdd(FU, `uniform float uFade; uniform vec3 uPri; void main(){ gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
        `uniform float uFade; uniform vec3 uPri; void main(){ gl_FragColor=vec4(uPri*0.28*uFade,1.0); }`)); orbit.renderOrder = 901; orbit.rotation.x = 0.42; orbit.rotation.z = 0.18; rig.add(orbit); }

    const core = glowSprite(rig, 898); core.position.set(0, 0, -0.3); core.scale.set(1.9, 1.9, 1);
    let t = 0, fade = 0, mic = 0, hit = 0, spin = 2.45, spd = 0.12;
    const ctl = skControl();
    return {
      msg(m) { const e = skEvent(m); if (!e) return; if (e.k === 'level') mic = Math.max(mic, e.v); else if (e.k === 'reply' || e.k === 'use') hit = 1; else if (e.k === 'wake' || e.k === 'heard') hit = Math.max(hit, 0.6); },
      frame(dt) {
        dt = Math.min(dt, 0.1); const st = typeof state === 'string' ? state : 'idle', vib = st === 'speaking' ? U.uVib.value : 0;
        t += dt; fade = Math.min(1, fade + dt / 0.9); mic *= Math.pow(0.15, dt); hit *= Math.pow(0.08, dt);
        spd = skEase(spd, st === 'thinking' ? 0.42 : st === 'listening' ? 0.18 + mic * 0.1 : st === 'speaking' ? 0.16 + vib * 0.06 : 0.1, 0.08, dt);
        spin += dt * spd; spinG.rotation.y = spin - 2.45;
        ctl.step(dt); grp.scale.setScalar(ctl.zoom * 1.12 + vib * 0.025); FU.uZoomP.value = Math.sqrt(ctl.zoom * 1.12);
        tilt.rotation.set(0.28 + ctl.pitch, ctl.yaw, 0, 'XYZ');
        setCol(FU); FU.uTime.value = t; FU.uFade.value = fade * U.uGain.value; FU.uHit.value = hit;
        const hi = tri('hi', '228,248,255'), pri = tri('pri', '127,219,255');
        globe.material.color.setRGB(0.55 + hi[0] * 0.45, 0.55 + hi[1] * 0.45, 0.55 + hi[2] * 0.45);
        globe.material.opacity = (0.82 + (st === 'thinking' ? 0.12 : 0)) * fade * U.uGain.value;
        const sc = Math.sin(t * (st === 'thinking' ? 1.5 : 0.55)); const lat = sc * (Math.PI / 2);
        scan.position.y = Math.sin(lat) * R * 1.02; scan.scale.setScalar(Math.max(0.001, Math.cos(lat) * 1.02));
        FU.uScan.value = 0.5 + 0.5 * Math.sin(t * 0.9);
        core.material.color.setRGB(...pri); core.material.opacity = (0.16 + vib * 0.25 + (st === 'thinking' ? 0.14 : 0)) * fade * U.uGain.value;
        core.scale.setScalar(1.9 + mic * 0.3 + vib * 0.5);
        grp.visible = U.uGain.value > 0.02; skQuiet(0.9);
      },
      dispose() { ctl.dispose(); scene.remove(grp); grp.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); if (tex && tex.dispose) tex.dispose(); }
    };
  };

  /* ============================================================ 大脑 · 神经云 (brain) */
  SKCORES.brain = function () {
    const lite = typeof small !== 'undefined' && small;
    const grp = new THREE.Group(); scene.add(grp);
    const tilt = new THREE.Group(); grp.add(tilt);
    const rig = new THREE.Group(); tilt.add(rig);
    const rng = skSeeded(20270202);
    const FU = { uTime: { value: 0 }, uPixel: U.uPixel, uFade: { value: 0 }, uZoomP: { value: 1 }, uHit: { value: 0 }, uBreath: { value: 1 }, uWave: { value: -0.6 },
      uPri: { value: new THREE.Vector3() }, uAcc: { value: new THREE.Vector3() }, uHi: { value: new THREE.Vector3() } };

    /* the two hemispheres, folded like gyri, plus cerebellum and brain stem */
    const V = [], AR = [], AS = [], surf = [];
    const push = (x, y, z, s, r) => { V.push(x, y, z); AR.push(r); AS.push(s); };
    const N = lite ? 1500 : 3400;
    for (let i = 0; i < N; i++) {
      const side = i % 2 ? 1 : -1, u = rng() * 2 - 1, a = rng() * TAU, q = Math.sqrt(Math.max(0, 1 - u * u));
      const dx = q * Math.abs(Math.cos(a)), dz = q * Math.sin(a), th = Math.acos(u), ph = a;
      const fold = 0.075 * Math.sin(ph * 9 + th * 4) + 0.05 * Math.sin(th * 15 + ph * 2.5) + 0.03 * Math.sin(th * 26 + ph * 5);
      let x = side * (dx * 0.60 + 0.075), y = u * 0.50, z = dz * 0.78;
      const k = 1 + fold * 0.9; x *= k; y *= k; z *= k;
      if (y < -0.28) { const s = 1 - Math.pow(Math.min(1, (-y - 0.28) / 0.26), 2) * 0.34; x *= s; z *= s; }
      /* frontal lobe slightly narrower, occipital a touch fuller */
      const fz = 1 + 0.08 * Math.max(0, -z); x *= fz;
      push(x, y, z, side < 0 ? 0 : 1, rng());
      if (i % 3 === 0) surf.push([x, y, z]);
    }
    const NC = lite ? 300 : 720;
    for (let i = 0; i < NC; i++) { const u = rng() * 2 - 1, a = rng() * TAU, q = Math.sqrt(Math.max(0, 1 - u * u));
      push(q * Math.cos(a) * 0.32, -0.34 + u * 0.15, -0.40 - q * Math.sin(a) * 0.24, 2, rng()); }
    const NS = lite ? 150 : 320;
    for (let i = 0; i < NS; i++) { const u = rng(), y = -0.32 - u * 0.44, r = 0.085 * (1 - u * 0.35) * (0.55 + 0.45 * rng()), a = rng() * TAU;
      push(Math.cos(a) * r, y, -0.12 - 0.14 * u + Math.sin(a) * r * 0.8, 2, rng()); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(V, 3));
    g.setAttribute('aR', new THREE.Float32BufferAttribute(AR, 1)); g.setAttribute('aS', new THREE.Float32BufferAttribute(AS, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 3);
    const points = new THREE.Points(g, skAdd(FU,
      `uniform float uTime,uPixel,uFade,uZoomP,uBreath,uWave,uHit; uniform vec3 uPri,uAcc,uHi;
       attribute float aR,aS; varying vec3 vC; varying float vA;
       void main(){
         vec3 p=position;
         float br=1.0+uBreath*0.022*sin(uTime*1.6+aR*6.28);
         p*=br;
         p.x += sign(p.x)*uBreath*0.012*sin(uTime*3.0+aR*4.0)*step(abs(p.x),0.4);
         float w=exp(-pow((p.y-uWave)/0.12,2.0));
         vec4 mv=modelViewMatrix*vec4(p,1.0); gl_Position=projectionMatrix*mv;
         vec3 base = aS<0.5 ? uPri : (aS<1.5 ? uAcc : mix(uPri,uAcc,0.5));
         float stripe = aS>1.5 ? 0.72+0.28*sin(position.y*60.0) : 1.0;
         vC=mix(base,uHi,0.12+0.62*w+uHit*0.2);
         vA=(0.18+0.34*aR)*stripe + 0.55*w + uHit*0.25;
         vA*=uFade;
         gl_PointSize=(1.25+aR*1.55+w*2.2)*uPixel*(6.4/-mv.z)*uZoomP; }`, SK_SOFT_F));
    points.renderOrder = 902; rig.add(points);

    /* synapse links: short arcs between nearby surface points, with firing pulses running along them */
    { const v = [], au = [], ai = [];
      const NP = lite ? 45 : 95;
      for (let k = 0; k < NP; k++) {
        const a = surf[Math.floor(rng() * surf.length)];
        let b = surf[Math.floor(rng() * surf.length)]; let tries = 0;
        while (tries++ < 20) { const c = surf[Math.floor(rng() * surf.length)]; const d = Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]); if (d > 0.12 && d < 0.42) { b = c; break; } }
        const mid = [(a[0] + b[0]) / 2 * 1.16, (a[1] + b[1]) / 2 * 1.16 + 0.03, (a[2] + b[2]) / 2 * 1.16];
        const NSEG = 8; let prev = null;
        for (let i = 0; i <= NSEG; i++) { const t = i / NSEG, p = [0, 1, 2].map(j => (1 - t) * (1 - t) * a[j] + 2 * (1 - t) * t * mid[j] + t * t * b[j]);
          if (prev) { v.push(...prev, ...p); au.push((i - 1) / NSEG, t); ai.push(k / NP, k / NP); } prev = p; }
      }
      const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
      lg.setAttribute('aU', new THREE.Float32BufferAttribute(au, 1)); lg.setAttribute('aI', new THREE.Float32BufferAttribute(ai, 1));
      const links = new THREE.LineSegments(lg, skAdd(FU,
        `uniform float uTime,uFade,uHit,uWave; uniform vec3 uPri,uAcc,uHi; attribute float aU,aI; varying vec3 vC; varying float vA;
         void main(){ vec4 mv=modelViewMatrix*vec4(position,1.0); gl_Position=projectionMatrix*mv;
           float p=fract(aU - uTime*0.45 - aI*2.3); float b=exp(-pow((p-0.5)/0.1,2.0));
           float on=smoothstep(0.9,0.4,abs(position.y-uWave));
           vC=mix(mix(uPri,uAcc,0.45+aI),uHi,b*0.8); vA=((0.06+0.75*b)*(0.5+0.5*on)+uHit*0.2)*uFade; }`,
        `varying vec3 vC; varying float vA; void main(){ gl_FragColor=vec4(vC*vA,1.0); }`));
      links.renderOrder = 903; rig.add(links); }

    const core = glowSprite(rig, 900); core.position.set(0, -0.04, 0); core.scale.set(1.55, 1.35, 1);
    let t = 0, fade = 0, mic = 0, hit = 0, wave = -0.6, spd = 0.8;
    const ctl = skControl();
    return {
      msg(m) { const e = skEvent(m); if (!e) return; if (e.k === 'level') mic = Math.max(mic, e.v); else if (e.k === 'reply' || e.k === 'use') hit = 1; else if (e.k === 'wake' || e.k === 'heard') hit = Math.max(hit, 0.6); },
      frame(dt) {
        dt = Math.min(dt, 0.1); const st = typeof state === 'string' ? state : 'idle', vib = st === 'speaking' ? U.uVib.value : 0;
        t += dt; fade = Math.min(1, fade + dt / 0.9); mic *= Math.pow(0.15, dt); hit *= Math.pow(0.08, dt);
        spd = skEase(spd, st === 'thinking' ? 2.4 : st === 'listening' ? 1.15 + mic * 0.8 : st === 'speaking' ? 1.2 + vib * 1.4 : 0.8, 0.1, dt);
        wave += dt * spd; const wv = Math.sin(wave) * 0.6;
        rig.rotation.y = Math.sin(t * 0.24) * 0.42 + (st === 'thinking' ? Math.sin(t * 0.9) * 0.18 : 0);
        rig.rotation.z = Math.sin(t * 0.17) * 0.05;
        ctl.step(dt); grp.scale.setScalar(ctl.zoom * 1.14); FU.uZoomP.value = Math.sqrt(ctl.zoom * 1.14);
        tilt.rotation.set(0.18 + ctl.pitch, ctl.yaw, 0, 'XYZ');
        setCol(FU); FU.uTime.value = t; FU.uFade.value = fade * U.uGain.value; FU.uHit.value = hit; FU.uWave.value = wv;
        FU.uBreath.value = st === 'thinking' ? 1.8 : st === 'speaking' ? 1.2 + vib * 1.6 : st === 'listening' ? 1.25 + mic : 1.0;
        const pr = tri('pri', '127,219,255'), ac = tri('acc', '255,174,107');
        core.material.color.setRGB((pr[0] + ac[0]) / 2, (pr[1] + ac[1]) / 2, (pr[2] + ac[2]) / 2);
        core.material.opacity = (0.12 + vib * 0.24 + (st === 'thinking' ? 0.16 : 0)) * fade * U.uGain.value;
        core.scale.set(1.55 + mic * 0.25 + vib * 0.35, 1.35 + vib * 0.25, 1);
        grp.visible = U.uGain.value > 0.02; skQuiet(0.9);
      },
      dispose() { ctl.dispose(); scene.remove(grp); grp.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); }
    };
  };

  /* ============================================================ 飞龙 · 粒子游龙 (dragon) */
  SKCORES.dragon = function () {
    const lite = typeof small !== 'undefined' && small;
    const grp = new THREE.Group(); scene.add(grp);
    const tilt = new THREE.Group(); grp.add(tilt);
    const rig = new THREE.Group(); tilt.add(rig);
    const rng = skSeeded(20270303);
    const FU = { uTime: { value: 0 }, uPixel: U.uPixel, uFade: { value: 0 }, uZoomP: { value: 1 }, uHit: { value: 0 }, uSpd: { value: 1 }, uAmp: { value: 1 },
      uPri: { value: new THREE.Vector3() }, uAcc: { value: new THREE.Vector3() }, uHi: { value: new THREE.Vector3() } };
    const SP = `float spY(float u,float tm){ return 0.16*sin(u*7.5 - tm*3.0)*(0.35+0.65*u) + 0.05*sin(u*13.0 - tm*4.6); }
      float spZ(float u,float tm){ return 0.20*sin(u*5.2 - tm*2.2)*(0.4+0.6*u); }`;
    const spY = (u, tm) => 0.16 * Math.sin(u * 7.5 - tm * 3.0) * (0.35 + 0.65 * u) + 0.05 * Math.sin(u * 13.0 - tm * 4.6);
    const spZ = (u, tm) => 0.20 * Math.sin(u * 5.2 - tm * 2.2) * (0.4 + 0.6 * u);

    /* serpentine body + glowing tail (analytic spine in the vertex shader) */
    { const NB = lite ? 1200 : 2500, V = [], AU = [], AA = [], AR = [];
      for (let i = 0; i < NB; i++) { const u = -0.18 + rng() * 1.16, a = rng() * TAU, r = 0.55 + rng() * 0.5; V.push(0, 0, 0); AU.push(u); AA.push(a); AR.push(r); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(V, 3));
      g.setAttribute('aU', new THREE.Float32BufferAttribute(AU, 1)); g.setAttribute('aA', new THREE.Float32BufferAttribute(AA, 1)); g.setAttribute('aR', new THREE.Float32BufferAttribute(AR, 1));
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 4);
      const body = new THREE.Points(g, skAdd(FU,
        `uniform float uTime,uSpd,uPixel,uFade,uZoomP,uAmp,uHit; uniform vec3 uPri,uAcc,uHi;
         attribute float aU,aA,aR; varying vec3 vC; varying float vA;
         ${SP}
         void main(){
           float u=aU, tm=uTime*uSpd;
           float x=(u-0.5)*2.3, y=spY(u,tm), z=spZ(u,tm);
           float rad = u>=0.0 ? 0.05 + 0.155*pow(max(sin(3.14159*min(u,0.95)),0.0),0.7) : 0.055*max(0.0,1.0+u/0.18);
           float ang=aA + tm*0.5*(aR-0.5);
           vec3 p=vec3(x, y + cos(ang)*rad*aR*uAmp, z + sin(ang)*rad*aR*0.85*uAmp);
           vec4 mv=modelViewMatrix*vec4(p,1.0); gl_Position=projectionMatrix*mv;
           float tp=smoothstep(0.1,0.92,u);
           vec3 col=mix(mix(uPri,uAcc,tp),uHi,0.22+0.35*tp*(0.5+0.5*sin(uTime*2.6+aR*9.0)));
           vC=col;
           float tail=u<0.08?max(0.0,1.0-u/0.08):0.0;
           vA=(0.20+0.36*aR + tail*(0.55+0.45*sin(uTime*8.0+aR*22.0)) + uHit*0.28)*uFade;
           gl_PointSize=(1.35+aR*1.7)*(1.0+tail*0.6)*uPixel*(6.4/-mv.z)*uZoomP; }`, SK_SOFT_F));
      body.renderOrder = 903; rig.add(body); }

    /* wings: two particle membranes flapping from the shoulder */
    { const NW = lite ? 850 : 1700, V = [], AU = [], AV = [], AS = [], AR = [];
      for (let i = 0; i < NW; i++) { const side = i % 2 ? 1 : -1, s = 0.02 + rng() * 0.98, c = Math.pow(rng(), 0.8) * (1.0 - 0.25 * s);
        V.push(0, 0, 0); AU.push(s); AV.push(c); AS.push(side); AR.push(rng()); }
      /* bright leading-edge ridge along each wing */
      const NE = lite ? 120 : 260;
      for (let i = 0; i < NE; i++) { const side = i % 2 ? 1 : -1, s = rng(); V.push(0, 0, 0); AU.push(s); AV.push(0.012 + rng() * 0.025); AS.push(side); AR.push(0.25 + rng() * 0.4); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(V, 3));
      g.setAttribute('aU', new THREE.Float32BufferAttribute(AU, 1)); g.setAttribute('aV', new THREE.Float32BufferAttribute(AV, 1));
      g.setAttribute('aS', new THREE.Float32BufferAttribute(AS, 1)); g.setAttribute('aR', new THREE.Float32BufferAttribute(AR, 1));
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 4);
      const wings = new THREE.Points(g, skAdd(FU,
        `uniform float uTime,uSpd,uPixel,uFade,uZoomP,uAmp,uHit; uniform vec3 uPri,uAcc,uHi;
         attribute float aU,aV,aS,aR; varying vec3 vC; varying float vA;
         ${SP}
         void main(){
           float s=aU, c=aV, side=aS; float tm=uTime*uSpd;
           float WU=0.52; float x0=(WU-0.5)*2.3, y0=spY(WU,tm), z0=spZ(WU,tm);
           float flap=sin(uTime*1.9)*0.42 + 0.30 + uAmp*0.05*sin(uTime*4.6);
           float span=1.36*(0.30+0.70*s);
           float lx=-0.14*s - c*0.74*(0.30+0.70*s) + 0.05*sin(s*5.0 + tm*0.6);
           float lz=side*(s*span + c*0.12*sin(s*6.0))*(1.0+0.04*sin(uTime*7.0+s*9.0));
           float sag=-0.14*c*s + 0.06*sin(s*4.0 - uTime*1.8 + side)*s;
           vec3 p=vec3(x0+lx, y0 + sin(flap)*lz + sag*cos(flap)*0.6, z0 + cos(flap)*lz + sag*0.5);
           vec4 mv=modelViewMatrix*vec4(p,1.0); gl_Position=projectionMatrix*mv;
           float bone=exp(-c*14.0);
           vec3 col=mix(mix(uPri,uAcc,0.25+0.5*s),uHi,bone*0.8+0.2*sin(s*9.0+uTime*2.0));
           vC=col;
           vA=((0.18+0.42*(1.0-c))*(0.5+0.5*s) + bone*0.8 + uHit*0.2)*uFade;
           gl_PointSize=(1.35+aR*1.6+bone*0.8)*uPixel*(6.4/-mv.z)*uZoomP; }`, SK_SOFT_F));
      wings.renderOrder = 902; rig.add(wings); }

    /* head: snout, jaw, mane, horns, whiskers + glowing eyes and breath */
    const head = new THREE.Group(); rig.add(head); head.scale.setScalar(1.22);
    { const V = [], AK = [], AR = [], push = (x, y, z, k) => { V.push(x, y, z); AK.push(k); AR.push(rng()); };
      for (let i = 0; i < 190; i++) { const u = rng() * 2 - 1, a = rng() * TAU, q = Math.sqrt(Math.max(0, 1 - u * u)), rr = Math.pow(rng(), 0.4);
        push(0.15 + q * Math.cos(a) * 0.20 * rr, 0.02 + u * 0.105 * rr, q * Math.sin(a) * 0.115 * rr, 0.35); }
      for (let i = 0; i < 90; i++) { const u = rng() * 2 - 1, a = rng() * TAU, q = Math.sqrt(Math.max(0, 1 - u * u)), rr = Math.pow(rng(), 0.4);
        push(0.12 + q * Math.cos(a) * 0.17 * rr, -0.06 + u * 0.055 * rr, q * Math.sin(a) * 0.085 * rr, 0.3); }
      for (let i = 0; i < 130; i++) { const t = rng(); push(-0.12 + t * 0.16 + (rng() - 0.5) * 0.05, 0.04 + (rng() - 0.3) * 0.24, (rng() - 0.5) * 0.34 * (0.5 + t), 0.55); }
      for (const side of [-1, 1]) {
        for (let i = 0; i < 26; i++) { const t = i / 25, x = -0.02 - t * 0.30, y = 0.09 + t * 0.16 - t * t * 0.04, z = side * (0.07 + t * 0.07); push(x, y, z, 1.5); }
        for (let i = 0; i < 26; i++) { const t = i / 25; push(0.28 - t * 0.36, -0.015 - t * 0.10 + Math.sin(t * 4) * 0.03, side * (0.07 + t * 0.15), 0.9); }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(V, 3));
      g.setAttribute('aK', new THREE.Float32BufferAttribute(AK, 1)); g.setAttribute('aR', new THREE.Float32BufferAttribute(AR, 1));
      const mat = skAdd(FU, `uniform float uTime,uPixel,uFade,uZoomP,uHit; uniform vec3 uAcc,uHi; attribute float aK,aR; varying vec3 vC; varying float vA;
        void main(){ vec4 mv=modelViewMatrix*vec4(position,1.0); gl_Position=projectionMatrix*mv;
          gl_PointSize=(1.4+aR*1.6+aK*0.8)*uPixel*(6.4/-mv.z)*uZoomP;
          vC=mix(uAcc,uHi,0.25+0.35*aK); vA=(0.28+0.4*aR+aK*0.3+uHit*0.25)*uFade; }`, SK_SOFT_F);
      const hp = new THREE.Points(g, mat); hp.renderOrder = 905; head.add(hp); }
    const eyeL = glowSprite(head, 906), eyeR = glowSprite(head, 906), mouth = glowSprite(head, 904);
    eyeL.position.set(0.17, 0.055, 0.082); eyeR.position.set(0.17, 0.055, -0.082); eyeL.scale.setScalar(0.085); eyeR.scale.setScalar(0.085);
    mouth.position.set(0.31, -0.015, 0); mouth.scale.setScalar(0.22);
    const core = glowSprite(rig, 900); core.position.set(0.1, 0, 0); core.scale.set(1.9, 1.1, 1);

    let t = 0, fade = 0, mic = 0, hit = 0, spd = 1, amp = 1;
    const ctl = skControl();
    return {
      msg(m) { const e = skEvent(m); if (!e) return; if (e.k === 'level') mic = Math.max(mic, e.v); else if (e.k === 'reply' || e.k === 'use') hit = 1; else if (e.k === 'wake' || e.k === 'heard') hit = Math.max(hit, 0.6); },
      frame(dt) {
        dt = Math.min(dt, 0.1); const st = typeof state === 'string' ? state : 'idle', vib = st === 'speaking' ? U.uVib.value : 0;
        t += dt; fade = Math.min(1, fade + dt / 0.9); mic *= Math.pow(0.15, dt); hit *= Math.pow(0.08, dt);
        spd = skEase(spd, st === 'thinking' ? 2.1 : st === 'listening' ? 0.8 : st === 'speaking' ? 1.0 + vib * 1.4 : 1.0, 0.1, dt);
        amp = skEase(amp, st === 'thinking' ? 1.2 : st === 'speaking' ? 1.0 + vib * 0.7 : st === 'listening' ? 0.95 : 1.0, 0.1, dt);
        const tm = t * spd;
        rig.rotation.y = Math.sin(t * 0.3) * 0.32 - 0.1;
        rig.rotation.z = Math.sin(t * 0.45) * 0.05;
        rig.position.y = Math.sin(t * 0.7) * 0.05;
        ctl.step(dt); grp.scale.setScalar(ctl.zoom * 1.12); FU.uZoomP.value = Math.sqrt(ctl.zoom * 1.12);
        tilt.rotation.set(0.14 + ctl.pitch, ctl.yaw, 0, 'XYZ');
        setCol(FU); FU.uTime.value = t; FU.uFade.value = fade * U.uGain.value; FU.uSpd.value = spd; FU.uAmp.value = amp; FU.uHit.value = hit;
        head.position.set(1.15, spY(1, tm), spZ(1, tm));
        head.rotation.y = Math.sin(t * 1.1) * 0.08 - rig.rotation.y * 0.35;
        head.rotation.z = Math.sin(t * 1.7) * 0.05;
        const hi = tri('hi', '228,248,255'), ac = tri('acc', '255,174,107'), pr = tri('pri', '127,219,255');
        const open = st === 'speaking' ? vib * 0.35 + mic * 0.12 : 0.05;
        mouth.scale.setScalar((0.18 + open * 0.55 + (st === 'thinking' ? 0.1 : 0)) * (0.8 + 0.2 * Math.sin(t * 9)));
        mouth.material.color.setRGB(hi[0] * 0.7 + ac[0] * 0.5, hi[1] * 0.7 + ac[1] * 0.5, hi[2] * 0.7 + ac[2] * 0.5);
        mouth.material.opacity = (0.35 + open * 0.9 + (st === 'thinking' ? 0.3 : 0)) * fade * U.uGain.value;
        [eyeL, eyeR].forEach(e => { e.material.color.setRGB(...hi); e.material.opacity = (0.7 + 0.3 * Math.sin(t * 3)) * fade * U.uGain.value; });
        core.material.color.setRGB(pr[0] * 0.6 + ac[0] * 0.4, pr[1] * 0.6 + ac[1] * 0.4, pr[2] * 0.6 + ac[2] * 0.4);
        core.material.opacity = (0.12 + vib * 0.25 + (st === 'thinking' ? 0.12 : 0)) * fade * U.uGain.value;
        grp.visible = U.uGain.value > 0.02; skQuiet(0.9);
      },
      dispose() { ctl.dispose(); scene.remove(grp); grp.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); }
    };
  };
})();
/* core:extra2>> */
