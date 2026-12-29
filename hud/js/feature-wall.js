'use strict';
/* 功能卡片 · FEATURE CARDS: a full-screen card wall in the same visual language as 地球此刻 (earthwatch.js).
   One click opens any 铁蛋系统 feature (3D holograms, live demos, tools, panels) — no voice needed.
   Opened by the 功能卡片 button (#cardsBtn) or fwOpen(); ESC / 返回 closes it. */
(() => {
  const GROUPS = [
    {
      zh: '3D 全息', en: 'HOLOGRAMS', items: [
        { id: 'hololib', t: '3D 拆解库', en: 'HOLOGRAPHIC LIBRARY', d: '浏览全部拆解资产：内置模型 + 自建 ~/.jarvis/holo' },
        { id: 'holo:aircraft-turbofan', t: '航空发动机', en: 'TURBOFAN · 12 PARTS', d: '大涵道比涡扇 · 12 个部件，可拆解查看' },
        { id: 'holo:car-engine', t: '汽车发动机', en: 'TURBO I4 · 12 PARTS', d: '直列四缸涡轮增压 · 12 个部件' },
        { id: 'holo:electric-motor', t: '电动机', en: 'PMSM · 9 PARTS', d: '永磁同步电机 · 9 个部件' },
        { id: 'holo:gas-turbine', t: '燃气轮机', en: 'GAS TURBINE · 10 PARTS', d: '重型发电燃气轮机 · 10 个部件' },
        { id: 'holo:gearbox', t: '变速箱', en: '6-SPEED MANUAL · 9 PARTS', d: '六速手动变速箱 · 9 个部件' },
        { id: 'holo:raptor-engine', t: 'RAPTOR 2', en: 'FULL-FLOW STAGED', d: '全流量分级燃烧发动机 · 11 个部件' },
        { id: 'holo:centrifugal-pump', t: '离心泵', en: 'CENTRIFUGAL PUMP · 8 PARTS', d: '叶轮与蜗壳剖视 · 8 个部件' },
      ],
    },
    {
      zh: '3D 演示', en: 'LIVE DEMOS', items: [
        { id: 'earth', t: '地球此刻', en: 'EARTH · NOW', d: '实时地球与六张实时卡片：航班、卫星、地震、台风、新闻、火箭发射' },
        { id: 'starship', t: 'Starship 发射回收', en: 'STARSHIP V3', d: '从点火起飞到回收的全流程全息演示' },
        { id: 'roadster', t: 'Roadster 悬停', en: 'ROADSTER', d: '冷气推进悬停与反推着陆演示' },
        { id: 'optimus', t: 'Optimus 行走', en: 'OPTIMUS', d: '人形机器人行走全息演示' },
        { id: 'em', t: '流浪地球计划', en: 'EARTH MIGRATION', d: '大型行星发动机演示 · 约 36 MB，未下载时会提示下载' },
      ],
    },
    {
      zh: '数据与工具', en: 'DATA & TOOLS', items: [
        { id: 'brain', t: 'BRAIN 大脑窗口', en: 'LOCAL LLM WORKSPACE', d: '本地大模型对话、工具调用、图片与深度任务' },
        { id: 'abilities', t: '技能与能力清单', en: 'SKILLS & ABILITIES', d: '已装技能、试用中技能、学习清单，可安装 / 回滚' },
        { id: 'creator', t: '创作汇报', en: 'CREATOR REPORT', d: '识别桌面截图中的后台数据并生成创作汇报' },
      ],
    },
    {
      zh: '面板与自动化', en: 'PANELS & AUTOMATION', items: [
        { id: 'schedule', t: '今日安排', en: 'SCHEDULE', d: '定位到左侧「今日安排」面板' },
        { id: 'report', t: '工作汇报', en: 'WORK REPORT', d: '定位到左侧「工作汇报」面板' },
        { id: 'hand', t: '手势识别', en: 'GESTURE CONTROL', d: '打开 / 关闭摄像头手势控制' },
        { id: 'listen', t: '暂停 / 恢复聆听', en: 'MIC TOGGLE', d: '暂停或恢复语音唤醒与聆听（快捷键 M）' },
      ],
    },
  ];

  /* ---- styles (same tokens / glass cards / corner brackets as #ew) ---- */
  const css = document.createElement('style');
  css.textContent = `
#fw{position:fixed;inset:0;z-index:8;display:flex;flex-direction:column;padding:108px max(28px,3vw) 26px;
  background:radial-gradient(ellipse 78% 68% at 50% 44%,rgba(14,38,56,.93),rgba(4,11,18,.965) 72%);
  -webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px);
  opacity:0;pointer-events:none;visibility:hidden;transition:opacity .4s,visibility 0s linear .4s;
  font-family:var(--f-cn);color:rgb(var(--sk-ink,220,239,247))}
#fw.on{opacity:1;pointer-events:auto;visibility:visible;transition:opacity .4s}
#fw .fw-bg{position:absolute;inset:0;pointer-events:none;opacity:.5;
  background-image:linear-gradient(rgba(var(--sk-pri),.05) 1px,transparent 1px),linear-gradient(90deg,rgba(var(--sk-pri),.05) 1px,transparent 1px);
  background-size:64px 64px;-webkit-mask-image:radial-gradient(ellipse 72% 68% at 50% 50%,#000 30%,transparent 80%);mask-image:radial-gradient(ellipse 72% 68% at 50% 50%,#000 30%,transparent 80%)}
#fw .fw-head{position:relative;text-align:center;flex:none;margin-bottom:6px}
#fw .fw-head b{display:block;font:500 15px/1 var(--f-latin);letter-spacing:7px;color:rgba(var(--sk-pri),.9);text-shadow:0 0 14px rgba(var(--sk-pri),.4)}
#fw .fw-head span{display:block;margin-top:8px;font:300 11px/1 var(--f-latin);letter-spacing:2px;color:rgba(var(--sk-ink),.55)}
#fw .fw-close{position:absolute;right:0;top:0;display:flex;align-items:center;gap:8px;padding:7px 15px 7px 13px;border:1px solid rgba(var(--sk-pri),.45);border-radius:20px;
  background:rgba(var(--sk-pnl),.72);color:rgb(var(--sk-ink));font:13px/1 var(--f-cn);letter-spacing:1px;cursor:pointer;transition:border-color .2s,box-shadow .2s}
#fw .fw-close:hover{border-color:rgb(var(--sk-pri));box-shadow:0 0 14px rgba(var(--sk-pri),.25)}
#fw .fw-close small{font:400 9.5px/1 var(--f-latin);letter-spacing:2px;color:rgb(var(--sk-pri))}
#fw .fw-body{position:relative;flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;scrollbar-width:thin;scrollbar-color:rgba(var(--sk-pri),.35) transparent;
  -webkit-mask-image:linear-gradient(180deg,transparent 0,#000 12px,#000 calc(100% - 16px),transparent);mask-image:linear-gradient(180deg,transparent 0,#000 12px,#000 calc(100% - 16px),transparent)}
#fw .fw-body::-webkit-scrollbar{width:6px}#fw .fw-body::-webkit-scrollbar-thumb{background:rgba(var(--sk-pri),.3);border-radius:3px}
#fw .fw-sec{display:flex;align-items:baseline;gap:10px;margin:14px 2px 9px;font:500 12px/1 var(--f-cn);letter-spacing:2px;color:rgba(var(--sk-pri),.95)}
#fw .fw-sec:first-child{margin-top:4px}
#fw .fw-sec span{font:400 9.5px/1 var(--f-latin);letter-spacing:2.5px;color:rgba(var(--sk-pri),.55)}
#fw .fw-sec em{flex:1;height:1px;background:linear-gradient(90deg,rgba(var(--sk-pri),.35),transparent);font-style:normal}
#fw .fw-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:11px}
#fw .fw-card{position:relative;display:block;text-align:left;min-height:112px;padding:13px 15px 26px;border:1px solid rgba(var(--sk-pri),.42);border-radius:3px;overflow:hidden;cursor:pointer;
  background:linear-gradient(180deg,rgba(var(--sk-pnl),.64),rgba(var(--sk-pnl),.4));-webkit-backdrop-filter:blur(7px);backdrop-filter:blur(7px);
  box-shadow:0 0 0 1px rgba(var(--sk-pri),.06) inset,0 0 26px rgba(var(--sk-pri),.07);
  color:inherit;font:inherit;
  opacity:0;transform:translateY(16px) scale(.97);
  transition:transform .5s cubic-bezier(.2,.9,.25,1.12),opacity .4s,border-color .25s,box-shadow .25s,background .25s}
#fw.on .fw-card.in{opacity:1;transform:none}
#fw .fw-card::before,#fw .fw-card::after{content:"";position:absolute;width:11px;height:11px;border:1.5px solid rgba(var(--sk-hi),.8);pointer-events:none;z-index:2;transition:border-color .25s}
#fw .fw-card::before{left:-1px;top:-1px;border-right:0;border-bottom:0}
#fw .fw-card::after{right:-1px;bottom:-1px;border-left:0;border-top:0}
#fw .fw-card:hover,#fw .fw-card:focus-visible{outline:none;border-color:rgba(var(--sk-hi),.9);
  box-shadow:0 0 0 1px rgba(var(--sk-pri),.32) inset,0 0 34px rgba(var(--sk-pri),.32);background:linear-gradient(180deg,rgba(var(--sk-pnl),.78),rgba(var(--sk-pnl),.5))}
#fw .fw-card:hover::before,#fw .fw-card:hover::after,#fw .fw-card:focus-visible::before,#fw .fw-card:focus-visible::after{border-color:rgb(var(--sk-hi))}
#fw .fw-card:active{transform:scale(.985)}
#fw .fw-t{display:flex;align-items:center;gap:8px;font-size:clamp(13px,1.05vw,16px);letter-spacing:1px;color:rgb(var(--sk-ink0,232,245,250));text-shadow:0 0 10px rgba(0,0,0,.8);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#fw .fw-t i{flex:none;font-style:normal;font:500 10.5px/1 var(--f-latin);letter-spacing:1px;color:rgba(var(--sk-pri),.9);border:1px solid rgba(var(--sk-pri),.45);padding:3px 5px 2px;border-radius:2px}
#fw .fw-en{font:400 9.5px/1.3 var(--f-latin);letter-spacing:2px;color:rgba(var(--sk-pri),.62);margin-top:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#fw .fw-d{margin-top:8px;font-size:11.5px;line-height:1.55;color:rgba(var(--sk-ink),.62);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
#fw .fw-go{position:absolute;right:14px;bottom:9px;font:400 10.5px/1 var(--f-cn);letter-spacing:1px;color:rgba(var(--sk-pri),.72);transition:color .25s,transform .25s}
#fw .fw-card:hover .fw-go{color:rgb(var(--sk-hi))}
#fw .fw-hint{flex:none;text-align:center;padding-top:9px;font-size:11.5px;letter-spacing:1px;color:rgba(var(--sk-ink),.42)}
@media (max-width:1180px){#fw .fw-grid{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media (max-width:860px){#fw{padding-top:96px}#fw .fw-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
`;
  document.head.appendChild(css);

  /* ---- DOM ---- */
  const root = document.createElement('div');
  root.id = 'fw'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', '功能卡片'); root.setAttribute('aria-hidden', 'true');
  let seq = 0;
  const bodyHtml = GROUPS.map(g => `
    <div class="fw-sec"><b>${g.zh}</b><span>${g.en}</span><em></em></div>
    <div class="fw-grid">${g.items.map(it => {
      seq += 1;
      const n = String(seq).padStart(2, '0');
      return `<button type="button" class="fw-card" data-id="${it.id}">
        <span class="fw-t"><i>${n}</i>${it.t}</span>
        <span class="fw-en" style="display:block">${it.en}</span>
        <span class="fw-d" style="display:block">${it.d}</span>
        <span class="fw-go">打开 →</span>
      </button>`;
    }).join('')}</div>`).join('');
  root.innerHTML = `<div class="fw-bg"></div>
    <div class="fw-head"><b>功能卡片</b><span>FEATURE CARDS · 点击卡片直接开启 · ESC 返回</span>
      <button type="button" class="fw-close" id="fwClose">返回 <small>ESC</small> ×</button></div>
    <div class="fw-body" id="fwBody">${bodyHtml}</div>
    <div class="fw-hint">也可以直接对铁蛋说出功能名，例如「打开变速箱」「地球此刻」</div>`;
  document.body.appendChild(root);
  const cards = [...root.querySelectorAll('.fw-card')];
  const IS_OPEN = () => root.classList.contains('on');

  /* ---- open / close ---- */
  let opened = 0;
  function open() {
    if (IS_OPEN()) return;
    try { if (window.EW && typeof EW.live === 'function' && EW.live()) EW.hide(); } catch (_) {}
    try { if (window.SHIP && SHIP.state && SHIP.state.on) SHIP.hide(); } catch (_) {}
    try { if (window.RD && RD.state && RD.state.on) RD.hide(); } catch (_) {}
    try { if (window.OP && OP.state && OP.state.on) OP.hide(); } catch (_) {}
    try { if (typeof MACH !== 'undefined' && MACH && MACH.on) machineHide(); } catch (_) {}
    try { dormHold = false; wakeUI(); } catch (_) {}
    opened = Date.now();
    root.classList.add('on'); root.setAttribute('aria-hidden', 'false');
    cards.forEach((el, i) => { el.classList.remove('in'); setTimeout(() => { if (IS_OPEN()) el.classList.add('in'); }, 40 + i * 22); });
  }
  function close() {
    if (!IS_OPEN()) return;
    root.classList.remove('on'); root.setAttribute('aria-hidden', 'true');
    cards.forEach(el => el.classList.remove('in'));
  }

  /* ---- actions (same wiring as the console's 功能卡片 page) ---- */
  function run(id) {
    const send = (o) => { try { return liveSend(o); } catch (_) { return false; } };
    if (id.startsWith('holo:')) { close(); send({ type: 'holo_show', file: id.slice(5) }); return; }
    const demo = { starship: ['shipCommand', { action: 'play' }], roadster: ['roadsterCommand', { action: 'play' }],
      optimus: ['optimusCommand', { action: 'play' }], earth: ['earthCommand', { action: 'show' }] };
    if (demo[id]) {
      const [fn, arg] = demo[id];
      close();
      if (typeof window[fn] === 'function') window[fn](arg);
      return;
    }
    if (id === 'hololib') { close(); if (typeof holoLibOpen === 'function') holoLibOpen(); return; }
    if (id === 'em') { close(); if (typeof emOpen === 'function') emOpen(1); return; }
    if (id === 'creator') { close(); send({ type: 'syscfg_action', action: 'creator_stats' }); return; }
    if (id === 'brain') { close(); if (typeof brainOpen === 'function') brainOpen(); return; }
    if (id === 'abilities') {
      close();
      if (typeof brainOpen === 'function') brainOpen();
      setTimeout(() => { try { if (typeof bwTopView === 'function') bwTopView('ab'); liveSend({ type: 'brain_abilities' }); } catch (_) {} }, 80);
      return;
    }
    if (id === 'schedule') { close(); if (typeof focusPanel === 'function') focusPanel('pSched'); return; }
    if (id === 'report') { close(); if (typeof focusPanel === 'function') focusPanel('pReport'); return; }
    if (id === 'hand') { close(); const c = document.getElementById('handChip'); if (c) c.click(); return; }
    if (id === 'listen') { if (typeof listenToggle === 'function') listenToggle(); return; }
  }

  /* ---- wiring ---- */
  root.addEventListener('click', e => {
    const b = e.target.closest('.fw-card');
    if (b) { run(b.dataset.id); return; }
    if (e.target.closest('#fwClose')) close();
  });
  addEventListener('keydown', e => {
    if (e.key === 'Escape' && IS_OPEN()) { e.preventDefault(); e.stopImmediatePropagation(); close(); }
  }, true);

  window.fwOpen = open;
  window.fwClose = close;
  window.fwToggle = () => (IS_OPEN() ? close() : open());
  window.fwIsOpen = IS_OPEN;
})();
