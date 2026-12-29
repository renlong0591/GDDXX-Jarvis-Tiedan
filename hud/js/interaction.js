'use strict';
/* ---------------- interaction ---------------- */
const sub = $('#subtitle'), stateText = $('#stateText'), badge = $('#badge'), input = $('#cmd');
const STATE_LABEL = { idle: '待命中', listening: '正在聆听…', thinking: '思考中…', speaking: '正在回答', boot: '启动中…' };
let closeT = null;
function openTalk() { clearTimeout(closeT); document.body.classList.add('talk'); }
function scheduleClose(ms = 6000) { clearTimeout(closeT); closeT = setTimeout(() => { if (state === 'idle' && document.activeElement !== input && !input.value && !(approvalBox && approvalBox.isConnected)) document.body.classList.remove('talk'); }, ms); }
let dormT = 0, dormAsked = false, dormHold = false;   /* asked: go to standby once 铁蛋系统 finishes speaking; hold: stay there until the next "铁蛋" */
/* Idle screensaver is configurable from 控制台 → 系统参数:
   idle_timeout in seconds (0 = never auto-standby), idle_keep_open = stay awake while any page/panel is open. */
const IDLE_CFG = { timeout: 120000, keep_open: true };
document.body.classList.remove('dormant');   /* 开机直接进入全功能界面，不停留在屏保状态 */
function idleActiveUI() {
  const cls = id => { const e = document.getElementById(id); return !!(e && e.classList.contains('on')); };
  const vis = id => { const e = document.getElementById(id); return !!(e && !e.hidden); };
  if (document.body.classList.contains('demo')) return true;
  if (cls('fw') || cls('brainWin') || vis('holoLib') || vis('emBox') || vis('syscfgPanel') || vis('llmPanel') || vis('menuPop')) return true;
  if (window.SHIP && SHIP.state.on) return true;
  if (window.RD && RD.state.on) return true;
  if (window.OP && OP.state.on) return true;
  if (window.MACH && MACH.on && MACH.mesh) return true;
  if (window.EW && EW.live()) return true;
  if (window.BW && BW.open) return true;
  if (approvalBox && approvalBox.isConnected) return true;
  if (document.activeElement === input || !!input.value) return true;
  return false;
}
function applyIdle(values) {
  if (!values) return;
  if (values.idle_timeout !== undefined) {
    const sec = Number(values.idle_timeout);
    IDLE_CFG.timeout = Number.isFinite(sec) && sec >= 0 ? Math.round(sec * 1000) : 120000;
  }
  if (values.idle_keep_open !== undefined) IDLE_CFG.keep_open = !!values.idle_keep_open;
  if (IDLE_CFG.timeout <= 0) {
    clearTimeout(dormT); dormHold = false; document.body.classList.remove('dormant');
  } else if (!document.body.classList.contains('dormant')) sleepUI();
}
function wakeUI() { if (dormHold) return; clearTimeout(dormT); document.body.classList.remove('dormant'); }
function dormNow() { clearTimeout(dormT); dormAsked = false; dormHold = true; holoHide(); document.body.classList.add('dormant'); }
function sleepUI() {                 /* back to the starfield once idle_timeout elapses with no active page */
  clearTimeout(dormT);
  if (IDLE_CFG.timeout <= 0) { dormHold = false; wakeUI(); return; }
  const busy = IDLE_CFG.keep_open && idleActiveUI();
  dormT = setTimeout(() => {
    if (IDLE_CFG.timeout <= 0) { dormHold = false; wakeUI(); return; }
    if (busy || state !== 'idle'
        || (window.SHIP && SHIP.state.on) || (window.BW && BW.open)
        || (document.getElementById('llmPanel') && !document.getElementById('llmPanel').hidden)
        || (document.getElementById('syscfgPanel') && !document.getElementById('syscfgPanel').hidden)
        || document.activeElement === input || !!input.value
        || (approvalBox && approvalBox.isConnected)) { sleepUI(); return; }
    holoHide(); document.body.classList.add('dormant');
  }, busy ? 5000 : IDLE_CFG.timeout);
}
addEventListener('keydown', e => { if (!e.metaKey && !e.ctrlKey && document.body.classList.contains('dormant')) { dormHold = false; wakeUI(); sleepUI(); } }, true);
addEventListener('pointerdown', () => { if (document.body.classList.contains('dormant')) { dormHold = false; wakeUI(); sleepUI(); } }, true);
function setState(s) { if (dormAsked && s !== 'speaking' && s !== 'thinking') dormNow(); if (s === 'listening' || s === 'thinking' || s === 'speaking') wakeUI(); else if (s === 'idle' && !document.body.classList.contains('dormant')) sleepUI(); state = s; document.body.dataset.state = s; stateText.textContent = STATE_LABEL[s]; badge.textContent = s === 'listening' ? 'LISTENING' : 'THINKING'; if (s === 'listening' || s === 'thinking' || s === 'speaking') openTalk(); else if (s === 'idle') scheduleClose(); }
let typeTimer = null;
