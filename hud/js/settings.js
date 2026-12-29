/* 「控制台」: 铁蛋系统's complete settings + capability console.
   Opened from the hexagon button, menu > 控制台, the BRAIN panel's 设置 button and the gear
   buttons on the HUD panels. Talks syscfg_* to jarvis/console.py on the voice socket.
   API keys never come back to this page: only "set / not set" and a masked hint. */
(() => {
  const css = `
#syscfgPanel{position:fixed;inset:0;z-index:2001;display:flex;align-items:center;justify-content:center;background:rgba(var(--sk-bg),.74);backdrop-filter:blur(7px);-webkit-backdrop-filter:blur(7px)}
#syscfgPanel[hidden]{display:none}
#syscfgPanel .box{width:min(980px,calc(100vw - 28px));height:min(780px,calc(100vh - 40px));display:flex;flex-direction:column;background:rgba(var(--sk-pnl),.96);border:1px solid var(--line-2);border-radius:14px;box-shadow:0 0 60px rgba(var(--sk-pri),.14);color:var(--ink);font-family:var(--f-cn);overflow:hidden}
#syscfgPanel header{display:flex;align-items:baseline;gap:10px;padding:16px 22px 8px;flex:none}
#syscfgPanel h2{margin:0;font-weight:400;font-size:18px;letter-spacing:.12em}
#syscfgPanel h2 small{font-family:var(--f-latin);font-size:10px;letter-spacing:.26em;color:rgb(var(--sk-pri));margin-left:10px}
#syscfgPanel .ver{font:11px var(--f-latin);color:var(--ink-3)}
#syscfgPanel .xbtn{margin-left:auto;background:transparent;border:1px solid var(--line-2);color:var(--ink-2);border-radius:8px;padding:5px 12px;font:12px var(--f-cn);cursor:pointer}
#syscfgPanel .xbtn:hover{color:var(--ink);border-color:rgb(var(--sk-pri))}
#syscfgPanel .sl{padding:0 22px 10px;font-size:12px;color:var(--ink-2);display:flex;gap:6px 16px;flex-wrap:wrap;flex:none}
#syscfgPanel .sl span{display:inline-flex;gap:6px;align-items:baseline}
#syscfgPanel .sl b{font-weight:500;color:var(--ink)}
#syscfgPanel .sl .on{color:var(--ok)} #syscfgPanel .sl .warn{color:var(--amber)}
#syscfgPanel nav{display:flex;gap:2px;padding:0 22px;border-bottom:1px solid var(--line-2);overflow:auto;flex:none}
#syscfgPanel nav button{background:transparent;border:none;border-bottom:2px solid transparent;color:var(--ink-2);padding:9px 12px;font:13px var(--f-cn);cursor:pointer;white-space:nowrap;letter-spacing:.04em}
#syscfgPanel nav button[aria-selected="true"]{color:rgb(var(--sk-hi));border-bottom-color:rgb(var(--sk-pri))}
#syscfgPanel .cf-body{flex:1;overflow:auto;padding:16px 22px 10px;min-height:0}
#syscfgPanel footer{flex:none;display:flex;align-items:center;gap:12px;padding:10px 22px;border-top:1px solid var(--line-2);background:rgba(var(--sk-bg),.35)}
#syscfgPanel .result{flex:1;min-height:18px;font-size:12.5px;line-height:1.5;color:var(--ink-2)}
#syscfgPanel .result .ok{color:var(--ok)} #syscfgPanel .result .bad{color:var(--amber)}
#syscfgPanel .acts{display:flex;gap:8px;flex:none}
#syscfgPanel .acts button{border-radius:8px;padding:7px 16px;font:13px var(--f-cn);cursor:pointer;border:1px solid var(--line-2);background:transparent;color:var(--ink-2)}
#syscfgPanel .acts button:hover{color:var(--ink);border-color:rgb(var(--sk-pri))}
#syscfgPanel .acts .go{border-color:rgb(var(--sk-pri));color:rgb(var(--sk-hi));background:rgba(var(--sk-pri),.16)}
#syscfgPanel h4{margin:16px 0 8px;font-weight:400;font-size:13px;letter-spacing:.1em;color:var(--ink-2);border-top:1px solid var(--line-2);padding-top:10px}
#syscfgPanel h4:first-child{margin-top:0;border-top:none;padding-top:0}
#syscfgPanel .cf-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
#syscfgPanel .cf-tile{border:1px solid var(--line-2);border-radius:10px;padding:9px 11px;background:rgba(var(--sk-bg),.35)}
#syscfgPanel .cf-tile small{display:block;font-size:10px;letter-spacing:.08em;color:var(--ink-3);margin-bottom:3px}
#syscfgPanel .cf-tile b{display:block;font-weight:500;font-size:13px;color:var(--ink);word-break:break-word}
#syscfgPanel .cf-tile span{display:block;font-size:11.5px;color:var(--ink-2);margin-top:2px;word-break:break-word}
#syscfgPanel .cf-tile em{font-style:normal;color:var(--amber)}
#syscfgPanel .cf-tile span.warn{color:var(--amber)}
#syscfgPanel .cf-acts{display:flex;flex-wrap:wrap;gap:7px;margin-top:10px}
#syscfgPanel .cf-btn{background:rgba(var(--sk-pri),.10);border:1px solid rgba(var(--sk-pri),.35);color:var(--ink);border-radius:8px;padding:6px 12px;font:12px var(--f-cn);cursor:pointer}
#syscfgPanel .cf-btn:hover{border-color:rgb(var(--sk-pri));background:rgba(var(--sk-pri),.2)}
#syscfgPanel .cf-btn.ghost{background:transparent;border-color:var(--line-2);color:var(--ink-2)}
#syscfgPanel .cf-row{display:grid;grid-template-columns:190px 1fr;gap:4px 12px;align-items:center;margin:8px 0;font-size:12.5px;color:var(--ink-2)}
#syscfgPanel .cf-row>span{color:var(--ink-3);letter-spacing:.03em}
#syscfgPanel .cf-row em{grid-column:2;font-style:normal;font-size:11px;color:var(--ink-3)}
#syscfgPanel .cf-row input[type=text],#syscfgPanel .cf-row input[type=password],#syscfgPanel .cf-row input:not([type]),#syscfgPanel .cf-row select,#syscfgPanel .cf-cmd input{width:100%;box-sizing:border-box;background:rgba(var(--sk-bg),.55);border:1px solid var(--line-2);border-radius:8px;color:var(--ink);padding:7px 10px;font:13px var(--f-latin)}
#syscfgPanel input:focus,#syscfgPanel select:focus{outline:none;border-color:rgb(var(--sk-pri))}
#syscfgPanel .cf-check{display:flex;align-items:center;gap:7px;font-size:12.5px;color:var(--ink-2);margin-top:6px}
#syscfgPanel .cf-check input{accent-color:rgb(var(--sk-pri));width:15px;height:15px}
#syscfgPanel .cf-note{margin:10px 0 0;font-size:11.5px;line-height:1.6;color:var(--ink-3)}
#syscfgPanel .cf-wx{border:1px solid var(--line-2);border-radius:10px;padding:10px 14px;margin-bottom:10px;background:rgba(var(--sk-bg),.35);display:flex;gap:14px;align-items:baseline;flex-wrap:wrap}
#syscfgPanel .cf-wx b{font-size:16px;font-weight:500}
#syscfgPanel .cf-wx span{font-size:12.5px;color:var(--ink-2)}
#syscfgPanel .cf-wx small{font-size:11px;color:var(--ink-3);margin-left:auto}
#syscfgPanel .cf-wx.empty b{color:var(--amber)}
#syscfgPanel .cf-wx-days{display:flex;gap:10px;margin-top:6px;width:100%;font-size:11.5px;color:var(--ink-2);flex-wrap:wrap}
#syscfgPanel .cf-plugin{border:1px solid var(--line-2);border-radius:10px;padding:10px 14px;margin-bottom:9px;background:rgba(var(--sk-bg),.28)}
#syscfgPanel .cf-plugin.off{opacity:.62}
#syscfgPanel .cf-phead{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
#syscfgPanel .cf-phead b{font-weight:500;font-size:13.5px;color:var(--ink)}
#syscfgPanel .cf-phead small{display:block;font-size:10.5px;color:var(--ink-3);letter-spacing:.05em}
#syscfgPanel .cf-sw{position:relative;width:34px;height:18px;flex:none;display:inline-block}
#syscfgPanel .cf-sw input{position:absolute;opacity:0;inset:0;margin:0;cursor:pointer}
#syscfgPanel .cf-sw i{position:absolute;inset:0;border-radius:999px;background:rgba(120,140,150,.35);transition:background .15s}
#syscfgPanel .cf-sw i::after{content:"";position:absolute;left:2px;top:2px;width:14px;height:14px;border-radius:50%;background:#dceff7;transition:transform .15s}
#syscfgPanel .cf-sw input:checked+i{background:rgba(var(--sk-pri),.75)}
#syscfgPanel .cf-sw input:checked+i::after{transform:translateX(16px)}
#syscfgPanel .cf-mini{margin-left:auto;background:transparent;border:1px solid rgba(var(--sk-pri),.35);color:rgb(var(--sk-hi));border-radius:999px;padding:4px 10px;font:11px var(--f-cn);cursor:pointer}
#syscfgPanel .cf-plugin p{margin:7px 0 0;font-size:12px;line-height:1.55;color:var(--ink-2)}
#syscfgPanel .cf-tools{display:flex;flex-wrap:wrap;gap:5px;margin-top:7px}
#syscfgPanel .cf-tools i{font-style:normal;font:10.5px var(--f-latin);color:rgb(var(--sk-hi));border:1px solid rgba(var(--sk-pri),.3);border-radius:5px;padding:2px 6px;background:rgba(var(--sk-pri),.07)}
#syscfgPanel .cf-tools i.none{color:var(--ink-3);border-color:var(--line-2);background:none}
#syscfgPanel .cf-stat{display:flex;flex-wrap:wrap;gap:4px 14px;margin-top:7px;font-size:11.5px;color:var(--ink-2)}
#syscfgPanel .cf-stat span{display:inline-flex;gap:5px}
#syscfgPanel .cf-stat em{font-style:normal;color:var(--ink-3)}
#syscfgPanel .cf-cfg{margin-top:8px;border-top:1px dashed var(--line-2);padding-top:4px}
#syscfgPanel .cf-cfg .cf-row{grid-template-columns:190px 1fr}
#syscfgPanel .cf-group{margin-bottom:14px}
#syscfgPanel .cf-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(215px,1fr));gap:8px}
#syscfgPanel .cf-card{display:flex;flex-direction:column;gap:4px;text-align:left;border:1px solid var(--line-2);border-radius:10px;padding:9px 11px;background:rgba(var(--sk-bg),.35);color:var(--ink);cursor:pointer;font-family:var(--f-cn)}
#syscfgPanel .cf-card:hover{border-color:rgb(var(--sk-pri));background:rgba(var(--sk-pri),.1)}
#syscfgPanel .cf-card b{font-weight:500;font-size:13px}
#syscfgPanel .cf-card span{font-size:11px;color:var(--ink-3);line-height:1.45}
#syscfgPanel .cf-grid2{display:grid;grid-template-columns:1fr 1fr;gap:8px}
#syscfgPanel .cf-bi{border:1px solid var(--line-2);border-radius:10px;padding:9px 12px;background:rgba(var(--sk-bg),.25)}
#syscfgPanel .cf-bi b{font-weight:500;font-size:13px}
#syscfgPanel .cf-bi small{display:block;font-size:10.5px;color:var(--ink-3);margin:1px 0 4px}
#syscfgPanel .cf-bi p{margin:0 0 5px;font-size:11.5px;line-height:1.5;color:var(--ink-2)}
#syscfgPanel .cf-list{margin:6px 0 0;padding:0;list-style:none}
#syscfgPanel .cf-list li{display:flex;gap:8px;align-items:baseline;font-size:12.5px;color:var(--ink-2);padding:4px 0;border-bottom:1px dashed var(--line-2)}
#syscfgPanel .cf-list li b{font-weight:500;color:var(--ink)}
#syscfgPanel .cf-list li em{font-style:normal;color:var(--ink-3);margin-left:auto;font-size:11px}
#syscfgPanel .cf-list li.done b{text-decoration:line-through;color:var(--ink-3)}
#syscfgPanel .cf-list li .cf-rowacts{margin-left:auto;display:flex;gap:5px;flex:none}
#syscfgPanel .cf-list li .cf-rowacts .cf-mini{margin-left:0}
#syscfgPanel .cf-sysline{margin-top:10px;font-size:12px;color:var(--ink-2);display:flex;flex-wrap:wrap;gap:4px 14px}
#syscfgPanel .cf-sysline b{font-weight:500;color:var(--ink)}
#syscfgPanel .cf-badge{font-size:10.5px;color:var(--ink-3);border:1px solid var(--line-2);border-radius:5px;padding:1px 6px}
#syscfgPanel .cf-skill{border:1px solid var(--line-2);border-radius:10px;padding:8px 12px;margin-bottom:7px;background:rgba(var(--sk-bg),.25)}
#syscfgPanel .cf-skill b{font-weight:500;font-size:13px}
#syscfgPanel .cf-skill small{font:10.5px var(--f-latin);color:var(--ink-3);margin-left:8px}
#syscfgPanel .cf-skill p{margin:4px 0 6px;font-size:12px;color:var(--ink-2);line-height:1.5}
#syscfgPanel .cf-cmd{display:flex;gap:8px;margin-top:8px}
#syscfgPanel .cf-cmd input{flex:1}
#syscfgPanel .cf-toast{font-size:11.5px;color:var(--amber);margin-top:6px}
#syscfgPanel .cf-paths{font:11.5px var(--f-latin);color:var(--ink-2);line-height:1.9;word-break:break-all}
#syscfgPanel .cf-paths b{color:var(--ink-3);font-weight:400;display:inline-block;min-width:92px}
#syscfgPanel .cf-about{font-size:12.5px;line-height:1.75;color:var(--ink-2)}
#syscfgPanel .cf-about code{font-family:var(--f-latin);font-size:11.5px;color:rgb(var(--sk-hi))}
.pgear{margin-left:auto;background:transparent;border:1px solid transparent;color:var(--ink-3);border-radius:6px;padding:2px 5px;cursor:pointer;display:inline-flex;align-items:center}
.pgear:hover{color:rgb(var(--sk-hi));border-color:rgba(var(--sk-pri),.45);background:rgba(var(--sk-pri),.1)}
.pgear svg{width:13px;height:13px;display:block}
#syscfgPanel .cf-libgroups{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 12px}
#syscfgPanel .cf-libg h5{margin:8px 0 3px;font-weight:500;font-size:12px;letter-spacing:.08em;color:rgb(var(--sk-hi))}
#syscfgPanel .cf-libcard{border:1px solid var(--line-2);border-radius:10px;padding:9px 12px;margin-bottom:8px;background:rgba(var(--sk-bg),.28)}
#syscfgPanel .cf-libcard.off{opacity:.62}
#syscfgPanel .cf-libcard b{font-weight:500;font-size:13px;color:var(--ink)}
#syscfgPanel .cf-libcard small{display:block;font:10.5px var(--f-latin);color:var(--ink-3);margin-top:1px}
#syscfgPanel .cf-libcard p{margin:5px 0 6px;font-size:12px;line-height:1.5;color:var(--ink-2)}
#syscfgPanel .cf-libinputs{display:flex;flex-wrap:wrap;gap:5px;margin:4px 0 2px}
#syscfgPanel .cf-libinputs input,#syscfgPanel .cf-libinputs select{width:auto;flex:1 1 120px;min-width:96px;background:rgba(var(--sk-bg),.55);border:1px solid var(--line-2);border-radius:7px;color:var(--ink);padding:5px 8px;font:12px var(--f-cn)}
#syscfgPanel .cf-runout{margin:6px 0 0;max-height:150px;overflow:auto;white-space:pre-wrap;word-break:break-word;font:11px/1.5 var(--f-latin);color:var(--ink-2);background:rgba(0,0,0,.25);border:1px solid var(--line-2);border-radius:8px;padding:7px 9px}
#syscfgPanel .cf-libnote{font-size:11px;color:var(--ink-3);margin-top:4px;line-height:1.5}
#syscfgPanel .cf-schedrow{display:grid;grid-template-columns:84px 84px 1.2fr 1fr auto auto;gap:4px;align-items:center;padding:5px 0;border-bottom:1px dashed var(--line-2)}
#syscfgPanel .cf-schedrow input{width:100%;box-sizing:border-box;padding:4px 6px;font-size:12px;background:rgba(var(--sk-bg),.55);border:1px solid var(--line-2);border-radius:6px;color:var(--ink);font-family:var(--f-cn);outline:none}
#syscfgPanel .cf-schedrow input[type=time]{font-family:var(--f-latin);color-scheme:dark}
#syscfgPanel .cf-schedrow .cf-rowacts{display:flex;gap:4px}
#syscfgPanel .cf-schedrow .cf-mini,#syscfgPanel .cf-reporttasks .cf-mini{margin-left:0}
#syscfgPanel .cf-schedadd{display:grid;grid-template-columns:84px 84px 1.2fr 1fr auto;gap:5px;margin-top:8px}
#syscfgPanel .cf-schedadd input{width:100%;box-sizing:border-box;background:rgba(var(--sk-bg),.55);border:1px solid var(--line-2);border-radius:7px;color:var(--ink);padding:6px 8px;font:12px var(--f-cn);outline:none}
#syscfgPanel .cf-schedadd input[type=time]{font-family:var(--f-latin);color-scheme:dark}
#syscfgPanel .cf-rownote{grid-template-columns:190px 1fr;align-items:start}
#syscfgPanel textarea{width:100%;box-sizing:border-box;background:rgba(var(--sk-bg),.55);border:1px solid var(--line-2);border-radius:8px;color:var(--ink);padding:7px 10px;font:12px/1.5 var(--f-cn);resize:vertical;outline:none}
#syscfgPanel textarea:focus{border-color:rgb(var(--sk-pri))}
#syscfgPanel .cf-schedlist li{display:block}
#syscfgPanel .cf-wxcities li{display:flex;gap:8px;align-items:center}
#syscfgPanel .cf-wxcities li b{flex:0 0 auto}
#syscfgPanel .cf-wxcities li .cf-rowacts{margin-left:auto}
#syscfgPanel .cf-wxres{display:flex;flex-wrap:wrap;gap:5px;margin-top:6px}
#syscfgPanel .cf-rowacts .cf-badge.ok{color:var(--ok)} #syscfgPanel .cf-rowacts .cf-badge.slow{color:var(--amber)}
@media (max-width:760px){#syscfgPanel .cf-schedrow{grid-template-columns:1fr 1fr}#syscfgPanel .cf-schedadd{grid-template-columns:1fr 1fr}}
@media (max-width:760px){#syscfgPanel .cf-libgroups{grid-template-columns:1fr}#syscfgPanel .cf-grid{grid-template-columns:1fr 1fr}#syscfgPanel .cf-grid2{grid-template-columns:1fr}#syscfgPanel .cf-row{grid-template-columns:1fr}#syscfgPanel .cf-row em{grid-column:1}}
`;
  const style = document.createElement('style'); style.textContent = css; document.head.appendChild(style);

  const el = document.createElement('div');
  el.id = 'syscfgPanel'; el.hidden = true;
  el.innerHTML = `<div class="box" role="dialog" aria-labelledby="syscfgTitle">
  <header><h2 id="syscfgTitle">控制台<small>CONSOLE · SETTINGS &amp; CAPABILITIES</small></h2><span class="ver" id="cfVer"></span><button type="button" class="xbtn" id="syscfgClose">关闭 ESC</button></header>
  <div class="sl" id="cfStatusLine"></div>
  <nav id="cfTabs" role="tablist" aria-label="控制台分页"></nav>
  <div class="cf-body" id="syscfgBody"></div>
  <footer><div class="result" id="syscfgResult"></div><div class="acts"><button type="button" id="cfRefresh">刷新</button><button type="button" class="go" id="syscfgSave">保存设置</button></div></footer>
</div>`;
  document.body.appendChild(el);

  const $ = s => el.querySelector(s);
  const send = o => (window.liveSend ? window.liveSend(o) : false);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const TABS = [['overview', '总览'], ['library', '技能库'], ['system', '系统参数'], ['weather', '天气与位置'], ['plugins', '插件'], ['cards', '功能卡片'], ['panels', '面板与数据'], ['about', '关于']];
  let ST = null, DRAFT = null, tab = 'overview', focusSel = '', SYSREP = null, MEMS = null, WXRES = null;
  const LIBARGS = {}, LIBRES = {};

  function buildDraft(m) {
    const v = m.values || {};
    const cfg = {};
    (m.plugins || []).forEach(p => (p.config || []).forEach(c => { cfg[c.key] = c.value || ''; }));
    const pl = m.places || {};
    DRAFT = {
      values: { name: v.name || '', wake_word: v.wake_word || '', voice_lang: v.voice_lang || 'en', reply_lang: v.reply_lang || 'en', workspace: v.workspace || '', debug_clips: !!v.debug_clips, allow_barge: v.allow_barge !== false, voice_style: v.voice_style || 'moss', idle_timeout: v.idle_timeout || '120', idle_keep_open: v.idle_keep_open !== false },
      plugins: {},
      cfg,
      weather: { city: (m.weather || {}).city || '', cities: (((m.weather || {}).cities && (m.weather || {}).cities.length) ? (m.weather.cities.slice()) : ((m.weather || {}).city ? [(m.weather || {}).city] : [])) },
      earthCity: (m.earth || {}).city || '',
      places: { home: (pl.home && pl.home.query) || '', work: (pl.work && pl.work.query) || '' },
      amapKey: '', amapClear: false,
    };
    (m.plugins || []).forEach(p => { DRAFT.plugins[p.name] = !!p.on; });
  }

  function show(html, bad) {
    const r = $('#syscfgResult');
    r.innerHTML = html;
    r.classList.toggle('bad', !!bad);
  }

  function statusLine() {
    if (!ST) return '';
    const w = ST.weather || {};
    const live = document.body.dataset.live === '1';
    return `<span>语音服务 <b class="${live ? 'on' : 'warn'}">${live ? '● 已连接' : '○ 未连接'}</b></span>` +
      `<span>唤醒词 <b>${esc((ST.values || {}).wake_word || '')}</b></span>` +
      `<span>模型 <b>${esc((ST.llm || {}).model || '未配置')}</b></span>` +
      `<span>天气城市 <b>${esc(w.city || '未设置')}</b></span>` +
      `<span>版本 <b>${esc(ST.version || '')}</b></span>`;
  }

  function render() {
    el.querySelectorAll('#cfTabs button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
    $('#cfVer').textContent = ST && ST.version ? 'v' + ST.version : '';
    $('#cfStatusLine').innerHTML = statusLine();
    const body = $('#syscfgBody');
    if (!ST) { body.innerHTML = '<p class="cf-note">正在读取设置…</p>'; return; }
    body.innerHTML = ({
      overview: rOverview, library: rLibrary, system: rSystem, weather: rWeather, plugins: rPlugins,
      cards: rCards, panels: rPanels, about: rAbout,
    }[tab] || rOverview)();
    renderPaths();
    if (focusSel) {
      const t = body.querySelector('[data-focus="' + focusSel + '"]');
      if (t) setTimeout(() => { try { t.scrollIntoView({ block: 'start' }); } catch (_) {} }, 60);
      focusSel = '';
    }
  }

  const tile = (label, title, sub, warn) => `<div class="cf-tile"><small>${esc(label)}</small><b>${esc(title)}</b><span class="${warn ? 'warn' : ''}">${esc(sub)}</span></div>`;

  function sysReport() {
    const r = SYSREP;
    if (!r) return '';
    const busy = (r.busiest || []).map(b => `<li><b>${esc(b.app || '')}</b><span>CPU ${b.cpu}% · 内存 ${b.mem}%</span></li>`).join('');
    return `<h4>系统报告</h4><div class="cf-wx"><b>CPU ${r.cpu}%</b><span>内存 ${r.mem}% · 磁盘空闲 ${r.disk_free_gb} GB · 已运行 ${r.uptime_hours} 小时</span></div>` +
      (busy ? `<ul class="cf-list">${busy}</ul>` : '');
  }

  function memSearchHtml() {
    if (!MEMS) return '';
    const found = MEMS.found || [];
    if (!found.length) return `<p class="cf-note">${esc(MEMS.note || '没有找到匹配的记忆')}</p>`;
    const rows = found.map(f => `<li><b>${esc(f.when || '')} ${esc(f.who || f.tool || '')}</b><span>${esc(f.said || f.result || '')}</span></li>`).join('');
    return `<ul class="cf-list">${rows}</ul>` + (MEMS.total_matches > found.length ? `<p class="cf-note">共匹配 ${MEMS.total_matches} 条，显示前 ${found.length} 条。</p>` : '');
  }

  function biAct(name) {
    switch (name) {
      case 'screen': return '<div class="cf-acts"><button type="button" class="cf-btn" data-act="screen" data-mode="awake">唤醒屏幕</button><button type="button" class="cf-btn ghost" data-act="screen" data-mode="standby">进入待机</button></div>';
      case 'sysmon': return '<div class="cf-acts"><button type="button" class="cf-btn" data-act="sysmon_report">生成系统报告</button></div>';
      case 'schedule': return '<div class="cf-acts"><button type="button" class="cf-btn" data-goto="panels" data-focus="schedule">管理今日安排</button></div>';
      case 'memory': return '<div class="cf-acts"><button type="button" class="cf-btn" data-goto="panels" data-focus="memory">打开记忆</button></div>';
      case 'voiceprint': return '<div class="cf-acts"><button type="button" class="cf-btn" data-goto="panels" data-focus="voiceprint">管理声纹</button></div>';
      case 'hologram': return '<div class="cf-acts"><button type="button" class="cf-btn" data-card="hololib">打开 3D 拆解库</button></div>';
      case 'skills': return '<div class="cf-acts"><button type="button" class="cf-btn" data-goto="panels" data-focus="skills">管理技能与学习</button></div>';
      default: return '';
    }
  }

  function pAct(name) {
    switch (name) {
      case 'creator': return '<div class="cf-acts"><button type="button" class="cf-btn" data-card="creator">生成创作汇报（读桌面截图）</button></div>';
      case 'demos': return '<div class="cf-acts"><button type="button" class="cf-btn" data-goto="cards">打开功能卡片（Starship / Roadster / Optimus）</button></div>';
      case 'earth': return '<div class="cf-acts"><button type="button" class="cf-btn" data-card="earth">打开地球此刻</button></div>';
      case 'earth_migration': return '<div class="cf-acts"><button type="button" class="cf-btn" data-card="em">打开流浪地球计划</button></div>';
      default: return '';
    }
  }

  function rOverview() {
    const v = ST.values || {}, w = ST.weather || {}, sk = ST.skills || {}, live = document.body.dataset.live === '1';
    const last = w.last;
    const wx = last ? `${last.now} ${last.temp}°C · ${last.city}` : (w.city ? (w.error || '尚未获取') : '未设置城市');
    const vp = ST.voiceprint || {};
    const vpt = vp.state === 'on' ? `已开启 · 阈值 ${vp.threshold ?? '—'}` : vp.state === 'off' ? '已关闭' : vp.state === 'not enrolled' ? '未录入' : vp.state === 'no model' ? '模型缺失' : (vp.state || '—');
    const sm = ST.sysmon;
    const fmtB = n => n >= 1e6 ? (n / 1e6).toFixed(1) + ' MB/s' : n >= 1e3 ? Math.round(n / 1e3) + ' KB/s' : Math.round(n || 0) + ' B/s';
    const sysline = sm ? `<div class="cf-sysline"><span>SYSTEM</span><span>CPU <b>${sm.cpu}%</b></span><span>内存 <b>${sm.mem}%</b></span><span>磁盘空闲 <b>${sm.disk_free}%</b></span><span>网络 ↓<b>${fmtB(sm.down)}</b> ↑<b>${fmtB(sm.up)}</b></span>${sm.battery != null ? `<span>电量 <b>${sm.battery}%${sm.charging ? ' · 充电中' : ''}</b></span>` : ''}</div>` : '';
    return `<section data-focus="overview">` +
      `<div class="cf-grid">` +
      tile('语音服务', live ? '已连接' : '未连接', live ? 'ws://127.0.0.1:8765' : '等待语音服务启动', !live) +
      tile('本地大模型', (ST.llm || {}).configured ? ((ST.llm || {}).model || '已配置') : '未配置', (ST.llm || {}).configured ? 'OpenAI 兼容接口' : '点 BRAIN 设置接入', !(ST.llm || {}).configured) +
      tile('唤醒词', v.wake_word || '—', `语音 ${v.voice_lang || 'en'} · 回复 ${v.reply_lang || 'en'}`) +
      tile('天气', w.city || '未设置', wx, !last) +
      tile('技能', `${sk.installed || 0} 已装`, `试用 ${sk.trial || 0} · 学习 ${sk.learning || 0}`) +
      tile('今日安排', `${(ST.schedule || {}).done || 0} / ${(ST.schedule || {}).total || 0}`, '项已完成') +
      tile('插件', `${(ST.plugins || []).filter(p => p.on).length} / ${(ST.plugins || []).length}`, '个可选插件开启') +
      tile('声纹', vpt.split(' · ')[0], vpt.includes(' · ') ? vpt.split(' · ')[1] : '只回应你的声音', vp.state === 'no model') +
      `</div>` + sysline + `<div id="cfSysReport">${sysReport()}</div>` +
      `<h4>快捷操作</h4><div class="cf-acts">
        <button type="button" class="cf-btn" data-act="refresh_world">刷新天气</button>
        <button type="button" class="cf-btn" data-act="refresh_schedule">刷新今日安排</button>
        <button type="button" class="cf-btn" data-act="refresh_agents">刷新 Agent 状态</button>
        <button type="button" class="cf-btn" data-go="library">打开技能库 · 调度台</button>
        <button type="button" class="cf-btn" data-go="cards">打开功能卡片</button>
        <button type="button" class="cf-btn" data-go="weather">设置天气城市</button>
        <button type="button" class="cf-btn" data-act="listen">暂停 / 恢复聆听</button>
        <button type="button" class="cf-btn" data-act="interrupt">立即打断铁蛋说话</button>
        <button type="button" class="cf-btn ghost" data-act="brain">打开 BRAIN</button>
      </div>` +
      `<p class="cf-note">唤醒词、语音/回复语言、工作目录、插件开关与插件配置在 铁蛋系统 启动时读取，保存后需重启 铁蛋系统 生效；称呼、天气城市、高德 Key、家/公司地址、调试录音立即生效。</p>` +
      `</section>`;
  }

  function rSystem() {
    const v = DRAFT.values;
    const zhOk = !!(ST.voices && ST.voices.zh_tts);
    return `<section data-focus="system"><h4>系统参数</h4>
      <label class="cf-row"><span>称呼 NAME</span><input data-field="name" value="${esc(v.name)}" placeholder="铁蛋系统怎么称呼你"></label>
      <label class="cf-row"><span>唤醒词 WAKE WORD</span><input data-field="wake_word" value="${esc(v.wake_word)}" placeholder="铁蛋"><em>中文唤醒词走本地 KWS 模型；改动需重启</em></label>
      <label class="cf-row"><span>语音语言 VOICE LANG</span><select data-field="voice_lang"><option value="en" ${v.voice_lang === 'en' ? 'selected' : ''}>en（英文声音 · Parakeet 识别）</option><option value="zh" ${v.voice_lang === 'zh' ? 'selected' : ''}>zh（中文声音 · SenseVoice 识别${zhOk ? '' : ' · 模型缺失'}）</option></select><em>${zhOk ? 'zh 使用已安装的 Kokoro 多语言语音模型（中文声音）；改动需重启' : 'zh 需要 kokoro-multi-lang-v1_1 模型，本机缺失时会被拒绝；改动需重启'}</em></label>
      <label class="cf-row"><span>回复语言 REPLY LANG</span><select data-field="reply_lang"><option value="en" ${v.reply_lang === 'en' ? 'selected' : ''}>en（英文语音 + 中文字幕）</option><option value="zh" ${v.reply_lang === 'zh' ? 'selected' : ''}>zh（中文回复）</option></select></label>
      <label class="cf-row"><span>工作目录 WORKSPACE</span><input data-field="workspace" value="${esc(v.workspace)}" placeholder="留空 = 桌面/Jarvis 作品"><em>后台任务与创作文件的保存位置；改动需重启</em></label>
      <label class="cf-row"><span>语音风格 VOICE STYLE</span><select data-field="voice_style"><option value="moss" ${v.voice_style === 'moss' ? 'selected' : ''}>MOSS 电子音（低沉 · 机械 · 舱内通讯质感，推荐）</option><option value="jarvis" ${v.voice_style === 'jarvis' ? 'selected' : ''}>经典铁蛋系统金属音（回声 + 低音增强）</option><option value="original" ${v.voice_style === 'original' ? 'selected' : ''}>原声清晰（Kokoro 中文男声，无特效）</option></select><em>本地实时处理，保存后立即生效；MOSS 为风格模拟，非影视原声克隆</em></label>
      <label class="cf-row"><span>屏保等待时间 IDLE TIMEOUT</span><select data-field="idle_timeout">
        <option value="15" ${v.idle_timeout === '15' ? 'selected' : ''}>15 秒（快速待机）</option>
        <option value="30" ${v.idle_timeout === '30' ? 'selected' : ''}>30 秒</option>
        <option value="60" ${v.idle_timeout === '60' ? 'selected' : ''}>1 分钟</option>
        <option value="120" ${v.idle_timeout === '120' ? 'selected' : ''}>2 分钟（默认）</option>
        <option value="180" ${v.idle_timeout === '180' ? 'selected' : ''}>3 分钟</option>
        <option value="600" ${v.idle_timeout === '600' ? 'selected' : ''}>10 分钟</option>
        <option value="1800" ${v.idle_timeout === '1800' ? 'selected' : ''}>30 分钟</option>
        <option value="0" ${v.idle_timeout === '0' ? 'selected' : ''}>永不自动进入屏保</option>
      </select><em>无操作达到该时长后隐藏面板回到星场；「永不」时仍可语音说「进入待机」手动屏保</em></label>
      <div class="cf-check"><input type="checkbox" id="cfKeepOpen" data-field="idle_keep_open" ${v.idle_keep_open ? 'checked' : ''}><label for="cfKeepOpen">打开功能卡片墙、地球此刻、控制台等页面或面板时不自动屏保</label></div>
      <div class="cf-check"><input type="checkbox" id="cfBarge" data-field="allow_barge" ${v.allow_barge ? 'checked' : ''}><label for="cfBarge">允许直接打断铁蛋说话（说话时提高音量、说「停 / 别说了」或按 Esc 立即中止）</label></div>
      <div class="cf-check"><input type="checkbox" id="cfDebug" data-field="debug_clips" ${v.debug_clips ? 'checked' : ''}><label for="cfDebug">保存唤醒录音片段用于调试（debug_clips，写入 ~/.jarvis/clips）</label></div>
      <p class="cf-note">语音风格、打断开关与屏保设置保存后立即生效，无需重启；关闭「允许直接打断」会切到严格防回声模式，适合电视声音较大的环境。密钥不会显示在这里。大模型连接在右上角菜单 →「大脑 模型」或 BRAIN 面板的「设置」里修改。</p>
      </section>`;
  }

  function rWeather() {
    const w = ST.weather || {}, last = w.last;
    const wx = last
      ? `<div class="cf-wx"><b>${esc(last.now)} ${esc(String(last.temp))}°C</b><span>${esc(last.city)} · 湿度 ${esc(String(last.humidity))}% · 风 ${esc(last.wind || '')}</span><small>来源：${w.source === 'amap' ? '高德' : 'Open-Meteo（免 Key）'}</small>` +
        `<div class="cf-wx-days">${(last.days || []).slice(0, 3).map((d, i) => `<span>${i === 0 ? '今天' : i === 1 ? '明天' : esc(d.date)} · ${esc(d.day)} ${esc(String(d.low))}°/${esc(String(d.high))}°</span>`).join('')}</div></div>`
      : `<div class="cf-wx empty"><b>暂无实时天气</b><span>${esc(w.error || '设置天气城市并保存后即可获取')}</span></div>`;
    const hasKey = w.has_amap_key;
    const cities = DRAFT.weather.cities || [];
    const def = DRAFT.weather.city || '';
    const chips = cities.map(c => `<li class="${c === def ? 'def' : ''}"><b>${esc(c)}${c === def ? ' ★ 默认' : ''}</b><span class="cf-rowacts">${c === def ? '' : `<button type="button" class="cf-mini" data-act="wx_default" data-name="${esc(c)}">设为默认</button>`}<button type="button" class="cf-mini" data-act="wx_remove" data-name="${esc(c)}">移除</button></span></li>`).join('') || '<li>还没有轮播城市</li>';
    const resHtml = !WXRES ? '' : (WXRES.results && WXRES.results.length
      ? `<div class="cf-wxres"><p class="cf-note">搜索「${esc(WXRES.q)}」的结果，点击即加入轮播并设为默认城市：</p>${WXRES.results.map((r, i) => `<button type="button" class="cf-btn ghost" data-act="wx_pick" data-i="${i}">${esc(r.label || r.name)}</button>`).join(' ')}</div>`
      : `<p class="cf-note">没有找到「${esc(WXRES.q || '')}」，试试英文名（New York）或更完整的城市名。</p>`);
    return `<section data-focus="weather"><h4>当前天气</h4>${wx}
      <h4>HUD 滑动三地天气 · 城市轮播</h4>
      <ul class="cf-list cf-wxcities">${chips}</ul>
      <div class="cf-cmd"><input id="cfWxQ" placeholder="搜索并添加城市，例如：厦门 / 纽约 / London"><button type="button" class="cf-btn" data-act="wx_search">搜索城市</button></div>
      <div id="cfWxRes">${resHtml}</div>
      <p class="cf-note">HUD 天气面板会每 6 秒在以上城市间自动轮播（鼠标悬停暂停）；点击 HUD 上的城市胶囊或在搜索框选中城市，会把该城市设为默认并同步保存到后台。最多 8 个城市。</p>
      <h4>天气与位置设置</h4>
      <label class="cf-row"><span>默认天气城市</span><input data-weather="city" value="${esc(def)}" placeholder="例如：福州"><em>HUD 轮播第一个城市与语音问天气默认使用这个城市；Open-Meteo / 高德都按它查询</em></label>
      <label class="cf-row"><span>高德 Web 服务 Key（可选）</span><input type="password" autocomplete="off" data-amapkey="1" value="${esc(DRAFT.amapKey)}" placeholder="${hasKey ? '已设置 ' + esc(w.amap_key_hint || '') + '，留空不修改' : '留空则天气用 Open-Meteo 免密钥源'}"><em>高德 Key 用于：高德天气、路线规划、通勤全息图、解析家/公司地址</em></label>
      ${hasKey || DRAFT.amapClear ? `<div class="cf-acts"><button type="button" class="cf-btn ghost" id="cfClearKey">${DRAFT.amapClear ? '已标记：保存后清除高德 Key（点击撤销）' : '清除已保存的高德 Key'}</button>${hasKey ? '<button type="button" class="cf-btn" data-act="test_amap">测试已保存的高德 Key</button>' : ''}</div>` : ''}
      <label class="cf-row"><span>家（地址）</span><input data-place="home" value="${esc(DRAFT.places.home)}" placeholder="需要高德 Key；例如：杭州市西湖区文三路 100 号"><em>路线默认从这里出发</em></label>
      <label class="cf-row"><span>公司（地址）</span><input data-place="work" value="${esc(DRAFT.places.work)}" placeholder="需要高德 Key；例如：杭州市滨江区网商路 699 号"><em>工作日早上自动推送通勤全息图</em></label>
      <label class="cf-row"><span>地球此刻 · 我的位置</span><input data-earthcity="1" value="${esc(DRAFT.earthCity)}" placeholder="城市名，例如：福州"><em>${(((ST.earth || {}).home) ? '当前：' + esc((((ST.earth || {}).home) || {}).name || '') + '（' + esc(String((((ST.earth || {}).home) || {}).lat || '')) + ', ' + esc(String((((ST.earth || {}).home) || {}).lon || '')) + '）' : '尚未设置：默认用高德家地址或北京；留空不改动') + ' · 航班 / 卫星 / 地震 / 台风以这里为“你”的位置，保存后重新打开地球此刻生效'}</em></label>
      <div class="cf-acts"><button type="button" class="cf-btn" data-act="save">保存并立即刷新天气</button></div>
      <p class="cf-note">没有高德 Key 也能用真实天气：Open-Meteo 免费、无需 Key。只有路线规划和通勤全息图必须配置高德 Key（高德开放平台 → 创建应用 → Web 服务）。</p>
      </section>`;
  }

  function rPlugins() {
    const rows = (ST.plugins || []).map(p => {
      const cfgRows = (p.config || []).map(c => {
        const cur = DRAFT.cfg[c.key] != null ? DRAFT.cfg[c.key] : (c.value || '');
        if (c.type === 'select') {
          return `<label class="cf-row"><span>${esc(c.label)}</span><select data-cfg="${esc(c.key)}">${(c.options || []).map(o => `<option value="${esc(o)}" ${o === cur ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>${c.hint ? `<em>${esc(c.hint)}</em>` : ''}</label>`;
        }
        return `<label class="cf-row"><span>${esc(c.label)}</span><input data-cfg="${esc(c.key)}" value="${esc(cur)}" placeholder="${esc(c.placeholder || '')}">${c.hint ? `<em>${esc(c.hint)}</em>` : ''}</label>`;
      }).join('');
      const tools = (p.tools || []).map(t => `<i title="${esc(t.desc || '')}">${esc(t.name || '?')}</i>`).join('') || '<i class="none">配置后启用</i>';
      const stat = (p.status || []).map(s => `<span><em>${esc(s.k)}</em>${esc(s.v)}</span>`).join('');
      return `<div class="cf-plugin${DRAFT.plugins[p.name] ? '' : ' off'}">
        <div class="cf-phead"><label class="cf-sw"><input type="checkbox" data-plug="${esc(p.name)}" ${DRAFT.plugins[p.name] ? 'checked' : ''}><i></i></label>
          <div><b>${esc(p.title)}</b><small>${esc(p.name)} · 改动需重启 铁蛋系统</small></div>
          ${p.where ? `<button type="button" class="cf-mini" data-go="weather">详细配置 → ${esc(p.where)}</button>` : ''}</div>
        <p>${esc(p.desc)}</p><div class="cf-tools">${tools}</div><div class="cf-stat">${stat}</div>
        ${cfgRows ? `<div class="cf-cfg">${cfgRows}</div>` : ''}${pAct(p.name)}</div>`;
    }).join('');
    const bi = (ST.builtins || []).map(x => `<div class="cf-bi"><b>${esc(x.title)}</b><small>${esc(x.name)} · 始终启用 · 工具名由语音模型自动调用</small><p>${esc(x.desc)}</p><div class="cf-tools">${(x.tools || []).map(t => `<i title="${esc(t.desc || '')}">${esc(t.name || '?')}</i>`).join('') || '<i class="none">无</i>'}</div>${biAct(x.name)}</div>`).join('');
    return `<section data-focus="plugins"><h4>可选插件（开关 + 详细配置）</h4>${rows}
      <section data-focus="builtins"><h4>内置能力（始终启用）</h4><div class="cf-grid2">${bi}</div></section>
      <p class="cf-note">插件说明：语音工具由大模型自动调用；控制台「功能卡片」里的按钮可直接触发对应演示。关闭插件后其工具与演示不可用，重启 铁蛋系统 生效。</p></section>`;
  }

  function rCards() {
    const groups = {};
    (ST.cards || []).forEach(c => { (groups[c.group] = groups[c.group] || []).push(c); });
    const html = Object.keys(groups).map(g => `<div class="cf-group"><h4>${esc(g)}</h4><div class="cf-cards">` +
      groups[g].map(c => `<button type="button" class="cf-card" data-card="${esc(c.id)}"><b>${esc(c.title)}</b><span>${esc(c.desc || '')}</span></button>`).join('') +
      `</div></div>`).join('');
    return `<section data-focus="cards">${html}<p class="cf-note">点击卡片直接触发，不再只能靠语音或快捷键。全息拆解卡来自内置模型与 ~/.jarvis/holo。</p></section>`;
  }

  const _hm2m = s => { const [h, m] = String(s || '0:0').split(':').map(Number); return (h || 0) * 60 + (m || 0); };
  function schedState(it, nowM) {
    if (it.done) return { k: 'done', w: '完成', c: 'ok' };
    if (!it.start) return { k: 'todo', w: '待办', c: 'new' };
    const endM = it.end ? _hm2m(it.end) : _hm2m(it.start) + 30;
    if (nowM >= endM) return { k: 'overdue', w: '待确认', c: 'slow' };
    if (nowM >= _hm2m(it.start)) return { k: 'doing', w: '进行中', c: 'go' };
    return { k: 'later', w: '待开始', c: 'new' };
  }

  function rPanels() {
    const ag = ST.agents || [];
    const agRows = ag.map(a => `<li><b>${esc(a.name || a.id)} · ${esc(a.zh || '')}</b><span>${esc(a.desc || '')}</span><em>${esc(a.state || '')}</em></li>`).join('') || '<li>暂无 Agent 状态</li>';
    const sc = ST.schedule || {}, items = sc.items || [], scNote = sc.note || '';
    const nowM = new Date().getHours() * 60 + new Date().getMinutes();
    const stat = items.map(it => schedState(it, nowM));
    const cnt = k => stat.filter(s => s.k === k).length;
    const doneN = cnt('done'), totalN = items.length;
    const pct = totalN ? Math.round(doneN / totalN * 100) : 0;
    const nextIt = items.filter((it, i) => stat[i].k === 'later').sort((a, b) => _hm2m(a.start) - _hm2m(b.start))[0];
    const scRows = items.map((it, i) => {
      const s = stat[i];
      return `<li class="cf-schedrow${it.done ? ' done' : ''}" data-sid="${it.id}">
        <input type="time" data-edit-id="${it.id}" data-edit-field="start" value="${esc(it.start || '')}" title="开始时间">
        <input type="time" data-edit-id="${it.id}" data-edit-field="end" value="${esc(it.end || '')}" title="结束时间">
        <input type="text" data-edit-id="${it.id}" data-edit-field="title" value="${esc(it.title || '')}" placeholder="日程标题" title="标题">
        <input type="text" data-edit-id="${it.id}" data-edit-field="note" value="${esc(it.note || '')}" placeholder="备注" title="备注">
        <span class="cf-badge ${s.c}">${esc(s.w)}</span>
        <span class="cf-rowacts">
          <button type="button" class="cf-mini" data-act="schedule_save" data-id="${it.id}">保存</button>
          <button type="button" class="cf-mini" data-act="schedule_done" data-id="${it.id}" data-done="${it.done ? '' : '1'}">${it.done ? '撤销' : '完成'}</button>
          <button type="button" class="cf-mini" data-act="schedule_remove" data-id="${it.id}">删除</button>
        </span></li>`;
    }).join('') || '<li>今天还没有安排，用下面的表单手动添加</li>';
    const repRows = items.map((it, i) => {
      const s = stat[i];
      return `<li class="${it.done ? 'done' : ''}"><b>${esc(it.start || '待办')}${it.end ? '–' + esc(it.end) : ''}</b><span>${esc(it.title || '')}${it.note ? ' · ' + esc(it.note) : ''}</span><em>${esc(s.w)}</em><span class="cf-rowacts"><button type="button" class="cf-mini" data-act="schedule_done" data-id="${it.id}" data-done="${it.done ? '' : '1'}">${it.done ? '撤销' : '完成'}</button></span></li>`;
    }).join('') || '<li>今天还没有任务</li>';
    const sd = ST.skills_detail || { installed: [], trial: [], learning: [] };
    const inst = (sd.installed || []).map(s => `<div class="cf-skill"><b>${esc(s.name)}</b><small>${esc(s.folder)} · 已安装</small><p>${esc(s.description || '—')}</p><div class="cf-tools"><button type="button" class="cf-mini" data-act="skill" data-op="rollback" data-name="${esc(s.folder)}">回滚上一版</button><button type="button" class="cf-mini" data-act="skill" data-op="remove" data-name="${esc(s.folder)}">卸载</button></div></div>`).join('') || '<p class="cf-note">还没有安装任何学习技能。</p>';
    const trial = (sd.trial || []).map(s => `<div class="cf-skill"><b>${esc(s.name)}</b><small>${esc(s.folder)} · 试用中，等你批准</small><p>${esc(s.description || '—')}</p><div class="cf-tools"><button type="button" class="cf-mini" data-act="skill" data-op="install" data-name="${esc(s.folder)}">安装（通过测试后转正）</button><button type="button" class="cf-mini" data-act="skill" data-op="discard_trial" data-name="${esc(s.folder)}">丢弃（归档到 skills-archive）</button></div></div>`).join('');
    const learn = (sd.learning || []).map(i => `<li><b>${esc(i.what || '')}</b><span class="cf-badge">${esc(i.state || '')}</span><span class="cf-rowacts"><button type="button" class="cf-mini" data-act="skill" data-op="reject_learning" data-name="${esc(i.id)}">忽略</button></span></li>`).join('') || '<li>学习清单为空</li>';
    const vp = ST.voiceprint || {};
    const vpState = vp.state === 'on' ? `已开启（阈值 ${vp.threshold ?? '—'}）` : vp.state === 'off' ? '已关闭' : vp.state === 'not enrolled' ? '未录入' : vp.state === 'no model' ? '模型缺失' : (vp.state || '—');
    const vpBtns = vp.state === 'on' ? '<button type="button" class="cf-btn" data-act="voiceprint" data-op="off">暂时关闭声纹</button>'
      : vp.state === 'off' ? '<button type="button" class="cf-btn" data-act="voiceprint" data-op="on">重新开启声纹</button>' : '';
    const notes = ((ST.memory || {}).notes || []).slice().reverse();
    const notesHtml = notes.map(n => `<li><span>${esc(n)}</span><span class="cf-rowacts"><button type="button" class="cf-mini" data-act="memory_forget" data-text="${esc(n)}">删除</button></span></li>`).join('') || '<li>还没有笔记。对铁蛋说「记住：……」，或在上方添加。</li>';
    return `<section data-focus="panels">
      <section data-focus="agents"><h4>Agent 调度</h4><ul class="cf-list">${agRows}</ul>
        <div class="cf-acts"><button type="button" class="cf-btn" data-go="library">打开技能库 · 调度台</button><button type="button" class="cf-btn" data-act="brain">打开 BRAIN 窗口</button><button type="button" class="cf-btn" data-act="abilities">技能与能力清单</button><button type="button" class="cf-btn ghost" data-act="refresh_agents">刷新状态</button></div></section>
      <section data-focus="report"><h4>工作汇报</h4>
        <div class="cf-grid">
          ${tile('完成率', pct + '%', `${doneN} / ${totalN} 项已完成`, false)}
          ${tile('进行中', String(cnt('doing')), '当前时段内未完成', false)}
          ${tile('待确认', String(cnt('overdue')), '已过结束时间未勾选', cnt('overdue') > 0)}
          ${tile('待开始 / 待办', `${cnt('later')} / ${cnt('todo')}`, nextIt ? '下一项 ' + (nextIt.start || '') + ' ' + (nextIt.title || '') : '暂无后续安排', false)}
        </div>
        <ul class="cf-list cf-reporttasks">${repRows}</ul>
        <label class="cf-row cf-rownote"><span>今日汇报备注</span><textarea id="cfReportNote" rows="2" placeholder="手动记录今天的工作成果或说明，会显示在 HUD 工作汇报下方">${esc(scNote)}</textarea></label>
        <div class="cf-acts"><button type="button" class="cf-btn" data-act="schedule_note">保存备注</button><button type="button" class="cf-btn ghost" data-act="night_review">发起复盘（本地模型）</button><button type="button" class="cf-btn ghost" data-go="cards">查看工作汇报卡片</button></div>
        <p class="cf-note">工作汇报 = 今日安排完成度（自动统计完成 / 进行中 / 待确认 / 待开始）+ 手动备注 + 语音「汇报进度」。这里勾选完成会同步到 HUD 工作汇报；复盘使用本地模型昨天的对话记录，成功后写入 ~/.jarvis/review。</p></section>
      <section data-focus="schedule"><h4>今日安排 · 手动记录与调整</h4>
        <ul class="cf-list cf-schedlist">${scRows}</ul>
        <div class="cf-schedadd">
          <input type="time" id="cfScStart" title="开始时间"><input type="time" id="cfScEnd" title="结束时间">
          <input id="cfScTitle" placeholder="日程标题，例如：团队站会"><input id="cfScNote" placeholder="备注（可选）">
          <button type="button" class="cf-btn" id="cfScAdd">添加安排</button>
        </div>
        <p class="cf-note">每行可以直接修改时间 / 标题 / 备注后点「保存」；时间留空表示无固定时间的待办。HUD 左侧「今日安排」下方也可直接输入时间与标题回车添加，点条目即可切换完成状态。</p></section>
      <section data-focus="skills"><h4>技能与学习</h4>
        <div class="cf-skill"><b>已安装技能</b><small>${(sd.installed || []).length} 个</small><p>学习通过的技能会出现在这里，语音里可直接调用。</p></div>${inst}
        ${trial ? `<h4>试用中的技能（等你批准）</h4>${trial}` : ''}
        <h4>学习清单（铁蛋系统不会做、已记下要学的事）</h4><ul class="cf-list">${learn}</ul>
        <p class="cf-note">对铁蛋说「记一下你想学会……」会把需求加入学习清单；说「学一下……」会立即交给本地模型尝试，生成的试用技能需你点「安装」转正。生成技能需要本地模型具备写文件能力，失败时会在学习清单里标为 stuck。</p></section>
      <section data-focus="voiceprint"><h4>声纹</h4>
        <div class="cf-wx"><b>${esc(vpState)}</b><span>${vp.enrolled ? '录入于 ' + esc(vp.enrolled) : '录入后铁蛋系统只回应你的声音，忽略电视、音乐和他人'}</span>${vp.recent_accepted != null ? `<small>最近 接受 ${vp.recent_accepted} · 拒绝 ${vp.recent_rejected}</small>` : ''}</div>
        <div class="cf-acts">${vpBtns}<button type="button" class="cf-btn ghost" data-act="voiceprint" data-op="forget">清除声纹</button><button type="button" class="cf-btn ghost" data-act="voiceprint" data-op="status">刷新状态</button></div>
        <p class="cf-note">录入声纹：对铁蛋说「录入声纹」或「认一下我的声音」，按屏幕提示朗读六句话（约 1 分钟）。</p></section>
      <section data-focus="memory"><h4>长期记忆</h4>
        <p class="cf-note">事实笔记保存在 ${esc(((ST.paths || {}).memory) || '')}/notes.md；对话与工具记录在 conversations / work 目录，可被搜索（语音里说「记住……」「以前说过……」同样生效）。</p>
        <div class="cf-cmd"><input id="cfMemInput" placeholder="添加一条要长期记住的事，例如：我偏好深色主题"><button type="button" class="cf-btn" data-act="memory_add">记住</button></div>
        <h4>笔记（最近 ${notes.length} 条）</h4><ul class="cf-list">${notesHtml}</ul>
        <div class="cf-cmd"><input id="cfMemQuery" placeholder="搜索过去的对话与工具记录，例如：天气"><button type="button" class="cf-btn" data-act="memory_search">搜索记忆</button></div>
        <div id="cfMemResult">${memSearchHtml()}</div>
      </section>
      </section>`;
  }

  /* ---- 技能库 · Agent 调度台 ---- */
  function libCard(t) {
    const args = LIBARGS[t.name] || {};
    const inputs = (t.params || []).filter(p => !p.advanced).map(p => {
      const val = args[p.name] || '';
      if (p.enum && p.enum.length) {
        return `<select data-libarg="${esc(t.name)}" data-pname="${esc(p.name)}" title="${esc(p.desc || p.label)}">` +
          `<option value="">${esc(p.label)}${p.required ? '（必选）' : '（可选）'}</option>` +
          p.enum.map(o => `<option value="${esc(o)}" ${val === o ? 'selected' : ''}>${esc(o)}</option>`).join('') + `</select>`;
      }
      return `<input data-libarg="${esc(t.name)}" data-pname="${esc(p.name)}" value="${esc(val)}" placeholder="${esc(p.label)}${p.required ? '（必填）' : '（可选）'}" title="${esc(p.desc || p.label)}">`;
    }).join('');
    const adv = (t.params || []).filter(p => p.advanced);
    const res = LIBRES[t.name];
    const out = res === undefined ? '' : `<pre class="cf-runout">${esc(String(typeof res === 'string' ? res : JSON.stringify(res, null, 1)).slice(0, 1600))}</pre>`;
    const foot = t.available
      ? `<div class="cf-acts"><button type="button" class="cf-btn" data-act="run_tool" data-tool="${esc(t.name)}">立即执行</button>` +
        `<button type="button" class="cf-btn ghost" data-act="dispatch_tool" data-tool="${esc(t.name)}">交给铁蛋</button></div>`
      : `<div class="cf-acts"><button type="button" class="cf-btn ghost" data-go="plugins">去「插件」页开启</button></div>`;
    return `<div class="cf-libcard${t.available ? '' : ' off'}"><b>${esc(t.title)}</b>` +
      `<small>${esc(t.name)} · ${t.available ? '可调度' : '已关闭 / 待批准'}</small>` +
      `<p>${esc(t.desc || '')}</p>` + (inputs ? `<div class="cf-libinputs">${inputs}</div>` : '') +
      (adv.length ? `<div class="cf-libnote">复杂参数（${adv.map(p => esc(p.name)).join(' / ')}）请用「交给铁蛋」或顶部调度台一句话描述。</div>` : '') +
      foot + out + `</div>`;
  }

  function rLibrary() {
    const lib = ST.library || [];
    const on = lib.filter(t => t.available).length;
    const order = [], by = {};
    lib.forEach(t => { const g = t.group || '其他'; if (!by[g]) { by[g] = []; order.push(g); } by[g].push(t); });
    const groups = order.map(g => `<div class="cf-libg"><h5>${esc(g)}（${by[g].length}）</h5>${by[g].map(libCard).join('')}</div>`).join('');
    const ag = ST.agents || [];
    const agLine = ag.map(a => `<span>${esc(a.name || a.id)} · <b>${esc(a.desc || '')}</b></span>`).join('');
    const learn = (ST.skills_detail || {}).learning || [];
    return `<section data-focus="library">
      <h4>Agent 调度台 · 一句话指挥铁蛋</h4>
      <div class="cf-cmd"><input id="cfDispatch" placeholder="例如：查一下今天的新闻 / 把今天的安排列出来 / 记住我偏好深色主题"><button type="button" class="cf-btn" id="cfDispatchSend">调度执行</button></div>
      <p class="cf-note">任务交给铁蛋的完整大脑（模型 + 全部技能），结果会播报并显示在对话区。技能库共 ${lib.length} 个，当前可调度 ${on} 个；待审批的学习项 ${learn.length} 条。</p>
      ${ag.length ? `<div class="cf-sysline"><span>AGENTS</span>${agLine}</div><div class="cf-acts"><button type="button" class="cf-btn ghost" data-act="refresh_agents">刷新 Agent 状态</button><button type="button" class="cf-btn ghost" data-act="brain">打开 BRAIN 窗口</button><button type="button" class="cf-btn ghost" data-go="panels">面板与数据</button></div>` : ''}
      <h4>全部技能（${lib.length}）</h4>
      <div class="cf-libgroups">${groups || '<p class="cf-note">技能库为空</p>'}</div>
      <p class="cf-note">「立即执行」直接调用该技能（不经过模型，结果以文本显示）；「交给铁蛋」把技能与所填参数交给大脑处理并语音播报。内置与已开启插件的技能都可以在这里调度。</p>
      </section>`;
  }

  function rAbout() {
    return `<section data-focus="about"><h4>关于与版权</h4>
      <div class="cf-about">
      <div class="cf-wx"><b>铁蛋系统 · 修改版</b><span>基于开源项目 <code>GDDXX-Jarvis 2.0.4</code> 修改的非官方版本（Fork）</span><small>2026-12-29</small></div>
      <p><b>原作版权声明：</b>本项目基于 <b>shitoudaidi</b> 的开源作品 <code>GDDXX-Jarvis</code>（<a href="https://github.com/shitoudaidi/GDDXX-Jarvis" data-open-url="https://github.com/shitoudaidi/GDDXX-Jarvis" style="color:rgb(var(--sk-pri));text-decoration:underline">github.com/shitoudaidi/GDDXX-Jarvis</a>）。<b>原项目的著作权归原作者 shitoudaidi 及 GDDXX-Jarvis 贡献者所有。</b>原项目与修改版均遵循 <b>GNU GPL-3.0</b> 许可证（见随附 <code>LICENSE</code>）；原项目的第三方组件与模型许可声明完整保留在 <code>NOTICE.md</code>。</p>
      <p><b>本修改版声明：</b>本版本由社区用户在官方 2.0.4 基础上修改而来，<b>不是官方发布</b>，与原作者无隶属或背书关系；修改部分同样以 GPL-3.0 发布，修改记录见仓库中的 <code>MODIFICATIONS.md</code>。原项目界面与名称已按修改需求调整为「铁蛋系统」，版权与许可声明不因更名而改变。</p>
      <p><b>主要修改内容：</b></p>
      <ul>
        <li>BRAIN 面板接入本地 / 自定义大模型（如 LM Studio、DeepSeek），支持流式回复与工具调用；唤醒词改为「铁蛋」；恢复 MediaPipe 手势识别</li>
        <li>新增完整控制台：系统参数、语音风格、直接打断开关、屏保时长、天气城市与三地轮播、插件详细配置、功能卡片墙、日程与工作汇报</li>
        <li>新增通用技能库（时间、计算器、单位换算、随机、定时器、打开网页）；新闻简报面板、真实新闻源、关键词检索与文章正文追问</li>
        <li>新增 MOSS 风格本地音色后处理、回声自触发修复与打断限制；天气接入 Open-Meteo 免密钥源</li>
        <li>新增「皮肤工坊」在线皮肤下载（DaisyUI、Catppuccin、Agent 战术大屏配色），核心扩展至 15 个：原有 8 个 + 新增晶格园区、光环总部、极光流幕、棱镜晶体、3D 地图、大脑、飞龙</li>
      </ul>
      <p>第三方组件许可见 <code>NOTICE.md</code>；在线皮肤仅下载并解析各开源项目的配色数值，核心动画代码全部为本仓库原创。</p>
      <div class="cf-acts"><button type="button" class="cf-btn" data-open-url="https://github.com/shitoudaidi/GDDXX-Jarvis">打开原项目 GitHub</button><button type="button" class="cf-btn ghost" data-open-url="https://www.gnu.org/licenses/gpl-3.0.html">查看 GPL-3.0 许可证</button></div>
      </div>
      <h4>数据位置</h4><div class="cf-paths" id="cfPaths"></div>
      </section>`;
  }

  function renderPaths() {
    const p = ST.paths || {};
    const rows = [['配置文件', p.config], ['数据目录', p.data], ['工作目录', p.workspace], ['3D 资产', p.holo], ['技能目录', p.skills], ['记忆目录', p.memory], ['语音日志', p.log]].filter(r => r[1]);
    const box = $('#cfPaths'); if (box) box.innerHTML = rows.map(r => `<div><b>${esc(r[0])}</b>${esc(r[1])}</div>`).join('');
  }

  function runCard(id) {
    if (id.startsWith('holo:')) { close(); send({ type: 'holo_show', file: id.slice(5) }); return; }
    const simple = { starship: 'shipCommand', roadster: 'roadsterCommand', optimus: 'optimusCommand', earth: 'earthCommand' };
    if (simple[id]) {
      const fn = window[simple[id]];
      const arg = id === 'starship' ? { action: 'play' } : id === 'earth' ? { action: 'show' } : { action: 'play' };
      close();
      if (typeof fn === 'function') fn(arg); else show('该演示模块尚未加载完成，稍后再试', true);
      return;
    }
    if (id === 'hololib') { close(); if (typeof holoLibOpen === 'function') holoLibOpen(); return; }
    if (id === 'em') { close(); if (typeof emOpen === 'function') emOpen(1); return; }
    if (id === 'creator') { send({ type: 'syscfg_action', action: 'creator_stats' }); show('正在读取桌面截图并生成创作汇报…', false); return; }
    if (id === 'brain') { close(); if (typeof brainOpen === 'function') brainOpen(); return; }
    if (id === 'abilities') { close(); if (typeof brainOpen === 'function') brainOpen(); setTimeout(() => { try { if (typeof bwTopView === 'function') bwTopView('ab'); liveSend({ type: 'brain_abilities' }); } catch (_) {} }, 80); return; }
    if (id === 'schedule') { close(); if (typeof focusPanel === 'function') focusPanel('pSched'); return; }
    if (id === 'report') { close(); if (typeof focusPanel === 'function') focusPanel('pReport'); return; }
    if (id === 'tour') { close(); if (typeof tourToggle === 'function') tourToggle(); return; }
    if (id === 'hand') { close(); const c = document.getElementById('handChip'); if (c) c.click(); return; }
    if (id === 'listen') { if (typeof listenToggle === 'function') listenToggle(); return; }
    show('未知卡片：' + id, true);
  }

  function doDispatch(text) {
    text = String(text || '').trim();
    if (!text) return false;
    if (!send({ type: 'syscfg_action', action: 'dispatch', text })) { show('语音服务未连接，稍等几秒再试', true); return false; }
    show('已交给铁蛋执行：' + esc(text), false);
    return true;
  }

  function runAct(act, d) {
    d = d || {};
    if (act === 'schedule_add_cf') {
      const g = id => { const x = $('#' + id); return x ? x.value.trim() : ''; };
      const title = g('cfScTitle'), start = g('cfScStart'), end = g('cfScEnd'), note = g('cfScNote');
      if (!title) { show('请填写日程标题', true); return; }
      if (!send({ type: 'syscfg_action', action: 'schedule_add', items: [{ start, end, title, note }] })) { show('语音服务未连接', true); return; }
      show('正在添加日程…', false); return;
    }
    if (act === 'schedule_save') {
      const id = Number(d.id), changes = {};
      el.querySelectorAll('[data-edit-id="' + id + '"]').forEach(inp => { changes[inp.dataset.editField] = inp.value.trim(); });
      if (!changes.title) { show('标题不能为空', true); return; }
      send({ type: 'syscfg_action', action: 'schedule_update', id, changes });
      show('正在保存日程…', false); return;
    }
    if (act === 'schedule_note') {
      const box = $('#cfReportNote'), text = box ? box.value.trim() : '';
      send({ type: 'syscfg_action', action: 'schedule_note', text });
      show('正在保存汇报备注…', false); return;
    }
    if (act === 'wx_search') {
      const box = $('#cfWxQ'), q = box ? box.value.trim() : '';
      if (!q) { show('请输入要搜索的城市名', true); return; }
      WXRES = null; send({ type: 'syscfg_action', action: 'wx_search', q }); show('正在搜索城市…', false); return;
    }
    if (act === 'wx_pick') {
      const r = WXRES && WXRES.results && WXRES.results[Number(d.i)]; if (!r) return;
      const name = r.name || r.label;
      send({ type: 'syscfg_action', action: 'wx_add_city', name, default: true });
      show('正在添加城市 ' + esc(name) + '…', false); return;
    }
    if (act === 'wx_remove') { send({ type: 'syscfg_action', action: 'wx_remove_city', name: d.name || '' }); show('正在移除城市…', false); return; }
    if (act === 'wx_default') { send({ type: 'syscfg_action', action: 'wx_set_default', name: d.name || '' }); show('正在设为默认城市…', false); return; }
    if (act === 'run_tool') {
      const name = d.tool || '';
      const t = (ST.library || []).find(x => x.name === name) || {};
      const args = {}; let miss = '';
      (t.params || []).forEach(p => {
        const a = (LIBARGS[name] || {})[p.name];
        if (p.required && !p.advanced && (a === undefined || a === '')) miss = miss || p.label;
        if (a !== undefined && a !== '') args[p.name] = a;
      });
      if (miss) { show('请先填写必填参数：' + esc(miss), true); return; }
      LIBRES[name] = '执行中…';
      render();
      show('正在执行「' + esc(t.title || name) + '」…', false);
      if (!send({ type: 'syscfg_action', action: 'run_tool', name, args })) { LIBRES[name] = '语音服务未连接'; render(); }
      return;
    }
    if (act === 'dispatch_tool') {
      const name = d.tool || '';
      const t = (ST.library || []).find(x => x.name === name) || { name, title: name };
      const a = LIBARGS[name] || {};
      const extra = (t.params || []).filter(p => a[p.name] !== undefined && a[p.name] !== '').map(p => p.label + '=' + a[p.name]).join('，');
      doDispatch((t.say || t.title || name) + (extra ? '（' + extra + '）' : ''));
      return;
    }
    if (act === 'save') { save(); return; }
    if (act === 'refresh_world' || act === 'refresh_schedule') { send({ type: 'syscfg_action', action: act }); show('已请求刷新…', false); return; }
    if (act === 'refresh_agents') { send({ type: 'syscfg_action', action: 'refresh_agents' }); return; }
    if (act === 'night_review') { show('正在用本地模型复盘昨天，可能需要十几秒…', false); send({ type: 'syscfg_action', action: 'night_review' }); return; }
    if (act === 'schedule_done') { send({ type: 'syscfg_action', action: 'schedule_done', id: Number(d.id), done: !!d.done }); show('正在更新日程…', false); return; }
    if (act === 'schedule_remove') { send({ type: 'syscfg_action', action: 'schedule_remove', id: Number(d.id) }); show('正在删除日程…', false); return; }
    if (act === 'skill') { send({ type: 'syscfg_action', action: 'skill', op: d.op || '', name: d.name || '' }); show('正在处理技能操作…', false); return; }
    if (act === 'voiceprint') { send({ type: 'syscfg_action', action: 'voiceprint', op: d.op || 'status' }); show('正在处理声纹操作…', false); return; }
    if (act === 'test_amap') { show('正在测试已保存的高德 Key…', false); send({ type: 'syscfg_action', action: 'test_amap' }); return; }
    if (act === 'screen') {
      const mode = d.mode || 'standby';
      if (mode !== 'awake') close();
      send({ type: 'syscfg_action', action: 'screen', mode });
      if (mode === 'awake') show('已请求唤醒屏幕', false);
      return;
    }
    if (act === 'sysmon_report') { send({ type: 'syscfg_action', action: 'sysmon_report' }); show('正在采集系统信息…', false); return; }
    if (act === 'memory_add') {
      const box = $('#cfMemInput'), t = box && box.value.trim(); if (!t) return;
      send({ type: 'syscfg_action', action: 'memory_add', text: t }); show('正在保存…', false); return;
    }
    if (act === 'memory_forget') {
      const t = d.text || ''; if (!t) return;
      send({ type: 'syscfg_action', action: 'memory_forget', text: t }); show('正在删除…', false); return;
    }
    if (act === 'memory_search') {
      const box = $('#cfMemQuery'), q = box && box.value.trim(); if (!q) return;
      MEMS = null; send({ type: 'syscfg_action', action: 'memory_search', q }); show('正在搜索记忆…', false); return;
    }
    if (act === 'brain') { close(); if (typeof brainOpen === 'function') brainOpen(); return; }
    if (act === 'abilities') { close(); if (typeof brainOpen === 'function') brainOpen(); setTimeout(() => { try { if (typeof bwTopView === 'function') bwTopView('ab'); liveSend({ type: 'brain_abilities' }); } catch (_) {} }, 80); return; }
    if (act === 'listen') { if (typeof listenToggle === 'function') listenToggle(); return; }
    if (act === 'interrupt') { if (send({ type: 'interrupt' })) show('已打断，铁蛋停止播报', false); return; }
  }

  function save() {
    if (!DRAFT || !ST) return;
    const cfg = Object.assign({}, DRAFT.cfg, {
      'amap.key': DRAFT.amapKey || '',
      'amap.clear': !!DRAFT.amapClear,
      'places.home': DRAFT.places.home || '',
      'places.work': DRAFT.places.work || '',
      'earth.city': DRAFT.earthCity || '',
    });
    const cityNow = (DRAFT.weather.city || '').trim();
    const citiesNow = (DRAFT.weather.cities || []).slice();
    if (cityNow && !citiesNow.includes(cityNow)) citiesNow.unshift(cityNow);
    if (!send({ type: 'syscfg_save', values: DRAFT.values, plugins: DRAFT.plugins, cfg, weather: { city: cityNow, cities: citiesNow } })) {
      show('✕ 语音服务未连接，稍等几秒再试', true);
    } else show('正在保存…', false);
  }

  function refresh() {
    if (!send({ type: 'syscfg_status' })) show('✕ 语音服务未连接：显示的是上次数据', true);
  }

  function open(t, focus) {
    el.hidden = false;
    if (t && TABS.some(x => x[0] === t)) tab = t;
    focusSel = focus || '';
    try { dormHold = false; wakeUI(); } catch (_) {}
    refresh();
  }

  function close() { el.hidden = true; }

  /* ---- wiring ---- */
  $('#cfTabs').innerHTML = TABS.map(([k, label]) => `<button type="button" role="tab" data-tab="${k}">${label}</button>`).join('');
  $('#cfTabs').addEventListener('click', e => { const b = e.target.closest('button[data-tab]'); if (!b) return; tab = b.dataset.tab; focusSel = ''; render(); });
  el.addEventListener('click', e => {
    const t = e.target;
    const b = t.closest('button');
    if (!b) return;
    if (b.id === 'syscfgSave') return save();
    if (b.id === 'cfRefresh') return refresh();
    if (b.id === 'syscfgClose') return close();
    if (b.id === 'cfScAdd') { runAct('schedule_add_cf', {}); return; }
    if (b.id === 'cfClearKey') {
      DRAFT.amapClear = !DRAFT.amapClear;
      if (DRAFT.amapClear) DRAFT.amapKey = '';
      render();
      return;
    }
    if (b.id === 'cfDispatchSend') {
      const box = $('#cfDispatch'), q = box && box.value.trim();
      if (q && doDispatch(q) && box) box.value = '';
      return;
    }
    if (b.id === 'cfCmdSend') {
      const box = $('#cfCmd'), q = box && box.value.trim();
      if (!q) return;
      if (send({ type: 'text', text: q })) { box.value = ''; show('已发送给铁蛋系统：' + esc(q), false); }
      else show('语音服务未连接', true);
      return;
    }
    if (b.dataset.openUrl) { send({ type: 'open_url', url: b.dataset.openUrl }); return; }
    if (b.dataset.go) { tab = b.dataset.go; focusSel = ''; render(); return; }
    if (b.dataset.goto) { tab = b.dataset.goto; focusSel = b.dataset.focus || ''; render(); return; }
    if (b.dataset.card) { runCard(b.dataset.card); return; }
    if (b.dataset.act) { runAct(b.dataset.act, b.dataset); return; }
  });
  el.addEventListener('input', e => {
    const t = e.target, d = t.dataset || {};
    if (!DRAFT) return;
    const val = t.type === 'checkbox' ? t.checked : t.value;
    if (d.field) DRAFT.values[d.field] = val;
    else if (d.cfg) DRAFT.cfg[d.cfg] = val;
    else if (d.plug) {
      DRAFT.plugins[d.plug] = t.checked;
      const card = t.closest('.cf-plugin'); if (card) card.classList.toggle('off', !t.checked);
    }
    else if (d.place) DRAFT.places[d.place] = val;
    else if (d.weather) DRAFT.weather.city = val;
    else if (d.earthcity) DRAFT.earthCity = val;
    else if (d.amapkey) DRAFT.amapKey = val;
    else if (d.libarg) {
      const a = LIBARGS[d.libarg] = LIBARGS[d.libarg] || {};
      a[d.pname] = val;
    }
  });
  el.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); return; }
    if (e.key === 'Enter' && e.target && ['cfScTitle', 'cfScNote', 'cfScStart', 'cfScEnd', 'cfWxQ'].includes(e.target.id)) {
      e.preventDefault();
      if (e.target.id === 'cfWxQ') runAct('wx_search', {}); else runAct('schedule_add_cf', {});
    }
  });
  document.addEventListener('click', e => { if (e.target === el) close(); });

  function msg(m) {
    if (!m || m.type !== 'syscfg') return;
    if (m.kind === 'status' || m.kind === 'saved') {
      ST = m; buildDraft(m); render(); renderPaths();
      if (typeof applyIdle === 'function') applyIdle(m.values);
      if (m.kind === 'saved') {
        const w = m.warnings || [];
        if (w.length) show('已保存，但有以下提示：' + w.map(esc).join('；'), true);
        else show('<span class="ok">✓ 已保存。标注「需重启」的参数在下次启动 铁蛋系统 后生效。</span>', false);
      }
      return;
    }
    if (m.kind === 'action') {
      if (m.action === 'run_tool') {
        LIBRES[m.name || ''] = m.ok === false ? ('✕ 失败：' + (m.error || '未知错误')) : (m.result === undefined ? '已完成' : m.result);
        if (tab === 'library') render();
        show(m.ok === false ? '✕ 执行失败：' + esc(m.error || '') : '<span class="ok">✓ 已执行</span>', m.ok === false);
        return;
      }
      if (m.action === 'dispatch') {
        show('<span class="ok">✓ 已交给铁蛋</span>，回复会播报并显示在对话区。', false);
        return;
      }
      if (m.action === 'wx_search') {
        WXRES = { q: m.q || '', results: m.results || [] };
        if (tab === 'weather') render();
        if (el.hidden && window.wxSearchResults) wxSearchResults(m.results || [], m.q || '');   // console closed: show in the HUD search dropdown
        show('搜索完成，点击结果即可加入轮播并设为默认城市', false);
        return;
      }
      if (m.ok === false) { show('✕ 操作失败：' + esc(m.error || '未知错误'), true); return; }
      if (['wx_add_city', 'wx_remove_city', 'wx_set_default'].includes(m.action)) {
        WXRES = null; send({ type: 'syscfg_status' });
        show('<span class="ok">✓ 城市已更新并同步到 HUD 轮播</span>', false);
        return;
      }
      if (m.action === 'creator_stats') show('已生成创作汇报（见 HUD 卡片）', false);
      else if (m.action === 'night_review') show('复盘完成，结果已写入记忆', false);
      else if (m.action === 'test_amap') show('<span class="ok">✓ 高德 Key 可用（已成功查询 ' + esc(((m.result || {}).place) || '') + '）</span>', false);
      else if (m.action === 'sysmon_report') { SYSREP = m.result || null; tab = 'overview'; render(); show('系统报告已更新', false); }
      else if (m.action === 'memory_search') { MEMS = m.result || null; render(); show('搜索完成', false); }
      else if (m.action === 'refresh_world') { show('天气已刷新', false); send({ type: 'syscfg_status' }); }
      else if (['schedule_done', 'schedule_remove', 'schedule_add', 'schedule_update', 'schedule_note', 'skill', 'voiceprint', 'memory_add', 'memory_forget'].includes(m.action)) {
        show('已完成', false); send({ type: 'syscfg_status' });
      }
      else show('已完成', false);
      return;
    }
    if (m.kind === 'error') show('✕ ' + esc(m.error || '出错了'), true);
  }

  /* menu > 控制台 (kept before the older entries so it sits near the top) */
  const pop = document.querySelector('#menuPop');
  if (pop) {
    const b = document.createElement('button'); b.type = 'button'; b.innerHTML = '控制台<b>设置 · 功能</b>';
    b.onclick = e => { e.stopPropagation(); pop.hidden = true; open('overview'); };
    pop.appendChild(b);
  }

  /* Load saved idle/voice settings on startup so the screensaver timeout takes effect without opening the console. */
  let bootTries = 0;
  const bootPoll = setInterval(() => {
    if (send({ type: 'syscfg_status' }) || ++bootTries > 30) clearInterval(bootPoll);
  }, 2000);
  send({ type: 'syscfg_status' });

  window.SYSCFG = { msg, open, close, refresh };
})();
