'use strict';

/* 核心选择：直接挂在皮肤面板里，只换中心动效、保留当前配色；'follow' = 跟着每套皮肤自带的核心走 */
const SK_CORES = [
  ['follow', '跟随皮肤'], ['silk', '默认丝线'], ['nebula', '星云'], ['neural', '星环'], ['forge', '熔炉'], ['ion', '离子'],
  ['works', '织造'], ['factory', '工坊'], ['spider', '作战室'], ['ops', '图纸'], ['park', '晶格园区'], ['hq', '光环总部'],
  ['aurora', '极光流幕'], ['prism', '棱镜晶体'], ['map', '3D 地图'], ['brain', '大脑'], ['dragon', '飞龙']
];
let SK_CORE_SEL = 'follow';
try { SK_CORE_SEL = localStorage.getItem('jarvis.core') || 'follow'; } catch (_) {}
if (!SK_CORES.some(c => c[0] === SK_CORE_SEL)) SK_CORE_SEL = 'follow';
function skinCoreKind(sk) {
  if (SK_CORE_SEL === 'follow') return sk.coreKind || null;
  if (SK_CORE_SEL === 'silk') return null;
  return SK_CORE_SEL;
}

function applySkin(id, now) {
  const sk = SKINS.find(k => k.id === id) || SKINS[0];
  SK.id = sk.id; document.body.dataset.skin = sk.id;
  try { localStorage.setItem('jarvis.skin', sk.id); } catch (_) {}
  const root = document.documentElement.style;
  for (const [r, v] of Object.entries(sk.roles)) { root.setProperty('--sk-' + r, v); SKC[r] = v; }
  skinBgBuild(sk.bg || null);
  skCoreSet(skinCoreKind(sk));
  /* three.js colours: ease the core over ~1.2 s so a switch feels like the core changing mood, not a cut */
  const from = { w: U.uSkW.value.toArray(), c: U.uSkC.value.toArray(), n: U.uSkN.value.toArray(), rib: U.uC.value.map(v => v.toArray()), a: U.uA.value.map(v => v.toArray()) };
  const to = { w: sk.core.warm, c: sk.core.cool, n: sk.core.neb, rib: SK_RIB0.map(c => skMap(c, sk)), a: SK_A0.map(a => [a[0], a[1] * (sk.core.flat ? 0.5 : 1), a[2] * (sk.core.flat || 1), a[3]]) };
  const t0 = performance.now(), dur = now ? 1 : 1200;
  cancelAnimationFrame(SK.anim);
  const lerp = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
  const step = () => {
    const k = Math.min(1, (performance.now() - t0) / dur), e = k * k * (3 - 2 * k);
    U.uSkW.value.fromArray(lerp(from.w, to.w, e)); U.uSkC.value.fromArray(lerp(from.c, to.c, e)); U.uSkN.value.fromArray(lerp(from.n, to.n, e));
    U.uC.value.forEach((v, i) => v.fromArray(lerp(from.rib[i], to.rib[i], e)));
    U.uA.value.forEach((v, i) => v.fromArray(lerp(from.a[i], to.a[i], e)));
    if (k < 1) SK.anim = requestAnimationFrame(step);
  };
  step();
  /* plain three.js materials (orbits, their nodes, rain): remember the old colour once, re-tint from it */
  const tint = (mat) => { if (!mat || !mat.color) return; if (!SK.orig.has(mat)) SK.orig.set(mat, mat.color.toArray()); mat.color.fromArray(skMap(SK.orig.get(mat), sk)); };
  orbits.traverse(o => { if (o.material) tint(o.material); });
  tint(rainM); tint(rpM);
  /* agent rows bake their colour in at build time */
  try { AGENTS.forEach(a => { if (!a.el) return; a.el.style.setProperty('--c', a.c); const r = a.el.querySelector('.ring'); if (r) r.style.color = a.c; }); } catch (_) {}
  skinPickSync();
}
/* skins whose centre is still the embedded original stay out of the rotation and picker until they are rewritten */
const SK_DONE = ['forge', 'neural', 'nebula', 'ion', 'works', 'factory', 'spider', 'ops', 'park', 'hq', 'aurora', 'prism', 'map', 'brain', 'dragon'];
const skReady = sk => !sk.coreKind || SK_DONE.includes(sk.coreKind);
function skinNext(dir = 1) { const L = SKINS.filter(skReady); const i = L.findIndex(k => k.id === SK.id); const sk = L[(i + dir + L.length) % L.length]; applySkin(sk.id); skinToast(sk); }
function skinToast(sk, pfx = '皮肤') { let el = $('#skinToast'); if (!el) { el = Object.assign(document.createElement('div'), { id: 'skinToast' }); document.body.appendChild(el); }
  el.textContent = `${pfx} · ${sk.name}  ${sk.en || ''}`; el.classList.add('on'); clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('on'), 1600); }
function skinCommand(m) {
  if (m.id === 'next') return skinNext(1);
  const sk = SKINS.find(k => k.id === m.id || k.name === m.id);
  if (sk && skReady(sk)) { applySkin(sk.id); skinToast(sk); }
}

/* ---- online skins (皮肤工坊): packs downloaded from open-source themes are appended to SKINS at runtime ---- */
function skinFromPack(p) {
  return {
    id: p.id, name: p.name || p.id, en: p.en || String(p.id).toUpperCase(),
    roles: p.roles, core: p.core, coreKind: p.coreKind || null, bg: p.bg || null,
    custom: true, author: p.author || '', desc: p.desc || '', source: p.source || ''
  };
}
function skinRegisterRaw(pack) {
  if (!pack || !pack.id || !pack.roles || !pack.core) return null;
  const sk = skinFromPack(pack);
  const i = SKINS.findIndex(s => s.id === sk.id);
  if (i >= 0) SKINS[i] = sk; else SKINS.push(sk);
  return sk;
}
let SKIN_PENDING = null;
function skinSyncInstalled(items) {
  const ids = new Set();
  (items || []).forEach(p => { if (p && p.id) { ids.add(p.id); skinRegisterRaw(p); } });
  for (let i = SKINS.length - 1; i >= 0; i--) if (SKINS[i].custom && !ids.has(SKINS[i].id)) SKINS.splice(i, 1);
  if (!SKINS.find(s => s.id === SK.id)) applySkin('jarvis', true);
  if (SKIN_PENDING) {
    const want = SKINS.find(s => s.id === SKIN_PENDING);
    if (want && skReady(want)) { SKIN_PENDING = null; applySkin(want.id, true); }
  }
  skinPickRender();
}
window.skinMsg = function (m) {
  if (m.kind === 'installed') {
    skinSyncInstalled(m.items || []);
    if (m.added) {
      const sk = SKINS.find(s => s.id === m.added.id);
      if (sk && skReady(sk)) { applySkin(sk.id); skinToast(sk); }
    }
  }
  if (window.SKINSTORE && window.SKINSTORE.msg) window.SKINSTORE.msg(m);
};
window.skinRemoveLocal = function (id) {
  const i = SKINS.findIndex(s => s.id === id && s.custom);
  if (i >= 0) SKINS.splice(i, 1);
  if (SK.id === id) applySkin('jarvis', true);
  skinPickRender();
};

/* picker: menu > 皮肤 */
const skinPick = Object.assign(document.createElement('div'), { id: 'skinPick', hidden: true });
document.body.appendChild(skinPick);
function skinPickRender() {
  const list = SKINS.filter(skReady);
  skinPick.innerHTML = '<div class="hd"><span>皮肤</span><small>按 T 键轮换 · 选择会被记住</small></div>' + list.map(sk => {
    const r = sk.roles;
    return `<button type="button" data-skin="${sk.id}" aria-pressed="${sk.id === SK.id}"><span class="sw"><i style="background:rgb(${r.bg})"></i><i style="background:rgb(${r.pri})"></i><i style="background:rgb(${r.acc})"></i><i style="background:rgb(${r.ink0})"></i></span><b>${sk.name}</b><em>${sk.en}${sk.custom ? ' · 在线' : ''}</em></button>`;
  }).join('') + '<button type="button" class="skin-store-btn" id="skinStoreOpen"><b>＋ 获取新皮肤</b><em>在线皮肤工坊 · 开源主题下载</em></button>'
    + '<div class="hd sub"><span>核心</span><small>只切换中心动效 · 保留当前配色</small></div>'
    + '<div class="core-grid">' + SK_CORES.map(([id, label]) => `<button type="button" class="core-btn" data-core="${id}" aria-pressed="${SK_CORE_SEL === id}">${label}</button>`).join('') + '</div>';
  skinPickSync();
}
function skinPickSync() {
  skinPick.querySelectorAll('button[data-skin]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.skin === SK.id)));
  const mb = $('#btnSkin b'); if (mb) mb.textContent = (SKINS.find(k => k.id === SK.id) || SKINS[0]).name;
}
skinPick.addEventListener('click', e => {
  const open = e.target.closest('#skinStoreOpen');
  if (open) { skinPick.hidden = true; if (window.skinStoreOpen) window.skinStoreOpen('online'); return; }
  const cb = e.target.closest('button[data-core]');
  if (cb) {
    SK_CORE_SEL = cb.dataset.core;
    try { localStorage.setItem('jarvis.core', SK_CORE_SEL); } catch (_) {}
    const cur = SKINS.find(s => s.id === SK.id) || SKINS[0];
    applySkin(cur.id, true); skinPickRender();
    const nm = (SK_CORES.find(c => c[0] === SK_CORE_SEL) || ['', ''])[1];
    skinToast({ name: nm, en: '' }, '核心');
    return;
  }
  const b = e.target.closest('button[data-skin]');
  if (b) { applySkin(b.dataset.skin); skinPickSync(); }
});
{
  const btn = Object.assign(document.createElement('button'), { type: 'button', id: 'btnSkin' });
  btn.innerHTML = '皮肤<b>默认</b>';
  $('#menuPop').appendChild(btn);
  btn.addEventListener('click', e => { e.stopPropagation(); skinPick.hidden = !skinPick.hidden; if (!skinPick.hidden) skinPickRender(); $('#menuPop').hidden = true; });
  document.addEventListener('click', e => { if (!skinPick.hidden && !e.target.closest('#skinPick') && !e.target.closest('#btnSkin')) skinPick.hidden = true; });
}
addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
  const a = document.activeElement; if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable)) return;
  if (e.key === 't' || e.key === 'T') skinNext(e.shiftKey ? -1 : 1);
  else if (e.key === 'Escape') skinPick.hidden = true;
});
window.applySkin = applySkin;
skinPickRender();
{ let id = 'jarvis'; try { id = localStorage.getItem('jarvis.skin') || 'jarvis'; } catch (_) {}
  const sk = SKINS.find(k => k.id === id);
  if (sk && skReady(sk)) setTimeout(() => applySkin(id, true), 0);
  else if (id !== 'jarvis') {
    SKIN_PENDING = id;                      /* an installed online skin: wait for the service to send its pack */
    setTimeout(() => { if (SKIN_PENDING) { SKIN_PENDING = null; applySkin('jarvis', true); } }, 6000);
  } else setTimeout(() => applySkin('jarvis', true), 0);
}
/* skins>> */
