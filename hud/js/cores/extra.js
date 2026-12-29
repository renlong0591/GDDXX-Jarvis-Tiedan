'use strict';
/* <<core:extra */
/* 四个新增核心（2026-12-29）：园区 · 晶格矩阵 / 总部 · 光环中庭 / 极光 · 极光流幕 / 棱镜 · 折光晶体。
   接口与 cores/*.js 相同：SKCORES.<id> = function () -> { msg, frame(dt), dispose() }。
   配色每帧从 SKC 读取（uPri/uAcc/uHi），因此同一核心换肤时颜色即时跟随；也支持拖动 / 滚轮 / 双击重置。 */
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
  const setCol = (u, t) => { const p = tri('pri', '127,219,255'), a = tri('acc', '255,174,107'), h = tri('hi', '228,248,255'); u.uPri.value.set(p[0], p[1], p[2]); u.uAcc.value.set(a[0], a[1], a[2]); u.uHi.value.set(h[0], h[1], h[2]); };

  /* ============================================================ 园区 · 晶格矩阵 (park) */
  SKCORES.park = function () {
    const lite = typeof small !== 'undefined' && small;
    const grp = new THREE.Group(); scene.add(grp);
    const tilt = new THREE.Group(); grp.add(tilt);
    const rig = new THREE.Group(); rig.position.y = 0.02; tilt.add(rig);
    const rng = skSeeded(20261229), FLOOR = -0.62;
    const FU = { uTime: { value: 0 }, uPixel: U.uPixel, uFade: { value: 0 }, uZoomP: { value: 1 }, uHit: { value: 0 }, uSpeed: { value: 1 }, uSpeak: { value: 0 },
      uPri: { value: new THREE.Vector3() }, uAcc: { value: new THREE.Vector3() }, uHi: { value: new THREE.Vector3() } };
    const TOW = [{ x: 0, z: 0, h: 0.94, w: 0.30 }];
    [0.58, 0.60, 0.56, 0.62, 0.57, 0.60].forEach((r, i) => { const a = i / 6 * TAU + 0.28;
      TOW.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, h: [0.56, 0.80, 0.46, 0.70, 0.86, 0.52][i], w: [0.16, 0.20, 0.14, 0.18, 0.22, 0.16][i] }); });

    /* towers as lattice prisms: four posts, four floor rings, diagonal braces */
    const V = [], A = [], Cc = [], Tt = [];
    const seg = (a, b, al, cm, ti) => { V.push(...a, ...b); A.push(al, al); Cc.push(cm, cm); Tt.push(ti, ti); };
    TOW.forEach((T, ti) => {
      const hw = T.w / 2, y0 = FLOOR, y1 = FLOOR + T.h;
      const P = (sx, sz, y) => [T.x + sx * hw, y, T.z + sz * hw];
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([sx, sz]) => seg(P(sx, sz, y0), P(sx, sz, y1), 0.52, 0.18, ti));
      [0, 0.34, 0.67, 1].forEach((u, k) => { const y = y0 + T.h * u, al = k === 3 ? 0.95 : 0.30 + k * 0.06, cm = k === 3 ? 0.8 : 0.2;
        const e = [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]];
        for (let j = 0; j < 4; j++) seg(P(e[j][0], e[j][1], y), P(e[j + 1][0], e[j + 1][1], y), al, cm, ti); });
      [[-1, -1, -1, 1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]].forEach(([ax, az, bx, bz], k) => {
        seg(P(ax, az, y0), P(bx, bz, y1), 0.14, 0.45, ti);
        seg(P(bx, bz, y0), P(ax, az, y1), 0.10, 0.45, ti); });
    });
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(V, 3));
    lg.setAttribute('aA', new THREE.Float32BufferAttribute(A, 1)); lg.setAttribute('aC', new THREE.Float32BufferAttribute(Cc, 1)); lg.setAttribute('aT', new THREE.Float32BufferAttribute(Tt, 1));
    const lineMat = skAdd(FU,
      `uniform float uTime,uFade,uHit,uSpeak; uniform vec3 uPri,uAcc,uHi; attribute float aA,aC,aT; varying vec3 vC; varying float vA;
       void main(){ vec3 p=position; float h=clamp((p.y-(${FLOOR.toFixed(2)}))/0.95,0.0,1.0);
         p.y+=sin(uTime*1.8+aT*1.9)*0.012*h + uSpeak*0.03*sin(uTime*9.0+aT*1.6)*h;
         vec4 mv=modelViewMatrix*vec4(p,1.0); gl_Position=projectionMatrix*mv;
         float tw=0.72+0.28*sin(uTime*2.3+aT*1.3+h*4.0);
         vC=mix(mix(uPri,uAcc,aC),uHi,0.2*h); vA=(aA*tw + uHit*0.5*(0.4+h))*uFade; }`,
      `uniform vec3 uHi; varying vec3 vC; varying float vA; void main(){ gl_FragColor=vec4(mix(vC,uHi,0.15)*vA,1.0); }`);
    const lines = new THREE.LineSegments(lg, lineMat); lines.renderOrder = 902; rig.add(lines);

    /* data packets running up and down the towers */
    const packs = lite ? 12 : 26, NPK = TOW.length * packs, pv = [], pa = [], pc = [];
    const pPh = [], pH = [], pJ = [];
    TOW.forEach((T, ti) => { for (let i = 0; i < packs; i++) { pv.push(T.x, FLOOR, T.z); pPh.push(rng()); pH.push(T.h); pJ.push((rng() - 0.5) * T.w * 0.6, (rng() - 0.5) * T.w * 0.6); pa.push(rng()); pc.push(rng() < 0.45 ? 0 : 1); } });
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(pv, 3));
    pg.setAttribute('aPh', new THREE.Float32BufferAttribute(pPh, 1)); pg.setAttribute('aH', new THREE.Float32BufferAttribute(pH, 1));
    pg.setAttribute('aJ', new THREE.Float32BufferAttribute(pJ, 2)); pg.setAttribute('aR', new THREE.Float32BufferAttribute(pa, 1)); pg.setAttribute('aC', new THREE.Float32BufferAttribute(pc, 1));
    const points = new THREE.Points(pg, skAdd(FU,
      `uniform float uTime,uPixel,uFade,uZoomP,uSpeed,uHit; uniform vec3 uPri,uAcc,uHi; attribute float aPh,aH,aR,aC; attribute vec2 aJ; varying vec3 vC; varying float vA;
       void main(){ float u=mod(aPh + uTime*uSpeed*(0.16+aR*0.24), 1.0);
         vec3 p=vec3(position.x+aJ.x, ${FLOOR.toFixed(2)}+u*aH, position.z+aJ.y);
         vec4 mv=modelViewMatrix*vec4(p,1.0); gl_Position=projectionMatrix*mv;
         gl_PointSize=(1.5+aR*1.7)*uPixel*(6.4/-mv.z)*uZoomP;
         vC=mix(mix(uPri,uAcc,aC),uHi,0.35+0.45*u); vA=(0.22+0.75*u+uHit*0.4)*uFade; }`, SK_SOFT_F));
    points.renderOrder = 903; rig.add(points);

    /* floor grid + perimeter ring */
    { const v = [], al = [], cm = [], R = 1.38, st = 0.16;
      for (let i = -8; i <= 8; i++) { const x = i * st, a = Math.max(0, 1 - Math.abs(x) / R) * 0.22;
        v.push(x, FLOOR, -R, x, FLOOR, R, -R, FLOOR, x, R, FLOOR, x); al.push(a, a, a, a); cm.push(0.15, 0.15, 0.15, 0.15); }
      for (let i = 0; i < 120; i++) { const u0 = i / 120 * TAU, u1 = (i + 1) / 120 * TAU, r = 0.98;
        v.push(Math.cos(u0) * r, FLOOR, Math.sin(u0) * r, Math.cos(u1) * r, FLOOR, Math.sin(u1) * r); al.push(0.55, 0.55); cm.push(0.75, 0.75);
        if (i % 5 === 0) { v.push(Math.cos(u0) * r, FLOOR, Math.sin(u0) * r, Math.cos(u0) * (r + 0.07), FLOOR, Math.sin(u0) * (r + 0.07)); al.push(0.45, 0.45); cm.push(0.75, 0.75); } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
      g.setAttribute('aA', new THREE.Float32BufferAttribute(al, 1)); g.setAttribute('aC', new THREE.Float32BufferAttribute(cm, 1)); g.setAttribute('aT', new THREE.Float32BufferAttribute(new Float32Array(v.length / 3), 1));
      const fl = new THREE.LineSegments(g, lineMat); fl.renderOrder = 899; rig.add(fl); }

    const core = glowSprite(rig, 901); core.position.set(0, FLOOR + 0.47, 0);
    let t = 0, fade = 0, mic = 0, hit = 0, spin = 0, spd = 0.6;
    const ctl = skControl();
    return {
      msg(m) { const e = skEvent(m); if (!e) return; if (e.k === 'level') mic = Math.max(mic, e.v); else if (e.k === 'reply' || e.k === 'use') hit = 1; else if (e.k === 'wake' || e.k === 'heard') hit = Math.max(hit, 0.6); },
      frame(dt) {
        dt = Math.min(dt, 0.1); const st = typeof state === 'string' ? state : 'idle', vib = st === 'speaking' ? U.uVib.value : 0;
        t += dt; fade = Math.min(1, fade + dt / 0.9); mic *= Math.pow(0.15, dt); hit *= Math.pow(0.08, dt);
        spd = skEase(spd, st === 'thinking' ? 2.8 : st === 'listening' ? 1.0 + mic : st === 'speaking' ? 0.9 + vib : 0.6, 0.1, dt);
        spin += dt * (st === 'thinking' ? 0.42 : st === 'listening' ? 0.16 : 0.09);
        ctl.step(dt); grp.scale.setScalar(ctl.zoom * 1.08); FU.uZoomP.value = Math.sqrt(ctl.zoom * 1.08);
        tilt.rotation.set(0.52 + ctl.pitch, ctl.yaw, 0, 'XYZ'); rig.rotation.y = spin;
        setCol(FU, 0); FU.uTime.value = t; FU.uFade.value = fade * U.uGain.value; FU.uSpeed.value = spd;
        FU.uSpeak.value = st === 'speaking' ? vib : 0; FU.uHit.value = hit;
        core.material.color.setRGB(...tri('hi', '228,248,255')); core.scale.setScalar(0.55 + mic * 0.25 + vib * 0.35 + (st === 'thinking' ? 0.12 : 0));
        core.material.opacity = (0.28 + vib * 0.4 + (st === 'thinking' ? 0.2 : 0)) * fade * U.uGain.value;
        grp.visible = U.uGain.value > 0.02; skQuiet(0.92);
      },
      dispose() { ctl.dispose(); scene.remove(grp); grp.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); }
    };
  };

  /* ============================================================ 总部 · 光环中庭 (hq) */
  SKCORES.hq = function () {
    const lite = typeof small !== 'undefined' && small;
    const grp = new THREE.Group(); scene.add(grp);
    const tilt = new THREE.Group(); grp.add(tilt);
    const rig = new THREE.Group(); tilt.add(rig);
    const rng = skSeeded(20261230);
    const FU = { uT: { value: 0 }, uPixel: U.uPixel, uFade: { value: 0 }, uZoomP: { value: 1 }, uHit: { value: 0 }, uSpeak: { value: 0 }, uScan: { value: 0.3 },
      uPri: { value: new THREE.Vector3() }, uAcc: { value: new THREE.Vector3() }, uHi: { value: new THREE.Vector3() } };

    /* double helix: two spiral ribbons rising through the atrium, a bright pulse climbing each */
    const V = [], A = [], Cc = [], Uu = [];
    const seg = (a, b, al, cm, u0, u1) => { V.push(...a, ...b); A.push(al, al); Cc.push(cm, cm); Uu.push(u0, u1); };
    const strands = 2, NSEG = lite ? 80 : 150;
    for (let s = 0; s < strands; s++) {
      const pt = (u) => { const r = 0.33 + 0.05 * Math.sin(u * TAU * 2 + s * 1.4), a = u * TAU * 2.15 + s * Math.PI;
        return [Math.cos(a) * r, -0.58 + u * 1.16, Math.sin(a) * r]; };
      for (let i = 0; i < NSEG; i++) { const u0 = i / NSEG, u1 = (i + 1) / NSEG; seg(pt(u0), pt(u1), 0.55, 0.25 + 0.4 * s, u0, u1); }
    }
    const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.Float32BufferAttribute(V, 3));
    hg.setAttribute('aA', new THREE.Float32BufferAttribute(A, 1)); hg.setAttribute('aC', new THREE.Float32BufferAttribute(Cc, 1)); hg.setAttribute('aU', new THREE.Float32BufferAttribute(Uu, 1));
    const helix = new THREE.LineSegments(hg, skAdd(FU,
      `uniform float uT,uFade,uHit,uScan; uniform vec3 uPri,uAcc,uHi; attribute float aA,aC,aU; varying vec3 vC; varying float vA;
       void main(){ vec3 p=position; float r=1.0+uScan*0.06*sin(uT*1.5+aU*6.0); p.xz*=r;
         vec4 mv=modelViewMatrix*vec4(p,1.0); gl_Position=projectionMatrix*mv;
         float w=fract(aU-uT*0.17); float b=exp(-pow((w-0.5)/0.09,2.0));
         vC=mix(mix(uPri,uAcc,aC),uHi,0.15+b*0.6); vA=(aA*(0.38+0.62*b)+b*0.55+uHit*0.35)*uFade; }`,
      `varying vec3 vC; varying float vA; void main(){ gl_FragColor=vec4(vC*vA,1.0); }`));
    helix.renderOrder = 902; rig.add(helix);

    /* three stacked rings (office floors) with spokes and ticks; each tilts and spins on its own */
    const rings = [];
    [[-0.44, 0.70, 0.00], [0.02, 0.76, 0.24], [0.47, 0.68, -0.22]].forEach(([y, r, tx], ri) => {
      const v = [], al = [], cm = [];
      const add = (a, b, alv, cmv) => { v.push(...a, ...b); al.push(alv, alv); cm.push(cmv, cmv); };
      for (let i = 0; i < 128; i++) { const u0 = i / 128 * TAU, u1 = (i + 1) / 128 * TAU;
        add([Math.cos(u0) * r, 0, Math.sin(u0) * r], [Math.cos(u1) * r, 0, Math.sin(u1) * r], 0.5, 0.55);
        if (i % 4 === 0) add([Math.cos(u0) * r, 0, Math.sin(u0) * r], [Math.cos(u0) * (r + 0.055), 0, Math.sin(u0) * (r + 0.055)], 0.45, 0.8); }
      for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; add([Math.cos(a) * 0.16, 0, Math.sin(a) * 0.16], [Math.cos(a) * r, 0, Math.sin(a) * r], 0.18, 0.3); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
      g.setAttribute('aA', new THREE.Float32BufferAttribute(al, 1)); g.setAttribute('aC', new THREE.Float32BufferAttribute(cm, 1));
      const m = skAdd(FU, `uniform float uTime,uFade,uHit; uniform vec3 uPri,uAcc,uHi; attribute float aA,aC; varying vec3 vC; varying float vA;
        void main(){ vec4 mv=modelViewMatrix*vec4(position,1.0); gl_Position=projectionMatrix*mv;
          float tw=0.75+0.25*sin(uTime*1.6+position.x*4.0+position.z*4.0);
          vC=mix(mix(uPri,uAcc,aC),uHi,0.2); vA=(aA*tw+uHit*0.3)*uFade; }`,
        `varying vec3 vC; varying float vA; void main(){ gl_FragColor=vec4(vC*vA,1.0); }`);
      const L = new THREE.LineSegments(g, m); L.renderOrder = 901; L.position.y = y; L.rotation.x = tx;
      rig.add(L); rings.push({ L, y, dir: ri % 2 ? -1 : 1, sp: 0.12 + ri * 0.05 });
    });

    /* hub: glow + orbiting floor lights */
    const core = glowSprite(rig, 903);
    const NP = lite ? 120 : 280, pv = [], pa = [], pc = [];
    for (let i = 0; i < NP; i++) { const a = rng() * TAU, r = 0.18 + rng() * 0.62, y = -0.55 + rng() * 1.1; pv.push(Math.cos(a) * r, y, Math.sin(a) * r); pa.push(rng()); pc.push(rng()); }
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(pv, 3));
    pg.setAttribute('aR', new THREE.Float32BufferAttribute(pa, 1)); pg.setAttribute('aC', new THREE.Float32BufferAttribute(pc, 1));
    const dust = new THREE.Points(pg, skAdd(FU, `uniform float uTime,uPixel,uFade,uZoomP,uHit; uniform vec3 uPri,uAcc,uHi; attribute float aR,aC; varying vec3 vC; varying float vA;
      void main(){ vec3 p=position; float a=uTime*(0.12+aR*0.25); float c=cos(a),s=sin(a); p.xz=vec2(p.x*c-p.z*s,p.x*s+p.z*c);
        p.y+=sin(uTime*0.9+aR*12.0)*0.04; vec4 mv=modelViewMatrix*vec4(p,1.0); gl_Position=projectionMatrix*mv;
        gl_PointSize=(1.4+aR*1.6)*uPixel*(6.4/-mv.z)*uZoomP; vC=mix(uPri,uAcc,aC); vA=(0.18+0.45*aR+uHit*0.3)*uFade; }`, SK_SOFT_F));
    dust.renderOrder = 904; rig.add(dust);

    let t = 0, fade = 0, mic = 0, hit = 0, exp = 0, tt = 0;
    const ctl = skControl();
    return {
      msg(m) { const e = skEvent(m); if (!e) return; if (e.k === 'level') mic = Math.max(mic, e.v); else if (e.k === 'reply' || e.k === 'use') hit = 1; else if (e.k === 'wake' || e.k === 'heard') hit = Math.max(hit, 0.6); },
      frame(dt) {
        dt = Math.min(dt, 0.1); const st = typeof state === 'string' ? state : 'idle', vib = st === 'speaking' ? U.uVib.value : 0;
        t += dt; fade = Math.min(1, fade + dt / 0.9); mic *= Math.pow(0.15, dt); hit *= Math.pow(0.08, dt);
        const tspd = st === 'thinking' ? 3.2 : st === 'listening' ? 1.2 : 1.0; tt += dt * tspd;
        exp = skEase(exp, st === 'listening' ? 1 + mic * 0.6 : 0, 0.08, dt);
        for (const r of rings) { r.L.rotation.y += dt * r.sp * r.dir * (st === 'thinking' ? 3.4 : st === 'listening' ? 1.5 : 1);
          const s = 1 + exp * 0.07 + vib * 0.04 + (st === 'thinking' ? 0.02 * Math.sin(t * 5 + r.y * 8) : 0); r.L.scale.setScalar(s); }
        rig.rotation.y += dt * (st === 'thinking' ? 0.65 : 0.16);
        ctl.step(dt); grp.scale.setScalar(ctl.zoom * 1.06); FU.uZoomP.value = Math.sqrt(ctl.zoom * 1.06);
        tilt.rotation.set(0.34 + ctl.pitch, ctl.yaw, 0, 'XYZ');
        setCol(FU, 0); FU.uT.value = tt; FU.uFade.value = fade * U.uGain.value; FU.uHit.value = hit;
        FU.uSpeak.value = vib; FU.uScan.value = st === 'thinking' ? 1.2 : st === 'listening' ? 0.9 + mic : 0.3;
        core.material.color.setRGB(...tri('hi', '228,248,255')); core.scale.setScalar(0.42 + mic * 0.3 + vib * 0.45 + (st === 'thinking' ? 0.2 + 0.08 * Math.sin(t * 7) : 0));
        core.material.opacity = (0.3 + vib * 0.45 + (st === 'thinking' ? 0.3 : 0)) * fade * U.uGain.value;
        grp.visible = U.uGain.value > 0.02; skQuiet(0.92);
      },
      dispose() { ctl.dispose(); scene.remove(grp); grp.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); }
    };
  };

  /* ============================================================ 极光 · 极光流幕 (aurora) */
  SKCORES.aurora = function () {
    const lite = typeof small !== 'undefined' && small;
    const grp = new THREE.Group(); scene.add(grp);
    const tilt = new THREE.Group(); grp.add(tilt);
    const rig = new THREE.Group(); tilt.add(rig);
    const rng = skSeeded(20261231);
    const FU = { uTime: { value: 0 }, uPixel: U.uPixel, uFade: { value: 0 }, uZoomP: { value: 1 }, uWave: { value: 1 }, uAmp: { value: 0.8 }, uTight: { value: 1 }, uHit: { value: 0 },
      uPri: { value: new THREE.Vector3() }, uAcc: { value: new THREE.Vector3() }, uHi: { value: new THREE.Vector3() } };

    /* four particle curtains: x across, v height, flowing waves in the vertex shader */
    const RIB = 5, NU = lite ? 34 : 62, NV = lite ? 6 : 10;
    const pv = [], pu = [], pv2 = [], ps = [], pr = [];
    for (let s = 0; s < RIB; s++) {
      const sx = (s - (RIB - 1) / 2) * 0.46, sz = (s - (RIB - 1) / 2) * 0.20, ph = rng() * TAU;
      for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) {
        const u = i / (NU - 1), v = j / (NV - 1);
        const x = (u - 0.5) * 2.7 + sx + Math.sin(u * 5.5 + s * 1.3) * 0.16 + (rng() - 0.5) * 0.03;
        const z = sz + Math.sin(u * 4.2 + s * 1.7 + 0.6) * 0.38 + (rng() - 0.5) * 0.05;
        const y = -0.58 + v * 1.22 + Math.sin(u * 7.0 + s * 1.1) * 0.16 + (rng() - 0.5) * 0.03;
        pv.push(x, y, z); pu.push(u); pv2.push(v); ps.push(s + ph * 0.15); pr.push(rng());
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pv, 3));
    g.setAttribute('aU', new THREE.Float32BufferAttribute(pu, 1)); g.setAttribute('aV', new THREE.Float32BufferAttribute(pv2, 1));
    g.setAttribute('aS', new THREE.Float32BufferAttribute(ps, 1)); g.setAttribute('aR', new THREE.Float32BufferAttribute(pr, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 4);
    const curtain = new THREE.Points(g, skAdd(FU,
      `uniform float uTime,uPixel,uFade,uZoomP,uWave,uAmp,uTight,uHit; uniform vec3 uPri,uAcc,uHi;
       attribute float aU,aV,aS,aR; varying vec3 vC; varying float vA;
       void main(){
         float u=aU, v=aV;
         float wave=sin(u*9.0 - uTime*uWave + aS*1.7 + v*2.0);
         vec3 p=position;
         p.y += wave*0.17*uAmp*(0.35+0.65*v);
         p.z += sin(u*5.0 + uTime*0.45 + aS)*0.13*uAmp;
         p.x = p.x*uTight + sin(v*6.0 + uTime*0.35 + aS)*0.06;
         vec4 mv=modelViewMatrix*vec4(p,1.0); gl_Position=projectionMatrix*mv;
         float top=exp(-pow((v-0.86)/0.24,2.0));
         float mid=smoothstep(0.0,0.25,v)*smoothstep(1.0,0.72,v);
         float band=0.5+0.5*sin(u*11.0 + aS*2.2 + uTime*0.3);
         vC=mix(mix(uPri,uAcc,0.55+0.45*band),uHi,0.25+0.45*top);
         vA=((0.10+0.38*top+0.12*mid)*(0.55+0.45*band) + uHit*0.25)*uFade;
         gl_PointSize=(1.4+2.8*top+aR*1.3)*uPixel*(6.4/-mv.z)*uZoomP; }`, SK_SOFT_F));
    curtain.renderOrder = 904; rig.add(curtain);

    /* soft glow behind the curtains */
    const core = glowSprite(rig, 900); core.position.set(0, -0.02, 0); core.scale.set(1.5, 0.95, 1);
    let t = 0, fade = 0, mic = 0, hit = 0, wave = 1, amp = 0.8, tight = 1;
    const ctl = skControl();
    return {
      msg(m) { const e = skEvent(m); if (!e) return; if (e.k === 'level') mic = Math.max(mic, e.v); else if (e.k === 'reply' || e.k === 'use') hit = 1; else if (e.k === 'wake' || e.k === 'heard') hit = Math.max(hit, 0.6); },
      frame(dt) {
        dt = Math.min(dt, 0.1); const st = typeof state === 'string' ? state : 'idle', vib = st === 'speaking' ? U.uVib.value : 0;
        t += dt; fade = Math.min(1, fade + dt / 1.0); mic *= Math.pow(0.15, dt); hit *= Math.pow(0.08, dt);
        wave = skEase(wave, st === 'thinking' ? 3.0 : st === 'listening' ? 1.25 + mic : st === 'speaking' ? 1.4 + vib * 2.2 : 1.0, 0.1, dt);
        amp = skEase(amp, st === 'speaking' ? 1.05 + vib * 0.5 : st === 'thinking' ? 1.25 : st === 'listening' ? 0.9 + mic * 0.3 : 0.8, 0.1, dt);
        tight = skEase(tight, st === 'thinking' ? 0.8 : st === 'listening' ? 1.08 : 1.0, 0.08, dt);
        rig.rotation.y = Math.sin(t * 0.14) * 0.42 + (st === 'thinking' ? Math.sin(t * 0.9) * 0.15 : 0);
        rig.rotation.z = Math.sin(t * 0.09) * 0.04;
        ctl.step(dt); grp.scale.setScalar(ctl.zoom * 0.98); FU.uZoomP.value = Math.sqrt(ctl.zoom * 0.98);
        tilt.rotation.set(0.12 + ctl.pitch, ctl.yaw, 0, 'XYZ');
        setCol(FU, 0); FU.uTime.value = t; FU.uFade.value = fade * U.uGain.value; FU.uWave.value = wave; FU.uAmp.value = amp; FU.uTight.value = tight; FU.uHit.value = hit;
        const hi = tri('hi', '228,248,255'), ac = tri('acc', '255,174,107');
        core.material.color.setRGB((hi[0] + ac[0]) / 2, (hi[1] + ac[1]) / 2, (hi[2] + ac[2]) / 2);
        core.material.opacity = (0.16 + vib * 0.3 + (st === 'thinking' ? 0.16 : 0)) * fade * U.uGain.value;
        core.scale.set(1.5 + vib * 0.3, 0.95 + vib * 0.2, 1);
        grp.visible = U.uGain.value > 0.02; skQuiet(0.88);
      },
      dispose() { ctl.dispose(); scene.remove(grp); grp.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); }
    };
  };

  /* ============================================================ 棱镜 · 折光晶体 (prism) */
  SKCORES.prism = function () {
    const lite = typeof small !== 'undefined' && small;
    const grp = new THREE.Group(); scene.add(grp);
    const tilt = new THREE.Group(); grp.add(tilt);
    const rig = new THREE.Group(); tilt.add(rig);
    const rng = skSeeded(20270101);
    const FU = { uTime: { value: 0 }, uPixel: U.uPixel, uFade: { value: 0 }, uZoomP: { value: 1 }, uHit: { value: 0 },
      uPri: { value: new THREE.Vector3() }, uAcc: { value: new THREE.Vector3() }, uHi: { value: new THREE.Vector3() } };

    /* three nested crystal shells: octahedron > icosahedron > dodecahedron, each spinning on its own axes */
    const specs = [
      { geo: new THREE.OctahedronGeometry(0.88, 0), base: 1, spin: [0.16, 0.28, 0.06], mixA: 0.15, alpha: 0.85 },
      { geo: new THREE.IcosahedronGeometry(0.64, 0), base: 1, spin: [-0.24, 0.18, -0.10], mixA: 0.55, alpha: 0.8 },
      { geo: new THREE.DodecahedronGeometry(0.44, 0), base: 1, spin: [0.12, -0.32, 0.2], mixA: 0.9, alpha: 0.85 },
    ];
    const layers = specs.map(sp => {
      const wg = new THREE.WireframeGeometry(sp.geo);
      const mat = new THREE.ShaderMaterial({ uniforms: Object.assign({}, FU, { uMixA: { value: sp.mixA }, uAlpha: { value: sp.alpha } }), transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
        vertexShader: `uniform float uTime,uFade,uHit; uniform vec3 uPri,uAcc,uHi; uniform float uMixA,uAlpha; varying vec3 vC; varying float vA;
          void main(){ vec4 mv=modelViewMatrix*vec4(position,1.0); gl_Position=projectionMatrix*mv;
            float h=0.5+0.5*sin(position.x*3.2+position.y*4.1-position.z*2.6+uTime*0.9);
            vC=mix(mix(uPri,uAcc,uMixA),uHi,0.2+0.45*h);
            vA=(0.32+0.62*h)*uAlpha*(0.8+0.35*sin(uTime*2.1+position.x*2.0))+uHit*0.35; vA*=uFade; }`,
        fragmentShader: `varying vec3 vC; varying float vA; void main(){ gl_FragColor=vec4(vC*vA,1.0); }` });
      const L = new THREE.LineSegments(wg, mat); L.renderOrder = 902; rig.add(L);
      /* glowing vertex nodes on the solid geometry */
      const pgeo = sp.geo.clone();
      const pmat = skAdd(FU, `uniform float uTime,uPixel,uFade,uZoomP,uHit; uniform vec3 uPri,uAcc,uHi; varying vec3 vC; varying float vA;
        void main(){ vec4 mv=modelViewMatrix*vec4(position,1.0); gl_Position=projectionMatrix*mv;
          gl_PointSize=(2.2+1.6*(0.5+0.5*sin(uTime*3.0+position.y*10.0)))*uPixel*(6.4/-mv.z)*uZoomP;
          vC=mix(uHi,uAcc,0.35); vA=(0.55+0.5*(0.5+0.5*sin(uTime*2.4+position.x*8.0))+uHit*0.3)*uFade; }`, SK_SOFT_F);
      const P = new THREE.Points(pgeo, pmat); P.renderOrder = 903; rig.add(P);
      return { L, P, sp, scale: 1 };
    });

    /* orbiting halo of lights + core glow */
    const NH = lite ? 70 : 150, hv = [], hp = [];
    for (let i = 0; i < NH; i++) { const a = i / NH * TAU; hv.push(Math.cos(a) * 0.98, 0, Math.sin(a) * 0.98); hp.push(rng()); }
    const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.Float32BufferAttribute(hv, 3)); hg.setAttribute('aP', new THREE.Float32BufferAttribute(hp, 1));
    const halo = new THREE.Points(hg, skAdd(FU, `uniform float uTime,uPixel,uFade,uZoomP,uHit; uniform vec3 uPri,uAcc,uHi; attribute float aP; varying vec3 vC; varying float vA;
      void main(){ vec3 p=position; float a=uTime*0.25; p.xz=vec2(p.x*cos(a)-p.z*sin(a), p.x*sin(a)+p.z*cos(a));
        p.y+=sin(uTime*2.0+aP*6.28)*0.05; vec4 mv=modelViewMatrix*vec4(p,1.0); gl_Position=projectionMatrix*mv;
        gl_PointSize=(1.3+aP*1.5)*uPixel*(6.4/-mv.z)*uZoomP; vC=mix(uPri,uAcc,aP); vA=(0.25+0.5*aP+uHit*0.3)*uFade; }`, SK_SOFT_F));
    halo.renderOrder = 901; rig.add(halo);
    const core = glowSprite(rig, 900);
    let t = 0, fade = 0, mic = 0, hit = 0, spd = 1, exp = 0;
    const ctl = skControl();
    return {
      msg(m) { const e = skEvent(m); if (!e) return; if (e.k === 'level') mic = Math.max(mic, e.v); else if (e.k === 'reply' || e.k === 'use') hit = 1; else if (e.k === 'wake' || e.k === 'heard') hit = Math.max(hit, 0.6); },
      frame(dt) {
        dt = Math.min(dt, 0.1); const st = typeof state === 'string' ? state : 'idle', vib = st === 'speaking' ? U.uVib.value : 0;
        t += dt; fade = Math.min(1, fade + dt / 0.9); mic *= Math.pow(0.15, dt); hit *= Math.pow(0.08, dt);
        spd = skEase(spd, st === 'thinking' ? 3.4 : st === 'listening' ? 1.4 : 1.0, 0.1, dt);
        exp = skEase(exp, st === 'listening' ? 0.05 + mic * 0.05 : 0, 0.08, dt);
        layers.forEach((ly, i) => {
          ly.L.rotation.x += dt * ly.sp.spin[0] * spd; ly.L.rotation.y += dt * ly.sp.spin[1] * spd; ly.L.rotation.z += dt * ly.sp.spin[2] * spd;
          ly.P.rotation.copy(ly.L.rotation);
          const s = 1 + exp * (0.5 + i * 0.25) + vib * (0.03 + i * 0.055) + (st === 'thinking' ? 0.025 * Math.sin(t * 6 + i * 1.7) : 0);
          ly.scale = skEase(ly.scale, s, 0.04, dt); ly.L.scale.setScalar(ly.scale); ly.P.scale.setScalar(ly.scale);
        });
        halo.rotation.x = 0.42 + Math.sin(t * 0.3) * 0.16; halo.rotation.y = t * 0.18;
        ctl.step(dt); grp.scale.setScalar(ctl.zoom * 1.08); FU.uZoomP.value = Math.sqrt(ctl.zoom * 1.08);
        tilt.rotation.set(0.28 + ctl.pitch, ctl.yaw, 0, 'XYZ');
        setCol(FU, 0); FU.uTime.value = t; FU.uFade.value = fade * U.uGain.value; FU.uHit.value = hit;
        core.material.color.setRGB(...tri('hi', '228,248,255')); core.scale.setScalar(0.5 + mic * 0.3 + vib * 0.4 + (st === 'thinking' ? 0.16 + 0.06 * Math.sin(t * 8) : 0));
        core.material.opacity = (0.25 + vib * 0.4 + (st === 'thinking' ? 0.25 : 0)) * fade * U.uGain.value;
        grp.visible = U.uGain.value > 0.02; skQuiet(0.9);
      },
      dispose() { ctl.dispose(); scene.remove(grp); grp.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); }
    };
  };
})();
/* core:extra>> */
