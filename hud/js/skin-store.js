'use strict';
/* 皮肤工坊：在线皮肤库（DaisyUI / Agent 战术大屏 / Catppuccin 开源主题）、链接安装、本地导入、自定义配色。
   与后端 jarvis/skins.py 通过 WebSocket 通信：skin_catalog / skin_install / skin_import / skin_save / skin_remove。 */
(function () {
  const STYLE = document.createElement('style');
  STYLE.textContent = `
#skinPick{max-height:calc(100vh - 84px);overflow-y:auto}
#skinPick .skin-store-btn{grid-column:1/-1;flex-direction:row;align-items:center;justify-content:center;gap:10px;border-style:dashed;border-color:rgba(var(--sk-pri),.45);background:rgba(var(--sk-pri),.06);padding:11px 10px}
#skinPick .skin-store-btn:hover{background:rgba(var(--sk-pri),.13);border-color:rgb(var(--sk-pri))}
#skinPick .skin-store-btn em{color:var(--ink-2)}
#skinStore{position:fixed;inset:0;z-index:1200;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.58);backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px)}
#skinStore[hidden]{display:none}
body:has(#skinStore:not([hidden])) #liveCtl{display:none}
#skinStore .ss-wrap{width:min(920px,94vw);height:min(660px,86vh);display:flex;flex-direction:column;border:1px solid var(--line-2);background:rgba(var(--sk-pnl),.97);color:var(--ink);box-shadow:0 24px 80px rgba(0,0,0,.55)}
#skinStore .ss-hd{display:flex;align-items:flex-start;justify-content:space-between;padding:16px 20px 12px;border-bottom:1px solid var(--line)}
#skinStore .ss-hd b{display:block;font-size:17px;font-weight:400;letter-spacing:3px;color:var(--ink0)}
#skinStore .ss-hd span{display:block;margin-top:4px;font-size:11.5px;color:var(--ink-3);letter-spacing:.5px}
#skinStore .ss-x{border:1px solid var(--line);background:transparent;color:var(--ink-2);padding:5px 12px;font-size:11.5px;cursor:pointer;letter-spacing:1px}
#skinStore .ss-x:hover{border-color:var(--line-2);color:var(--ink)}
#skinStore .ss-tabs{display:flex;gap:2px;padding:0 20px;border-bottom:1px solid var(--line)}
#skinStore .ss-tabs button{border:0;border-bottom:2px solid transparent;background:transparent;color:var(--ink-2);padding:10px 14px;font-size:12.5px;letter-spacing:1.5px;cursor:pointer}
#skinStore .ss-tabs button:hover{color:var(--ink)}
#skinStore .ss-tabs button.on{color:rgb(var(--sk-pri));border-bottom-color:rgb(var(--sk-pri))}
#skinStore .ss-body{flex:1;min-height:0;overflow:auto;padding:14px 20px 18px}
#skinStore .ss-bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:12px}
#skinStore .ss-bar input{flex:1;min-width:180px;background:rgba(255,255,255,.04);border:1px solid var(--line);color:var(--ink);padding:7px 10px;font-size:12.5px;outline:none}
#skinStore .ss-bar input:focus{border-color:rgba(var(--sk-pri),.7)}
#skinStore .ss-chip{border:1px solid var(--line);background:transparent;color:var(--ink-2);padding:6px 11px;font-size:11.5px;cursor:pointer;white-space:nowrap}
#skinStore .ss-chip:hover{border-color:var(--line-2);color:var(--ink)}
#skinStore .ss-chip.on{color:rgb(var(--sk-pri));border-color:rgba(var(--sk-pri),.65);background:rgba(var(--sk-pri),.08)}
#skinStore .ss-btn{border:1px solid rgba(var(--sk-pri),.55);background:rgba(var(--sk-pri),.1);color:var(--ink0);padding:6px 13px;font-size:12px;letter-spacing:.5px;cursor:pointer;white-space:nowrap}
#skinStore .ss-btn:hover{background:rgba(var(--sk-pri),.2)}
#skinStore .ss-btn:disabled{opacity:.45;cursor:default}
#skinStore .ss-btn.ghost{border-color:var(--line-2);background:transparent;color:var(--ink-2)}
#skinStore .ss-btn.ghost:hover{color:var(--ink);border-color:var(--ink-3)}
#skinStore .ss-btn.danger{border-color:rgba(255,90,90,.45);background:rgba(255,90,90,.08);color:#ffb3b3}
#skinStore .ss-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(265px,1fr));gap:10px}
#skinStore .ss-card{border:1px solid var(--line);background:rgba(255,255,255,.025);padding:11px 12px;display:flex;flex-direction:column;gap:8px;min-height:118px}
#skinStore .ss-card:hover{border-color:var(--line-2)}
#skinStore .ss-sw{display:flex;gap:3px;height:16px}
#skinStore .ss-sw i{flex:1;border-radius:1px}
#skinStore .ss-name{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap}
#skinStore .ss-name b{font-weight:400;font-size:14px;letter-spacing:1px;color:var(--ink0)}
#skinStore .ss-name em{font-style:normal;font-size:10px;letter-spacing:.8px;color:var(--ink-3)}
#skinStore .ss-desc{font-size:11.5px;line-height:1.55;color:var(--ink-2);min-height:18px}
#skinStore .ss-meta{font-size:10.5px;color:var(--ink-3);letter-spacing:.3px}
#skinStore .ss-foot-row{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:auto;padding-top:2px}
#skinStore .ss-badge{font-size:10px;letter-spacing:1px;padding:2px 7px;border:1px solid var(--line-2);color:var(--ink-2)}
#skinStore .ss-badge.on{color:rgb(var(--sk-pri));border-color:rgba(var(--sk-pri),.55)}
#skinStore .ss-prog{flex:1;display:flex;flex-direction:column;gap:4px}
#skinStore .ss-prog .bar{height:4px;background:rgba(255,255,255,.08);overflow:hidden}
#skinStore .ss-prog .bar i{display:block;height:100%;background:linear-gradient(90deg,rgb(var(--sk-pri)),rgb(var(--sk-acc)));transition:width .25s}
#skinStore .ss-prog small{font-size:10.5px;color:var(--ink-2)}
#skinStore .ss-sec{margin-bottom:18px;padding-bottom:14px;border-bottom:1px solid var(--line)}
#skinStore .ss-sec:last-child{border-bottom:0;margin-bottom:0}
#skinStore .ss-sec h4{margin:0 0 8px;font-size:12.5px;font-weight:400;letter-spacing:2px;color:var(--ink0)}
#skinStore .ss-sec p{margin:0 0 10px;font-size:11.5px;line-height:1.6;color:var(--ink-3)}
#skinStore .ss-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
#skinStore .ss-row input[type=text],#skinStore .ss-row input:not([type]){background:rgba(255,255,255,.04);border:1px solid var(--line);color:var(--ink);padding:7px 10px;font-size:12.5px;outline:none;flex:1;min-width:200px}
#skinStore .ss-row input:focus{border-color:rgba(var(--sk-pri),.7)}
#skinStore .ss-color{display:flex;align-items:center;gap:6px;font-size:11.5px;color:var(--ink-2)}
#skinStore .ss-color input[type=color]{width:34px;height:28px;padding:0;border:1px solid var(--line-2);background:transparent;cursor:pointer}
#skinStore .ss-sel{background:rgba(255,255,255,.04);border:1px solid var(--line);color:var(--ink);padding:6px 8px;font-size:12px;outline:none}
#skinStore .ss-sel option{background:#0b1117;color:#dbe7ee}
#skinStore .ss-foot{display:flex;justify-content:space-between;gap:10px;padding:9px 20px;border-top:1px solid var(--line);font-size:11.5px;color:var(--ink-3)}
#skinStore .ss-foot .bad{color:#ff9f9f}
#skinStore .ss-foot .ok{color:rgb(var(--sk-pri))}
#skinStore .ss-empty{padding:34px 12px;text-align:center;font-size:12.5px;color:var(--ink-3);line-height:1.8}
#skinStore .ss-err{padding:22px 12px;text-align:center;font-size:12.5px;color:#ffb3b3;line-height:1.9}
#skinStore .ss-loading{padding:34px 12px;text-align:center;font-size:12.5px;color:var(--ink-2);letter-spacing:1px}
#skinStore .ss-err .ss-btn{margin-top:10px}
`;
  document.head.appendChild(STYLE);

  const $box = Object.assign(document.createElement('div'), { id: 'skinStore', hidden: true });
  document.body.appendChild($box);

  const CORE_ZH = { nebula: '星云', neural: '星环', forge: '熔炉', ion: '离子', works: '织造', factory: '工坊', spider: '作战室', ops: '图纸', park: '晶格园区', hq: '光环总部', aurora: '极光流幕', prism: '棱镜晶体', map: '3D 地图', brain: '大脑', dragon: '飞龙' };
  const STAGE = { connecting: '连接下载源…', download: '正在下载…', parsing: '解析配色…', saving: '写入本地…', done: '完成' };
  let items = null, sources = [], errors = {}, loading = false, loadErr = '';
  let tab = 'online', filt = 'all', query = '';
  let prog = {}, busy = {}, toast = '', toastBad = false, lastFetch = 0;

  const allSkins = () => { try { return SKINS; } catch (_) { return []; } };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const rgb = s => `rgb(${s})`;
  const sw = r => `<span class="ss-sw"><i style="background:${rgb(r.bg)}"></i><i style="background:${rgb(r.pnl || r.bg)}"></i><i style="background:${rgb(r.pri)}"></i><i style="background:${rgb(r.acc)}"></i><i style="background:${rgb(r.ink0)}"></i></span>`;
  function ssSend(o) { try { if (typeof live !== 'undefined' && live && live.readyState === 1) { live.send(JSON.stringify(o)); return true; } } catch (_) {} return false; }
  function hexToRgb(h) { const m = /^#?([0-9a-f]{6})$/i.exec(h || ''); if (!m) return '127,219,255'; const s = m[1]; return [0, 2, 4].map(i => parseInt(s.slice(i, i + 2), 16)).join(','); }

  function sourceChips() {
    const list = items || [];
    const counts = {}; list.forEach(i => { counts[i.source] = (counts[i.source] || 0) + 1; });
    const label = { daisyui: 'DaisyUI', agentdisplay: 'Agent 战术大屏', catppuccin: 'Catppuccin', registry: '自定义注册表' };
    let html = `<button type="button" class="ss-chip ${filt === 'all' ? 'on' : ''}" data-ss="filt" data-f="all">全部 ${list.length}</button>`;
    for (const s of Object.keys(counts)) html += `<button type="button" class="ss-chip ${filt === s ? 'on' : ''}" data-ss="filt" data-f="${esc(s)}">${esc(label[s] || s)} ${counts[s]}</button>`;
    return html;
  }

  function onlineBody() {
    if (loading && !items) return `<div class="ss-loading">正在连接开源主题源（DaisyUI · Agent 战术大屏 · Catppuccin）…</div>`;
    if (loadErr && !items) return `<div class="ss-err">在线皮肤目录获取失败：${esc(loadErr)}<br><button type="button" class="ss-btn" data-ss="refresh">重新加载</button></div>`;
    if (!items) return `<div class="ss-err">尚未加载在线皮肤目录<br><button type="button" class="ss-btn" data-ss="refresh">立即加载</button></div>`;
    const q = query.trim().toLowerCase();
    const L = items.filter(i => (filt === 'all' || i.source === filt) && (!q || (i.name + ' ' + i.en + ' ' + i.desc + ' ' + (i.author || '')).toLowerCase().includes(q)));
    const cards = L.map(it => {
      const p = prog[it.key], isBusy = busy[it.key] || (p && p.stage !== 'error');
      let action;
      if (it.builtin) {
        action = `<button type="button" class="ss-btn ghost" data-ss="use" data-skin="${esc(it.builtin_id)}">使用（已内置）</button>`;
      } else if (isBusy) {
        const pct = Math.round((p && p.pct || 0.03) * 100);
        action = `<div class="ss-prog"><div class="bar"><i style="width:${pct}%"></i></div><small>${esc(STAGE[(p && p.stage) || 'connecting'] || '下载中…')} ${pct}%</small></div>`;
      } else if (it.installed) {
        action = `<span class="ss-badge on">已安装</span><button type="button" class="ss-btn" data-ss="use" data-skin="${esc(it.id)}">使用</button>`;
      } else {
        action = `<button type="button" class="ss-btn" data-ss="install" data-key="${esc(it.key)}">下载安装</button>`;
      }
      return `<div class="ss-card">
        ${sw(it.roles)}
        <div class="ss-name"><b>${esc(it.name)}</b><em>${esc(it.en)}</em></div>
        <div class="ss-desc">${esc(it.desc || '')}</div>
        <div class="ss-meta">${esc(it.source_name)} · ${esc(it.author || '')}${it.license ? ' · ' + esc(it.license) : ''}</div>
        ${it.builtin ? '' : `<div class="ss-meta">核心 · ${esc(CORE_ZH[it.coreKind] || '默认丝线')}</div>`}
        <div class="ss-foot-row">${action}</div>
      </div>`;
    }).join('');
    const warn = Object.keys(errors).length ? `<div class="ss-desc" style="margin-bottom:8px">部分来源暂不可用：${esc(Object.entries(errors).map(([k, v]) => k + ' ' + v).join('；'))}</div>` : '';
    return `<div class="ss-bar">
        <input id="ssQuery" data-keep="1" placeholder="搜索皮肤：德古拉、森林、摩卡、park…" value="${esc(query)}">
        ${sourceChips()}
        <button type="button" class="ss-btn ghost" data-ss="refresh" ${loading ? 'disabled' : ''}>${loading ? '刷新中…' : '刷新目录'}</button>
      </div>${warn}
      ${L.length ? `<div class="ss-grid">${cards}</div>` : `<div class="ss-empty">没有找到匹配的皮肤。<br>换一个关键词，或点「刷新目录」重新联网获取。</div>`}`;
  }

  function linkBody() {
    return `<div class="ss-sec"><h4>通过链接安装</h4>
        <p>粘贴皮肤包 JSON 的直链；GitHub 的页面链接会自动转成 raw 下载链接。下载后会校验配色字段再保存到本地。</p>
        <div class="ss-row"><input id="ssUrl" data-keep="1" placeholder="https://example.com/skin.json 或 https://github.com/用户/仓库/blob/main/skin.json"><button type="button" class="ss-btn" data-ss="url">下载安装</button></div>
      </div>
      <div class="ss-sec"><h4>从本地文件导入</h4>
        <p>适用于别人分享的皮肤包 JSON，或从另一台电脑复制过来的 *.json 文件。</p>
        <input type="file" id="ssFile" accept=".json,application/json" hidden>
        <div class="ss-row"><button type="button" class="ss-btn ghost" data-ss="pickfile">选择 JSON 文件…</button><span class="ss-meta">单文件不超过 128 KB</span></div>
      </div>
      <div class="ss-sec"><h4>自定义配色</h4>
        <p>选三个颜色即可生成一套新的皮肤：主色决定光环与控件，辅色决定核心粒子与强调，背景色决定底色。系统会自动推导其余 13 个配色角色。</p>
        <div class="ss-row" style="margin-bottom:9px">
          <input id="ssName" data-keep="1" placeholder="皮肤名称，例如：极光">
          <input id="ssEn" data-keep="1" placeholder="英文名（可选），例如 AURORA" style="max-width:200px">
        </div>
        <div class="ss-row" style="margin-bottom:9px">
          <label class="ss-color">主色 <input type="color" id="ssPri" value="#7fdbff"></label>
          <label class="ss-color">辅色 <input type="color" id="ssAcc" value="#ffae6b"></label>
          <label class="ss-color">背景 <input type="color" id="ssBg" value="#040a10"></label>
          <label class="ss-color">核心 <select id="ssCore" class="ss-sel">
            <option value="">自动（默认丝线）</option><option value="nebula">星云</option><option value="neural">星环</option>
            <option value="forge">熔炉</option><option value="ion">离子</option><option value="works">织造</option>
            <option value="factory">工坊</option><option value="spider">作战室</option><option value="ops">图纸</option>
            <option value="park">晶格园区（新）</option><option value="hq">光环总部（新）</option><option value="aurora">极光流幕（新）</option><option value="prism">棱镜晶体（新）</option><option value="map">3D 地图（新）</option><option value="brain">大脑（新）</option><option value="dragon">飞龙（新）</option></select></label>
          <button type="button" class="ss-btn" data-ss="custom">保存并应用</button>
        </div>
      </div>`;
  }

  function mineBody() {
    const mine = allSkins().filter(s => s.custom);
    if (!mine.length) return `<div class="ss-empty">还没有安装在线皮肤。<br>切到「在线皮肤库」挑一套下载，或到「链接与导入」粘贴链接。</div>`;
    return `<div class="ss-grid">${mine.map(sk => `<div class="ss-card">
        ${sw(sk.roles)}
        <div class="ss-name"><b>${esc(sk.name)}</b><em>${esc(sk.en)}</em></div>
        <div class="ss-desc">${esc(sk.desc || '已安装的在线皮肤')}</div>
        <div class="ss-meta">${esc(sk.author || '')}${sk.source ? ' · ' + esc(sk.source) : ''} · 核心 ${esc(CORE_ZH[sk.coreKind] || '默认丝线')}</div>
        <div class="ss-foot-row"><button type="button" class="ss-btn" data-ss="use" data-skin="${esc(sk.id)}">应用</button><button type="button" class="ss-btn danger" data-ss="remove" data-id="${esc(sk.id)}">删除</button></div>
      </div>`).join('')}</div>`;
  }

  function shell() {
    const tabs = [['online', '在线皮肤库'], ['link', '链接与导入'], ['mine', `已安装 ${allSkins().filter(s => s.custom).length}`]];
    const body = tab === 'online' ? onlineBody() : tab === 'link' ? linkBody() : mineBody();
    return `<div class="ss-wrap" role="dialog" aria-label="皮肤工坊">
      <div class="ss-hd"><div><b>皮肤工坊</b><span>开源皮肤在线下载 · 安装后自动加入皮肤列表（按 T 键可轮换）</span></div><button type="button" class="ss-x" data-ss="close">关闭 ESC</button></div>
      <div class="ss-tabs">${tabs.map(([k, label]) => `<button type="button" class="${tab === k ? 'on' : ''}" data-ss="tab" data-tab="${k}">${esc(label)}</button>`).join('')}</div>
      <div class="ss-body">${body}</div>
      <div class="ss-foot"><span class="${toastBad ? 'bad' : (toast ? 'ok' : '')}">${esc(toast || '数据源：DaisyUI（MIT）· Agent 战术大屏 · Catppuccin（MIT）')}</span><span>保存位置 ~/.jarvis/skins</span></div>
    </div>`;
  }

  function render() {
    if ($box.hidden) return;
    const ae = document.activeElement, aid = ae && ae.id ? ae.id : '', pos = (ae && ae.selectionStart != null) ? ae.selectionStart : null;
    $box.innerHTML = shell();
    if (aid) { const el = document.getElementById(aid); if (el) { try { el.focus(); if (pos != null && el.setSelectionRange) el.setSelectionRange(pos, pos); } catch (_) {} } }
  }

  function refresh(force) {
    loading = true; loadErr = ''; if (force) toast = '';
    render();
    if (!ssSend({ type: 'skin_catalog', refresh: !!force })) { loading = false; loadErr = '未连接到语音服务（127.0.0.1:8765），无法拉取在线皮肤目录'; render(); }
  }

  function startInstall(key) {
    if (!key) return;
    toast = ''; toastBad = false; busy[key] = true; prog[key] = { pct: 2, stage: 'connecting' }; render();
    const isUrl = /^https?:\/\//i.test(key);
    if (!ssSend(isUrl ? { type: 'skin_install', url: key } : { type: 'skin_install', key })) { delete busy[key]; delete prog[key]; toast = '未连接到语音服务，无法下载'; toastBad = true; render(); }
  }

  function close() { $box.hidden = true; }

  window.skinStoreOpen = function (t) {
    tab = t || 'online'; toast = ''; toastBad = false;
    $box.hidden = false; render();
    if (tab === 'online' && (!items || Date.now() - lastFetch > 5 * 60 * 1000)) refresh(false);
  };

  $box.addEventListener('click', e => {
    if (e.target === $box) return close();
    const t = e.target.closest('[data-ss]'); if (!t) return;
    const act = t.dataset.ss;
    if (act === 'close') return close();
    if (act === 'tab') { tab = t.dataset.tab; toast = ''; toastBad = false; render(); if (tab === 'online' && !items && !loading) refresh(false); return; }
    if (act === 'refresh') return refresh(true);
    if (act === 'filt') { filt = t.dataset.f; return render(); }
    if (act === 'install') return startInstall(t.dataset.key);
    if (act === 'use') {
      const id = t.dataset.skin;
      const sk = window.applySkin ? allSkins().find(s => s.id === id) : null; if (sk) { applySkin(id); toast = '已应用皮肤「' + sk.name + '」'; toastBad = false; render(); }
      return;
    }
    if (act === 'remove') {
      const id = t.dataset.id;
      if (!confirm('确定删除这套已安装的皮肤？')) return;
      toast = '正在删除…'; toastBad = false; render();
      if (!ssSend({ type: 'skin_remove', id })) { toast = '未连接到语音服务，无法删除'; toastBad = true; render(); }
      return;
    }
    if (act === 'pickfile') { const f = document.getElementById('ssFile'); if (f) f.click(); return; }
    if (act === 'url') {
      const el = document.getElementById('ssUrl'); const u = el ? el.value.trim() : '';
      if (!/^https?:\/\//i.test(u)) { toast = '请输入以 http:// 或 https:// 开头的链接'; toastBad = true; return render(); }
      return startInstall(u);
    }
    if (act === 'custom') {
      const nameEl = document.getElementById('ssName'), enEl = document.getElementById('ssEn');
      const name = nameEl ? nameEl.value.trim() : '';
      if (!name) { toast = '请先填写皮肤名称'; toastBad = true; return render(); }
      const pack = {
        id: 'my-' + Date.now().toString(36).slice(-5),
        name, en: (enEl && enEl.value.trim()) || name.toUpperCase(),
        author: '本地自定义', license: '自定义', source: 'custom',
        desc: '在「皮肤工坊 → 自定义配色」中生成',
        roles: {
          pri: hexToRgb(document.getElementById('ssPri').value),
          acc: hexToRgb(document.getElementById('ssAcc').value),
          bg: hexToRgb(document.getElementById('ssBg').value),
        },
        coreKind: (document.getElementById('ssCore') && document.getElementById('ssCore').value) || null,
      };
      toast = '正在保存自定义皮肤…'; toastBad = false; render();
      if (!ssSend({ type: 'skin_save', pack })) { toast = '未连接到语音服务，无法保存'; toastBad = true; render(); }
      return;
    }
  });

  $box.addEventListener('change', e => {
    if (e.target.id === 'ssFile' && e.target.files && e.target.files[0]) {
      const f = e.target.files[0];
      if (f.size > 128 * 1024) { toast = '文件超过 128 KB，可能不是皮肤包'; toastBad = true; return render(); }
      const rd = new FileReader();
      rd.onload = () => {
        toast = '正在导入「' + f.name + '」…'; toastBad = false; render();
        if (!ssSend({ type: 'skin_import', text: String(rd.result || '') })) { toast = '未连接到语音服务，无法导入'; toastBad = true; render(); }
      };
      rd.onerror = () => { toast = '读取文件失败'; toastBad = true; render(); };
      rd.readAsText(f, 'utf-8');
    }
  });

  $box.addEventListener('input', e => {
    if (e.target.id === 'ssQuery') { query = e.target.value; render(); }
  });
  $box.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
    else if (e.key === 'Enter' && e.target.id === 'ssUrl') { const t = $box.querySelector('[data-ss="url"]'); if (t) t.click(); }
  });
  addEventListener('keydown', e => {
    if (!e.metaKey && !e.ctrlKey && e.key === 'Escape' && !$box.hidden) { e.stopPropagation(); close(); }
  }, true);

  window.SKINSTORE = {
    open: window.skinStoreOpen,
    close,
    refresh,
    msg(m) {
      if (!m || m.type !== 'skins') return;
      if (m.kind === 'catalog') {
        loading = false;
        if (m.error) { loadErr = m.error; }
        else {
          items = m.items || []; sources = m.sources || []; errors = m.errors || {}; loadErr = ''; lastFetch = Date.now();
          if (tab === 'online' || !$box.hidden) render();
        }
        render();
      } else if (m.kind === 'progress') {
        if (m.stage === 'error') { delete prog[m.key]; delete busy[m.key]; }
        else prog[m.key] = { pct: m.pct || 0, stage: m.stage || '' };
        if (!$box.hidden) render();
      } else if (m.kind === 'done') {
        const k = m.key; delete busy[k]; delete prog[k];
        if (m.ok) {
          if (m.removed) {
            toast = '已删除皮肤'; toastBad = false;
            if (items) items.forEach(it => { if (it.id === k) it.installed = false; });
          } else {
            toast = '已安装「' + ((m.pack && m.pack.name) || k) + '」并已自动应用'; toastBad = false;
            if (items && m.pack) items.forEach(it => { if (it.id === m.pack.id) it.installed = true; });
          }
        } else {
          toast = '操作失败：' + (m.error || '未知错误'); toastBad = true;
        }
        if (!$box.hidden) render();
      }
    }
  };
})();
