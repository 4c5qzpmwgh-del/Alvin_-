// 主程式：分頁切換、全域狀態列、資料變更後的重繪、啟動時的檢查
import { getData, save } from './store.js';
import { monthKey, addMonths } from './rules.js';
import { toast, shout, checkMonthlyBudget } from './messages.js';
import { applyRecurring, checkBadges, streakInfo, reportCard, recurringSummary } from './insights.js';
import { $, money, onChange } from './ui.js';
import { initLedger, renderLedger } from './views/ledger.js';
import { initStats, renderStats, setStatsMonth } from './views/stats.js';
import { initGoals, renderGoalsPage } from './views/goals.js';
import { initFood, renderFood } from './views/food.js';
import { initInvest, renderInvest, maybeAutoRefreshQuotes } from './views/invest.js';
import { initSettings, renderSettings } from './views/settings.js';
import { initAutoSync } from './sync.js';

/* =========================================================
   分頁與轉場（交叉淡入淡出）
   ========================================================= */
const TABS = ['ledger', 'stats', 'goals', 'food', 'invest', 'settings'];
const RENDER = { ledger: renderLedger, stats: renderStats, goals: renderGoalsPage, food: renderFood, invest: renderInvest, settings: renderSettings };
let currentTab = 'ledger';
let switching = false;

function moveIndicator(btn) {
  const ind = document.querySelector('.nav-indicator');
  ind.style.width = `${btn.offsetWidth}px`;
  ind.style.height = `${btn.offsetHeight}px`;
  ind.style.transform = `translate(${btn.offsetLeft}px, ${btn.offsetTop}px)`;
}

function switchTab(name, { instant = false } = {}) {
  if (!TABS.includes(name) || name === currentTab || switching) return;
  const from = $(`tab-${currentTab}`), to = $(`tab-${name}`);

  document.querySelectorAll('.tab').forEach(b => {
    const on = b.dataset.tab === name;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', on);
    if (on) moveIndicator(b);
  });
  currentTab = name;
  history.replaceState(null, '', `#${name}`);
  RENDER[name]();
  if (name === 'invest') maybeAutoRefreshQuotes();

  if (instant || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    from.classList.remove('active'); to.classList.add('active');
    return;
  }
  switching = true;
  window.scrollTo({ top: 0 });
  from.classList.remove('active');
  from.classList.add('leaving');
  to.classList.add('active', 'entering');
  setTimeout(() => { from.classList.remove('leaving'); switching = false; }, 300);
  setTimeout(() => to.classList.remove('entering'), 600);
}

function initTabs() {
  document.querySelectorAll('.tab').forEach(b => b.addEventListener('click', () => switchTab(b.dataset.tab)));
  window.addEventListener('resize', () => moveIndicator(document.querySelector('.tab.active')));

  // 鍵盤：← → 切換分頁，1–6 直接跳頁
  document.addEventListener('keydown', e => {
    if (e.target.closest('input, select, textarea') || e.metaKey || e.ctrlKey || e.altKey) return;
    const i = TABS.indexOf(currentTab);
    if (e.key === 'ArrowRight') switchTab(TABS[Math.min(i + 1, TABS.length - 1)]);
    else if (e.key === 'ArrowLeft') switchTab(TABS[Math.max(i - 1, 0)]);
    else if (/^[1-6]$/.test(e.key)) switchTab(TABS[Number(e.key) - 1]);
  });

  // 手機：左右滑動切換
  let sx = 0, sy = 0;
  const stage = $('stage');
  stage.addEventListener('touchstart', e => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  stage.addEventListener('touchend', e => {
    if (e.target.closest('input, select, textarea, .chips, .quick-list, svg, .calendar, .chat-log, .menu-list')) return;
    const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) < 70 || Math.abs(dy) > Math.abs(dx) * 0.6) return;
    const i = TABS.indexOf(currentTab);
    switchTab(TABS[Math.max(0, Math.min(TABS.length - 1, i + (dx < 0 ? 1 : -1)))]);
  }, { passive: true });

  window.addEventListener('hashchange', () => switchTab(location.hash.slice(1)));
  const initial = location.hash.slice(1);
  if (TABS.includes(initial) && initial !== 'ledger') switchTab(initial, { instant: true });
  requestAnimationFrame(() => moveIndicator(document.querySelector('.tab.active')));
}

/* =========================================================
   側欄狀態
   ========================================================= */
function initClock() {
  const el = $('clock');
  const tick = () => { el.textContent = new Date().toLocaleTimeString('zh-TW', { hour12: false }); };
  tick(); setInterval(tick, 1000);
}

function setSyncState(kind, text) {
  const el = $('sync-state');
  el.className = `sync-state ${kind}`;
  el.lastElementChild.textContent = text;
}

function renderRailStreak() {
  const s = streakInfo(getData());
  $('rail-streak').innerHTML = getData().transactions.length
    ? `<span class="k">連續守住</span><b>${s.current}</b><span class="k">天 · 最佳 ${s.best}</span>` : '';
}

/* =========================================================
   資料變更 → 重繪 + 成就檢查
   ========================================================= */
function renderAll() {
  Object.values(RENDER).forEach(fn => fn());
  renderRailStreak();
}

function announceBadges({ low = false } = {}) {
  for (const b of checkBadges()) {
    shout('praise', 'BADGE · 成就解鎖', `「${b.name}」`, b.desc, {
      ms: 5000, low, onClick: () => switchTab('goals'),
    });
  }
}

onChange(() => {
  announceBadges(); // 先檢查成就，重繪時徽章才會是最新狀態
  renderAll();
});

/* =========================================================
   啟動時的提醒
   ========================================================= */
function onceToday(key) {
  const k = `ledger:${key}`;
  const today = new Date().toDateString();
  if (localStorage.getItem(k) === today) return false;
  localStorage.setItem(k, today);
  return true;
}

function startupChecks() {
  const data = getData();

  // 上個月的報告卡
  const last = addMonths(monthKey(), -1);
  if (data.reportSeen < last) {
    const r = reportCard(data, last);
    data.reportSeen = last;
    save({ touch: false });
    if (r) {
      toast(r.grade <= 'B' ? 'praise' : 'roast', `REPORT · ${Number(last.slice(5))} 月成績`, `${r.grade} · ${r.score} 分`, `${r.comment}\n點這裡看完整報告。`, {
        ms: 7000, low: true,
        onClick: () => { setStatsMonth(last); switchTab('stats'); renderStats(); },
      });
    }
  }

  checkMonthlyBudget(false);

  // 訂閱超過 30 天沒確認有在用
  const idle = recurringSummary(data).idle;
  if (idle.length && onceToday('idle-subs')) {
    const total = idle.reduce((s, r) => s + Number(r.amount), 0);
    toast('roast', 'SUBSCRIPTION', `${idle.length} 個訂閱可能沒在用`,
      `${idle.map(r => r.name).join('、')}，每月 ${money(total)}。沒在用就退訂吧。`, { ms: 7000, low: true });
  }

  announceBadges({ low: true });
}

/* =========================================================
   啟動
   ========================================================= */
initClock();
initLedger();
initStats();
initGoals();
initFood();
initInvest();
initSettings({ syncState: setSyncState });
renderAll();
initTabs();
// 先和雲端比對（最多等 6 秒），再補固定收支與啟動提醒，避免在同步前就產生本機變更
const synced = initAutoSync({
  state: setSyncState,
  toast,
  imported: () => { applyRecurring(); renderAll(); renderSettings(); },
});
Promise.race([synced, new Promise(r => setTimeout(r, 6000))]).then(() => {
  const added = applyRecurring();
  if (added) {
    renderAll();
    toast('info', 'RECURRING', `固定收支已自動入帳 ${added} 筆`, '', { ms: 4000, low: true });
  }
  setTimeout(startupChecks, 300);
  if (getData().investments.length) maybeAutoRefreshQuotes();
});

// 跨日時補上固定收支（App 一直開著的情況）
setInterval(() => { if (applyRecurring()) renderAll(); }, 30 * 60 * 1000);
