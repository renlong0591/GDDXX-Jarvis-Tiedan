'use strict';
/* ---------------- HUD data ---------------- */
/* the helpers 铁蛋系统 hands work to (jarvis/agents.py sends their live state as {type:'agents'}) */
const AGENTS = [
  { id: 'brain', name: 'BRAIN', zh: '大脑', desc: '等待语音服务…', icon: '<path d="M12 5.5l5.6 3.25v6.5L12 18.5l-5.6-3.25v-6.5z" fill="currentColor"></path><path d="M12 9.6l2.1 1.2v2.4L12 14.4l-2.1-1.2v-2.4z" fill="#03080d"></path>', get c() { return `rgb(${SKC.pri})`; } },
  { id: 'jobs', name: 'JOBS', zh: '后台任务', desc: '等待语音服务…', icon: '<path d="M12 5.5l6.5 12H5.5z" fill="currentColor"></path>', get c() { return `rgb(${SKC.acc})`; } },
  { id: 'learn', name: 'LEARNING', zh: '学习', desc: '等待语音服务…', icon: '<rect x="6.5" y="6.5" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.6"></rect><rect x="9" y="9" width="2.6" height="2.6" fill="currentColor"></rect><rect x="12.4" y="9" width="2.6" height="2.6" fill="currentColor"></rect><rect x="9" y="12.4" width="2.6" height="2.6" fill="currentColor"></rect><rect x="12.4" y="12.4" width="2.6" height="2.6" fill="currentColor"></rect>', get c() { return `rgb(${SKC.soft})`; } },
  { id: 'review', name: 'REVIEW', zh: '复盘', desc: '等待语音服务…', icon: '<path d="M12 5l6 7-6 7-6-7z" fill="currentColor"></path>', get c() { return `rgb(${SKC.ink})`; } }
];
const agentBox = $('#agents');
AGENTS.forEach(a => {
  const b = document.createElement('button'); b.type = 'button'; b.className = 'agent'; b.id = 'ag-' + a.id;
  b.style.setProperty('--c', a.c);
  b.innerHTML = `<span class="ring" style="color:${a.c}"><svg viewBox="0 0 24 24">${a.icon}</svg></span><span><span class="name">${a.name}<small>${a.zh}</small></span><span class="desc">${a.desc}</span></span><canvas width="144" height="52"></canvas><span class="dot"></span><span class="bar"><i></i></span>`;
  b.addEventListener('click', () => agentClick(a.id));
  agentBox.appendChild(b);
  a.el = b; a.cv = b.querySelector('canvas'); a.ph = Math.random() * 10; a.desc0 = a.desc;
});
function agentsUpdate(m) {
  (m.items || []).forEach(it => {
    const a = AGENTS.find(x => x.id === it.id); if (!a) return;
    const el = a.el;
    el.classList.toggle('run', it.state === 'run'); el.classList.toggle('warn', it.state === 'warn');
    el.classList.toggle('off', it.state === 'off'); el.classList.toggle('live', it.state === 'run' || it.state === 'warn');
    el.querySelector('.desc').textContent = a.desc0 = it.desc || '';
    el.title = it.desc || '';
    el.querySelector('.bar i').style.width = it.state === 'run' ? Math.round((it.progress != null ? it.progress : 0.5) * 100) + '%' : it.state === 'warn' ? '100%' : '0%';
  });
}
function agentClick(id) {
  if (id === 'brain' && typeof brainOpen === 'function') return brainOpen();
  if (id === 'learn' && typeof brainOpen === 'function') { brainOpen(); try { bwTopView('ab'); liveSend({ type: 'brain_abilities' }); } catch (_) {} return; }
  if (window.SYSCFG && typeof SYSCFG.open === 'function') return SYSCFG.open('panels', id === 'jobs' ? 'agents' : 'report');
  handle(id === 'jobs' ? '后台任务进行得怎么样了？' : '昨天的复盘有什么建议？');
}

/* ---------------- 今日安排 / 工作汇报 (live day plan, click to toggle, quick add) ---------------- */
const toMin = s => { const [h, m] = String(s || '0:0').split(':').map(Number); return (h || 0) * 60 + (m || 0); };
const pad2 = n => String(n).padStart(2, '0');
let done = 0, total = 0;
let SCHED_ITEMS = [];        // raw items from the voice service
let SCHED_NOTE = '';         // work-report note for today
let schedLive = false;
const SCHED_DEMO = [['09:00', '09:30', '团队站会', '项目进展与重点对齐'], ['09:30', '11:00', '方案评审', '铁蛋系统交互方案讨论']];
/* legacy shapes kept for start.js / talk.js (local quick answers): SCHED rows [start, end, title, note, done, hasEnd] */
let SCHED = [], TASKS = [], liveTasks = null;
const hmStr = m => `${pad2(Math.floor(m / 60) % 24)}:${pad2(m % 60)}`;
function schedInfo() {
  const now = new Date().getHours() * 60 + new Date().getMinutes();
  let cur = -1, next = -1;
  SCHED.forEach((s, i) => {
    const st = toMin(s[0]), en = s[1] ? toMin(s[1]) : st + 30;
    if (!s[4] && now >= st && now < en) cur = i;
    if (next < 0 && st > now) next = i;
  });
  return { now, cur, next };
}

function itemInfo(x, now) {
  if (x.done) return { key: 'done', word: '完成', cls: 'ok' };
  if (!x.start) return { key: 'todo', word: '待办', cls: 'new' };
  const endM = x.end ? toMin(x.end) : toMin(x.start) + 30;
  if (now >= endM) return { key: 'overdue', word: '待确认', cls: 'slow' };
  if (now >= toMin(x.start)) return { key: 'doing', word: '进行中', cls: 'go' };
  return { key: 'later', word: x.start, cls: 'new' };
}

function renderReport() {
  const now = new Date().getHours() * 60 + new Date().getMinutes();
  const pct = total ? Math.round(done / total * 100) : 0;
  const gn = $('#gaugeNum'); if (gn) animateNum(gn, pct);
  const arc = $('#gaugeArc'); if (arc) arc.style.strokeDashoffset = (226.2 * (1 - pct / 100)).toFixed(1);
  const dn = $('#doneNum'); if (dn) dn.textContent = done;
  const tn = $('#totalNum'); if (tn) tn.textContent = total;
  const segs = $('#segs'); if (segs) segs.innerHTML = Array.from({ length: 8 }, (_, i) => `<i class="${i < Math.floor(pct / 12.5) ? 'on' : i === Math.floor(pct / 12.5) ? 'half' : ''}"></i>`).join('');
  let doing = 0, overdue = 0, later = 0, todo = 0, next = null;
  SCHED_ITEMS.forEach(x => {
    const c = itemInfo(x, now);
    if (c.key === 'doing') doing++;
    else if (c.key === 'overdue') overdue++;
    else if (c.key === 'later') { later++; if (!next || toMin(x.start) < toMin(next.start)) next = x; }
    else if (c.key === 'todo') todo++;
  });
  const st = $('#rpStats');
  if (st) st.innerHTML = `<span>已完成<b>${done}</b></span><span class="${doing ? 'go' : ''}">进行中<b>${doing}</b></span><span>待开始<b>${later}</b></span><span class="${overdue ? 'slow' : ''}">待确认<b>${overdue}</b></span><span>待办<b>${todo}</b></span>`;
  const nx = $('#rpNext');
  if (nx) nx.innerHTML = next ? `下一项 <b>${escapeHtml(next.start)} ${escapeHtml(next.title || next.title_en || '')}</b>` : (overdue ? `<span style="color:var(--amber)">有 ${overdue} 项已过时间待确认</span>` : (total ? '今日安排已全部完成' : '还没有安排，在下方添加'));
  const tasks = $('#tasks');
  if (tasks) {
    const order = SCHED_ITEMS.filter(x => !x.done).concat(SCHED_ITEMS.filter(x => x.done)).slice(0, 6);
    tasks.innerHTML = order.length ? order.map(x => {
      const c = itemInfo(x, now);
      return `<li class="${c.cls}" data-id="${x.id}" title="点击切换完成 / 未完成"><i></i><span>${escapeHtml(x.title || x.title_en || '')}</span><b style="font-size:12.5px">${escapeHtml(c.word)}</b></li>`;
    }).join('') : '<li class="new"><i></i><span style="color:var(--ink-3)">还没有任务，在今日安排下方添加</span><b></b></li>';
  }
  const nt = $('#rpNote');
  if (nt) { nt.hidden = !SCHED_NOTE; nt.textContent = SCHED_NOTE ? '备注：' + SCHED_NOTE : ''; }
}
function animateNum(el, to) { const from = +el.textContent || 0; const t0 = performance.now(); (function s(now) { const k = Math.min(1, (now - t0) / 1200); el.textContent = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(s); })(t0); }

function renderSched() {
  const box = $('#sched'); if (!box) return;
  const now = new Date().getHours() * 60 + new Date().getMinutes();
  if (!schedLive) {
    box.innerHTML = SCHED_DEMO.map(([a, b, title, note], i) => `<li class="${i === 0 ? 'focus' : ''}"><i></i><span class="t">${a} – ${b}${i === 0 ? '<span class="arr">→</span>' : ''}</span><span><b>${escapeHtml(title)}</b><span>${escapeHtml(note)}</span></span></li>`).join('');
    return;
  }
  const rows = SCHED_ITEMS.map(x => {
    const c = itemInfo(x, now);
    const focus = c.key === 'doing';
    const timeTxt = x.start ? `${x.start}${x.end ? ' – ' + x.end : ''}` : '待办';
    return `<li class="${x.done ? 'past done' : ''}${focus ? ' focus' : ''}" data-id="${x.id}" title="点击切换完成 / 未完成"><i></i><span class="t">${escapeHtml(timeTxt)}${focus ? '<span class="arr">→</span>' : ''}</span><span><b>${escapeHtml(x.title || x.title_en || '')}${x.done ? ' ✓' : ''}</b><span>${escapeHtml(x.note || '')}</span></span></li>`;
  }).join('');
  box.innerHTML = rows || '<li><i></i><span class="t">今天</span><span><b>还没有安排</b><span>在下方输入时间与内容添加，或对铁蛋说</span></span></li>';
}

function toggleSched(id) {
  const it = SCHED_ITEMS.find(x => String(x.id) === String(id)); if (!it) return;
  if (window.liveSend) liveSend({ type: 'syscfg_action', action: 'schedule_done', id: +id, done: !it.done });
}

/* the real day plan from the voice service */
function applySchedule(items, note) {
  schedLive = true;
  SCHED_ITEMS = (items || []).slice();
  SCHED_NOTE = note || '';
  done = SCHED_ITEMS.filter(x => x.done).length;
  total = SCHED_ITEMS.length;
  SCHED = SCHED_ITEMS.filter(x => x.start).map(x => [x.start, x.end || hmStr(toMin(x.start) + 30), x.title || x.title_en || '', x.note || '', !!x.done, !!x.end]);
  TASKS = SCHED_ITEMS.map(x => [x.title || x.title_en || '', x.done ? 100 : 0]);
  liveTasks = SCHED_ITEMS.map(x => x.title || x.title_en || '');
  renderSched(); renderReport();
}

function addSched() {
  const tIn = $('#schedTime'), tiIn = $('#schedTitle');
  if (!tIn || !tiIn) return;
  let start = tIn.value || '', title = tiIn.value.trim();
  const m = title.match(/^(\d{1,2})[:：](\d{2})\s*(.+)$/);      // typed "15:00 客户电话" also works
  if (!start && m) { start = pad2(+m[1]) + ':' + m[2]; title = m[3].trim(); }
  if (!title) { tiIn.focus(); return; }
  if (window.liveSend && liveSend({ type: 'syscfg_action', action: 'schedule_add', items: [{ start, title }] })) {
    tiIn.value = ''; tIn.value = '';
  }
}

/* ---------------- weather: multi-city carousel + city search ---------------- */
let sysLive = false, cpuHot = 0, wxLive = false, tripLive = false;
let WX_LIST = [], WX_IDX = 0, WX_TIMER = null, WX_PAUSE_UNTIL = 0, WX_RESULTS = [], WX_SEARCH_T = null;
/* weather from AMap / Open-Meteo: the icon follows the Chinese weather word */
const WX_ICON = {
  sun: '<svg viewBox="0 0 24 24" fill="none" stroke="#FFC27A" stroke-width="1.4"><circle cx="12" cy="12" r="4" fill="rgba(255,194,122,.25)"></circle><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4"></path></svg>',
  part: '<svg viewBox="0 0 24 24" fill="none" stroke-width="1.4"><circle cx="15" cy="8" r="3" stroke="#FFC27A" fill="rgba(255,194,122,.25)"></circle><path d="M6 19h9a3.5 3.5 0 0 0 0-7 5 5 0 0 0-9.5 1.4A2.9 2.9 0 0 0 6 19z" stroke="currentColor" fill="rgba(220,239,247,.14)"></path></svg>',
  cloud: '<svg viewBox="0 0 24 24" fill="rgba(220,239,247,.14)" stroke="currentColor" stroke-width="1.4"><path d="M7 18h10a4 4 0 0 0 0-8 5.5 5.5 0 0 0-10.6 1.5A3.3 3.3 0 0 0 7 18z"></path></svg>',
  rain: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M7 15h10a4 4 0 0 0 0-8 5.5 5.5 0 0 0-10.6 1.5A3.3 3.3 0 0 0 7 15z" fill="rgba(220,239,247,.14)"></path><path d="M9 18l-1 2.5M13 18l-1 2.5M17 18l-1 2.5" stroke="#7FDBFF"></path></svg>',
  snow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M7 15h10a4 4 0 0 0 0-8 5.5 5.5 0 0 0-10.6 1.5A3.3 3.3 0 0 0 7 15z" fill="rgba(220,239,247,.14)"></path><path d="M9 19h.01M13 20h.01M17 19h.01" stroke-width="2.4" stroke-linecap="round"></path></svg>',
  fog: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M4 9h16M6 13h12M4 17h16"></path></svg>'
};
const wxKind = w => /雪/.test(w) ? 'snow' : /雨/.test(w) ? 'rain' : /雾|霾|沙|尘/.test(w) ? 'fog' : /晴/.test(w) ? (/云/.test(w) ? 'part' : 'sun') : /少云|多云/.test(w) ? 'part' : 'cloud';

function wxEmpty(text) {
  window.__wxLast = null;
  const big = $('#pWeather .wx-big');
  if (big) {
    big.querySelector('b').firstChild.textContent = '--';
    big.querySelector('svg').outerHTML = WX_ICON.cloud.replace('<svg ', '<svg aria-hidden="true" ');
  }
  const now = $('#pWeather .wx-now > span'); if (now) now.textContent = '待获取';
  const meta = $('#pWeather .wx-now .meta'); if (meta) meta.innerHTML = `<span>${escapeHtml(text || '未设置城市')}</span><span>在控制台 → 天气与位置 设置</span>`;
  const days = $('#pWeather .wx-days'); if (days) for (const d of days.children) { const b = d.querySelector('b'); if (b) b.textContent = '--°/--°'; }
}

function wxPills() {
  const box = $('#wxCities'); if (!box) return;
  box.innerHTML = WX_LIST.map((w, i) => {
    const name = w.query || w.city || '城市';
    const tip = w.error ? `${name}：获取失败` : `${name}${w.is_default ? '（默认城市）' : ''} · 点击设为默认并暂停滚动`;
    return `<button type="button" role="tab" data-wxi="${i}" aria-selected="${i === WX_IDX}" class="${i === WX_IDX ? 'on' : ''}" title="${escapeHtml(tip)}">${escapeHtml(name.replace(/市$/, ''))}${w.is_default ? ' ★' : ''}</button>`;
  }).join('');
}

function wxPaint(i) {
  const w = WX_LIST[i]; if (!w) { wxEmpty('未设置城市'); return; }
  WX_IDX = i;
  wxPills();
  const big = $('#pWeather .wx-big');
  if (!big) return;
  if (w.error || w.temp == null) {
    big.querySelector('b').firstChild.textContent = '--';
    big.querySelector('svg').outerHTML = WX_ICON.cloud.replace('<svg ', '<svg aria-hidden="true" ');
    const now = $('#pWeather .wx-now > span'); if (now) now.textContent = '获取失败';
    const meta = $('#pWeather .wx-now .meta'); if (meta) meta.innerHTML = `<span>${escapeHtml(w.query || w.city || '')}</span><span>${escapeHtml(w.error || '稍后重试')}</span>`;
    const days = $('#pWeather .wx-days'); if (days) for (const d of days.children) { const b = d.querySelector('b'); if (b) b.textContent = '--°/--°'; }
    return;
  }
  window.__wxLast = w;
  big.querySelector('b').firstChild.textContent = w.temp;
  big.querySelector('svg').outerHTML = WX_ICON[wxKind(w.now)].replace('<svg ', '<svg aria-hidden="true" ');
  const now = $('#pWeather .wx-now > span'); if (now) now.textContent = w.now;
  const meta = $('#pWeather .wx-now .meta'); if (meta) meta.innerHTML = `<span>${escapeHtml((w.city || '').replace(/市$/, ''))}</span><span>湿度 ${escapeHtml(String(w.humidity))}%</span>`;
  const label = ['今天', '明天'], days = $('#pWeather .wx-days').children;
  (w.days || []).slice(0, 3).forEach((d, j) => {
    if (!days[j]) return;
    const wk = WD[+d.week % 7];
    days[j].innerHTML = `${label[j] || wk}${WX_ICON[wxKind(d.day)]}<b>${escapeHtml(String(d.low))}°/${escapeHtml(String(d.high))}°</b>`;
  });
}

function wxStartTimer() {
  if (WX_TIMER) clearInterval(WX_TIMER);
  WX_TIMER = setInterval(() => {
    if (WX_LIST.length < 2 || Date.now() < WX_PAUSE_UNTIL || document.body.classList.contains('dormant')) return;
    wxPaint((WX_IDX + 1) % WX_LIST.length);
  }, 6000);
}

function wxUpdate(m) {
  wxLive = true;
  const list = (m && Array.isArray(m.cities)) ? m.cities.slice() : [];
  if (m && m.empty && !list.length) { WX_LIST = []; wxPills(); wxEmpty(m.error || '未设置城市'); return; }
  if (list.length) {
    const cur = WX_LIST[WX_IDX];
    const curName = cur ? (cur.query || cur.city) : '';
    WX_LIST = list;
    let idx = curName ? list.findIndex(w => (w.query || w.city) === curName) : -1;
    if (idx < 0) idx = list.findIndex(w => w.is_default);
    if (idx < 0) idx = 0;
    wxPaint(idx);
  } else {
    WX_LIST = [m];
    wxPaint(0);
  }
  wxStartTimer();
}

function wxSearchNow() {
  const inp = $('#wxSearch'), box = $('#wxResults');
  if (!inp || !box) return;
  const q = inp.value.trim();
  if (!q) { box.hidden = true; return; }
  box.hidden = false; box.innerHTML = '<span class="empty">正在搜索城市…</span>';
  if (!window.liveSend || !liveSend({ type: 'syscfg_action', action: 'wx_search', q })) {
    box.innerHTML = '<span class="empty">语音服务未连接</span>';
  }
}
window.wxSearchResults = (results, q) => {
  const box = $('#wxResults'); if (!box) return;
  WX_RESULTS = results || [];
  if (!WX_RESULTS.length) {
    box.innerHTML = `<span class="empty">没有找到「${escapeHtml(q || '')}」，换个说法试试（如 厦门 / New York）</span>`;
    box.hidden = false; return;
  }
  box.innerHTML = WX_RESULTS.map((r, i) => `<button type="button" data-i="${i}">${escapeHtml(r.label || r.name)}</button>`).join('');
  box.hidden = false;
};

/* wiring: schedule / report clicks and the quick-add box */
(() => {
  const sched = $('#sched');
  if (sched) sched.addEventListener('click', e => { const li = e.target.closest('li[data-id]'); if (li) toggleSched(li.dataset.id); });
  const tasks = $('#tasks');
  if (tasks) tasks.addEventListener('click', e => { const li = e.target.closest('li[data-id]'); if (li) toggleSched(li.dataset.id); });
  const addBtn = $('#schedAdd'), titleIn = $('#schedTitle');
  if (addBtn) addBtn.addEventListener('click', addSched);
  if (titleIn) titleIn.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addSched(); } });
})();

/* wiring: weather pills, carousel pause on hover, city search */
(() => {
  const panel = $('#pWeather'), pills = $('#wxCities');
  if (pills) pills.addEventListener('click', e => {
    const b = e.target.closest('button[data-wxi]'); if (!b) return;
    const i = +b.dataset.wxi; const w = WX_LIST[i]; if (!w) return;
    WX_PAUSE_UNTIL = Date.now() + 30000;
    wxPaint(i);
    const name = w.query || w.city;
    if (name && window.liveSend) liveSend({ type: 'syscfg_action', action: 'wx_set_default', name });
  });
  if (panel) {
    panel.addEventListener('mouseenter', () => { WX_PAUSE_UNTIL = Date.now() + 60000; });
    panel.addEventListener('mouseleave', () => { WX_PAUSE_UNTIL = 0; });
  }
  const inp = $('#wxSearch'), box = $('#wxResults');
  if (inp) {
    inp.addEventListener('input', () => {
      clearTimeout(WX_SEARCH_T);
      const q = inp.value.trim();
      if (!q) { if (box) box.hidden = true; return; }
      WX_SEARCH_T = setTimeout(wxSearchNow, 450);
    });
    inp.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); clearTimeout(WX_SEARCH_T); wxSearchNow(); }
      else if (e.key === 'Escape' && box) box.hidden = true;
    });
  }
  const sb = $('#wxSearchBtn'); if (sb) sb.addEventListener('click', () => { clearTimeout(WX_SEARCH_T); wxSearchNow(); });
  if (box) {
    box.addEventListener('mousedown', e => e.preventDefault());     // keep focus until the pick is handled
    box.addEventListener('click', e => {
      const b = e.target.closest('button[data-i]'); if (!b) return;
      const r = WX_RESULTS[+b.dataset.i]; if (!r) return;
      const name = r.name || r.label;
      box.hidden = true; if (inp) inp.value = '';
      WX_PAUSE_UNTIL = 0;
      if (window.liveSend) liveSend({ type: 'syscfg_action', action: 'wx_add_city', name, default: true });
    });
  }
})();

renderSched();
renderReport();

/* ---------------- 新闻简报 · 时事新闻流水 (auto-scroll ticker; click a headline to have it read aloud) ---------------- */
let NEWS_ITEMS = [], NEWS_POS = 0, NEWS_PAUSED = false, NEWS_T = null;
function newsRender(m) {
  const ul = $('#newsFeed'); if (!ul) return;
  NEWS_ITEMS = (m && Array.isArray(m.items)) ? m.items.slice() : [];
  const at = $('#newsAt');
  if (at) at.textContent = '实时时事' + (m && m.at ? ' · 更新 ' + m.at : '') + ' · 中国新闻网';
  if (!NEWS_ITEMS.length) { ul.innerHTML = '<li class="news-empty">暂时没有取到新闻，稍后自动刷新</li>'; return; }
  ul.innerHTML = NEWS_ITEMS.map((it, i) => `<li data-ni="${i}" class="${i < 2 ? 'hot' : ''}" title="点击让铁蛋详细讲这条新闻"><span class="nt">${String(i + 1).padStart(2, '0')}</span><span class="nx">${escapeHtml(it.title || '')}</span><span class="ns">${escapeHtml((it.source || '').replace('中国新闻网 ', ''))}</span></li>`).join('');
  NEWS_POS = 0; ul.style.transform = 'translateY(0)';
}
function newsStep() {
  const ul = $('#newsFeed'), wrap = ul && ul.closest('.news-wrap');
  if (!ul || !wrap || NEWS_PAUSED || document.body.classList.contains('dormant') || NEWS_ITEMS.length < 3) return;
  const li = ul.querySelector('li'); if (!li) return;
  const rowH = li.getBoundingClientRect().height || 40;
  const visible = Math.max(1, Math.floor(wrap.clientHeight / rowH));
  const maxStep = Math.max(0, NEWS_ITEMS.length - visible);
  NEWS_POS = NEWS_POS >= maxStep ? 0 : NEWS_POS + 1;
  ul.style.transform = `translateY(-${NEWS_POS * rowH}px)`;
}
function newsStart() {
  if (NEWS_T) clearInterval(NEWS_T);
  NEWS_T = setInterval(newsStep, 3600);
}
window.newsFeedUpdate = newsRender;
(() => {
  const panel = $('#pNews'), ul = $('#newsFeed');
  if (panel) {
    panel.addEventListener('mouseenter', () => { NEWS_PAUSED = true; });
    panel.addEventListener('mouseleave', () => { NEWS_PAUSED = false; });
  }
  if (ul) ul.addEventListener('click', e => {
    const li = e.target.closest('li[data-ni]'); if (!li) return;
    const it = NEWS_ITEMS[+li.dataset.ni]; if (!it) return;
    if (window.liveSend) liveSend({ type: 'news_read', url: it.url || '', title: it.title || '' });
  });
  const rb = $('#newsRefresh');
  if (rb) rb.addEventListener('click', e => {
    e.stopPropagation();
    if (window.liveSend) liveSend({ type: 'syscfg_action', action: 'refresh_news' });
    const at = $('#newsAt'); if (at) at.textContent = '正在刷新新闻…';
  });
})();
newsStart();

/* gear buttons on the HUD panels: each opens the console at the matching page */
(() => {
  const defs = [
    ['pAgents', 'panels', 'agents', 'Agent 调度设置'],
    ['pReport', 'panels', 'report', '工作汇报设置'],
    ['pWeather', 'weather', '', '天气与位置设置'],
    ['pSched', 'panels', 'schedule', '今日安排设置'],
  ];
  const svg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3.1"></circle><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1.11-1.56 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.56-1.11 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34h.08a1.7 1.7 0 0 0 1.03-1.56V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1.03 1.56 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87v.08a1.7 1.7 0 0 0 1.56 1.03H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.56 1.03z"></path></svg>';
  defs.forEach(([id, tabName, focus, title]) => {
    const h = document.querySelector('#' + id + ' h2');
    if (!h || h.querySelector('.pgear')) return;
    const plus = h.querySelector('.plus'); if (plus) plus.remove();
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'pgear'; b.title = title; b.setAttribute('aria-label', title);
    b.innerHTML = svg;
    b.addEventListener('click', e => {
      e.stopPropagation();
      if (window.SYSCFG && window.SYSCFG.open) window.SYSCFG.open(tabName, focus || '');
    });
    h.appendChild(b);
  });
})();
