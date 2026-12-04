import {
  getData, save, replaceData, normalize, upsertTransaction, deleteTransaction,
  upsertInvestment, deleteInvestment, getToken, setToken,
  EXPENSE_CATEGORIES, INCOME_CATEGORIES, DEFAULT_PROXY,
} from './store.js';
import { monthKey, txInMonth, classify, monthStats, daysInMonth } from './rules.js';
import { toast, reactToExpense, checkMonthlyBudget, monthVerdict } from './messages.js';
import { refreshAll, sparkline } from './quotes.js';
import { uploadToCloud, downloadFromCloud } from './cloud.js';

const $ = id => document.getElementById(id);
const money = n => (n < 0 ? '−' : '') + Math.abs(Math.round(n)).toLocaleString('zh-TW');
const signed = n => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(Math.round(n)).toLocaleString('zh-TW');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const today = () => {
  const d = new Date();
  return `${monthKey(d)}-${String(d.getDate()).padStart(2, '0')}`;
};
const WEEK = ['日', '一', '二', '三', '四', '五', '六'];
const PALETTE = ['#f2a93b', '#5fd3a0', '#7aa7ff', '#ff6b5b', '#c49bff', '#e8e6e1', '#4fc3d9', '#8b8d90'];

const ICON = {
  edit: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M11 2.5l2.5 2.5L6 12.5H3.5V10z"/></svg>',
  del: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.5 8.5h6l.5-8.5"/></svg>',
};

/* =========================================================
   數字動畫
   ========================================================= */
function setNum(el, value, fmt = money, cls) {
  const from = Number(el.dataset.v ?? 0);
  el.dataset.v = value;
  if (cls !== undefined) el.className = `v ${cls}`;
  if (from === value) { el.textContent = fmt(value); return; }
  const t0 = performance.now(), dur = 700;
  const step = t => {
    const p = Math.min(1, (t - t0) / dur);
    const e = 1 - Math.pow(1 - p, 4);
    el.textContent = fmt(from + (value - from) * e);
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/* =========================================================
   分頁與轉場
   ========================================================= */
const TABS = ['ledger', 'stats', 'invest', 'settings'];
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
  const dir = TABS.indexOf(name) > TABS.indexOf(currentTab) ? 1 : -1;
  const stage = $('stage');

  document.querySelectorAll('.tab').forEach(b => {
    const on = b.dataset.tab === name;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', on);
    if (on) moveIndicator(b);
  });
  currentTab = name;
  history.replaceState(null, '', `#${name}`);
  render(name);

  if (instant || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    from.classList.remove('active'); to.classList.add('active');
    return;
  }
  switching = true;
  stage.style.setProperty('--dir', dir);
  stage.classList.remove('switching'); void stage.offsetWidth; stage.classList.add('switching');

  from.classList.remove('active');
  from.classList.add('leaving');
  setTimeout(() => {
    from.classList.remove('leaving');
    to.classList.add('active', 'entering');
    window.scrollTo({ top: 0 });
    setTimeout(() => { to.classList.remove('entering'); switching = false; }, 1100);
  }, 260);

  if (name === 'invest') maybeAutoRefreshQuotes();
}

function initTabs() {
  document.querySelectorAll('.tab').forEach(b => b.addEventListener('click', () => switchTab(b.dataset.tab)));
  window.addEventListener('resize', () => moveIndicator(document.querySelector('.tab.active')));

  // 鍵盤：← → 切換分頁，1–4 直接跳頁
  document.addEventListener('keydown', e => {
    if (e.target.closest('input, select, textarea') || e.metaKey || e.ctrlKey || e.altKey) return;
    const i = TABS.indexOf(currentTab);
    if (e.key === 'ArrowRight') switchTab(TABS[Math.min(i + 1, TABS.length - 1)]);
    else if (e.key === 'ArrowLeft') switchTab(TABS[Math.max(i - 1, 0)]);
    else if (/^[1-4]$/.test(e.key)) switchTab(TABS[Number(e.key) - 1]);
  });

  // 手機：左右滑動切換
  let sx = 0, sy = 0;
  const stage = $('stage');
  stage.addEventListener('touchstart', e => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  stage.addEventListener('touchend', e => {
    if (e.target.closest('input, select, .chips, svg')) return;
    const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) < 70 || Math.abs(dy) > Math.abs(dx) * 0.6) return;
    const i = TABS.indexOf(currentTab);
    switchTab(TABS[Math.max(0, Math.min(TABS.length - 1, i + (dx < 0 ? 1 : -1)))]);
  }, { passive: true });

  const initial = location.hash.slice(1);
  if (TABS.includes(initial) && initial !== 'ledger') switchTab(initial, { instant: true });
  requestAnimationFrame(() => moveIndicator(document.querySelector('.tab.active')));
}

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

/* =========================================================
   01 記賬
   ========================================================= */
let txCategory = EXPENSE_CATEGORIES[0];
let txFilter = 'all';

const txType = () => document.querySelector('input[name="tx-type"]:checked').value;

function renderChips() {
  const cats = txType() === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  if (!cats.includes(txCategory)) txCategory = cats[0];
  $('tx-category').innerHTML = cats.map(c =>
    `<button type="button" class="chip${c === txCategory ? ' on' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('');
  updateLimitHint();
}

function updateLimitHint() {
  const el = $('tx-limit-hint');
  const amount = Number($('tx-amount').value);
  if (txType() !== 'expense') { el.textContent = ''; el.className = 'limit-hint'; return; }
  const limit = Number(getData().settings.rules[txCategory]) || 0;
  if (!limit) { el.textContent = `${txCategory} · 未設定每筆上限`; el.className = 'limit-hint'; return; }
  if (!amount) { el.textContent = `${txCategory} · 每筆上限 ${money(limit)}`; el.className = 'limit-hint'; return; }
  const c = classify({ type: 'expense', category: txCategory, amount }, getData().settings.rules);
  el.textContent = c.level === 'waste'
    ? `超出上限 ${money(c.over)} · 將被判定為不必要消費`
    : c.level === 'saving' ? `低於上限 ${Math.round((1 - c.ratio) * 100)}% · 節省` : `上限 ${money(limit)} 內 · 正常`;
  el.className = `limit-hint ${c.level === 'waste' ? 'over' : 'ok'}`;
}

function resetTxForm() {
  $('tx-form').reset();
  $('tx-id').value = '';
  $('tx-date').value = today();
  $('tx-form-title').textContent = '新增記錄';
  $('tx-submit').textContent = '記一筆';
  $('tx-cancel').hidden = true;
  document.querySelectorAll('.tx.editing').forEach(el => el.classList.remove('editing'));
  renderChips();
}

function startEditTx(id) {
  const t = getData().transactions.find(x => x.id === id);
  if (!t) return;
  $('tx-id').value = t.id;
  $(`tx-type-${t.type}`).checked = true;
  txCategory = t.category;
  $('tx-amount').value = t.amount;
  $('tx-date').value = t.date;
  $('tx-note').value = t.note || '';
  $('tx-form-title').textContent = '編輯記錄';
  $('tx-submit').textContent = '儲存變更';
  $('tx-cancel').hidden = false;
  renderChips();
  document.querySelectorAll('.tx').forEach(el => el.classList.toggle('editing', el.dataset.id === id));
  $('tx-form').scrollIntoView({ behavior: 'smooth', block: 'start' });
  $('tx-amount').focus({ preventScroll: true });
}

function removeTx(id, rowEl) {
  const t = getData().transactions.find(x => x.id === id);
  if (!t) return;
  const done = () => {
    deleteTransaction(id);
    if ($('tx-id').value === id) resetTxForm();
    renderLedger();
    toast('info', 'DELETED', `已刪除：${t.category} ${money(t.amount)}`, '點這裡復原', {
      ms: 6000,
      onClick: () => { upsertTransaction(t); renderLedger(); },
    });
  };
  if (rowEl) { rowEl.classList.add('removing'); setTimeout(done, 320); } else done();
}

function renderLedger() {
  const data = getData();
  const month = $('ledger-month').value || monthKey();
  const st = monthStats(data, month);

  setNum($('sum-income'), st.income);
  setNum($('sum-expense'), st.expense);
  setNum($('sum-balance'), st.balance, signed, st.balance >= 0 ? 'pos' : 'neg');
  setNum($('sum-budget-left'), st.budgetLeft, money, st.budgetLeft < 0 ? 'neg' : '');
  const bar = $('budget-bar');
  bar.style.width = `${Math.min(100, st.budgetRatio * 100)}%`;
  bar.className = `meter-fill${st.budgetRatio > 1 ? ' over' : st.budgetRatio >= 0.8 ? ' warn' : ''}`;

  let list = txInMonth(data.transactions, month)
    .map(t => ({ t, c: classify(t, data.settings.rules) }))
    .filter(({ t, c }) => txFilter === 'all' || (txFilter === 'waste' ? c.level === 'waste' : t.type === txFilter))
    .sort((a, b) => b.t.date.localeCompare(a.t.date) || (b.t.id > a.t.id ? 1 : -1));

  const groups = new Map();
  for (const row of list) {
    if (!groups.has(row.t.date)) groups.set(row.t.date, []);
    groups.get(row.t.date).push(row);
  }
  let html = '', i = 0;
  for (const [date, rows] of groups) {
    const d = new Date(`${date}T00:00:00`);
    const net = rows.reduce((s, { t }) => s + (t.type === 'income' ? 1 : -1) * Number(t.amount), 0);
    html += `<li class="tx-day"><span>${date.slice(5).replace('-', '.')}　週${WEEK[d.getDay()]}</span><span>${signed(net)}</span></li>`;
    for (const { t, c } of rows) {
      const cls = t.type === 'income' ? 'income' : c.level;
      const label = t.type === 'income' ? '收入' : c.label;
      html += `<li class="tx ${cls}" data-id="${esc(t.id)}" style="animation-delay:${Math.min(i++, 12) * 25}ms">
        <span class="bar"></span>
        <div class="main"><div class="cat">${esc(t.category)}</div><div class="meta">${esc(t.note) || '—'}</div></div>
        <div class="amt ${t.type === 'income' ? 'pos' : ''}">${t.type === 'income' ? '+' : '−'}${money(t.amount)}<small>${esc(label)}</small></div>
        <div class="ops">
          <button class="icon-btn" data-act="edit" aria-label="編輯">${ICON.edit}</button>
          <button class="icon-btn del" data-act="del" aria-label="刪除">${ICON.del}</button>
        </div>
      </li>`;
    }
  }
  $('tx-list').innerHTML = html;
  $('tx-empty').hidden = list.length > 0;
  $('tx-empty').textContent = txFilter === 'all' ? '本月尚無記錄' : '沒有符合條件的記錄';
}

function initLedger() {
  $('ledger-month').value = monthKey();
  $('tx-date').value = today();
  renderChips();

  document.querySelectorAll('input[name="tx-type"]').forEach(r => r.addEventListener('change', renderChips));
  $('tx-category').addEventListener('click', e => {
    const b = e.target.closest('.chip');
    if (!b) return;
    txCategory = b.dataset.cat;
    renderChips();
  });
  $('tx-amount').addEventListener('input', updateLimitHint);

  $('tx-form').addEventListener('submit', e => {
    e.preventDefault();
    const amount = Number($('tx-amount').value);
    if (!(amount > 0)) { $('tx-amount').focus(); return; }
    const id = $('tx-id').value;
    const tx = {
      id: id || undefined,
      type: txType(),
      amount,
      category: txCategory,
      date: $('tx-date').value || today(),
      note: $('tx-note').value.trim(),
    };
    upsertTransaction(tx);
    if (tx.type === 'expense') reactToExpense(tx);
    else toast('praise', 'INCOME', `入帳 ${money(amount)}`, '收入記好了，記得先存再花。', { ms: 4000 });
    if (!tx.date.startsWith($('ledger-month').value)) $('ledger-month').value = tx.date.slice(0, 7);
    resetTxForm();
    renderLedger();
  });
  $('tx-cancel').addEventListener('click', resetTxForm);
  $('ledger-month').addEventListener('change', renderLedger);

  document.querySelector('#tab-ledger .filter').addEventListener('click', e => {
    const b = e.target.closest('.f');
    if (!b) return;
    txFilter = b.dataset.filter;
    document.querySelectorAll('#tab-ledger .f').forEach(x => x.classList.toggle('active', x === b));
    renderLedger();
  });

  $('tx-list').addEventListener('click', e => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const row = btn.closest('.tx');
    if (btn.dataset.act === 'edit') startEditTx(row.dataset.id);
    else removeTx(row.dataset.id, row);
  });
}

/* =========================================================
   02 統計
   ========================================================= */
function renderDonut(byCategory, total) {
  const svg = $('st-donut');
  const entries = Object.entries(byCategory).sort((a, b) => b[1] - a[1]);
  const R = 48, C = 2 * Math.PI * R;
  let offset = 0;
  let html = `<circle cx="60" cy="60" r="${R}" stroke="var(--line)" />`;
  entries.forEach(([, v], i) => {
    const len = total ? (v / total) * C : 0;
    const gap = entries.length > 1 ? Math.min(1.5, len / 3) : 0;
    html += `<circle cx="60" cy="60" r="${R}" stroke="${PALETTE[i % PALETTE.length]}"
      stroke-dasharray="0 ${C}" data-dash="${Math.max(0, len - gap)} ${C}" stroke-dashoffset="${-offset}" />`;
    offset += len;
  });
  html += `<text x="60" y="57" text-anchor="middle" font-size="7" fill="var(--muted)" style="letter-spacing:.2em">TOTAL</text>
           <text x="60" y="70" text-anchor="middle" font-size="12">${money(total)}</text>`;
  svg.innerHTML = html;
  requestAnimationFrame(() => requestAnimationFrame(() =>
    svg.querySelectorAll('circle[data-dash]').forEach(c => c.setAttribute('stroke-dasharray', c.dataset.dash))));

  $('st-categories').innerHTML = entries.length
    ? entries.map(([k, v], i) => `<li><span class="sw" style="background:${PALETTE[i % PALETTE.length]}"></span>
        <span>${esc(k)}</span><span class="n">${money(v)}</span><span class="p">${Math.round(v / total * 100)}%</span></li>`).join('')
    : '<li class="muted" style="display:block">尚無支出</li>';
}

function renderDaily(byDay, month) {
  const n = daysInMonth(month);
  const vals = Array.from({ length: n }, (_, i) => byDay[i + 1] || 0);
  const max = Math.max(...vals, 1);
  const W = 700, H = 170, pad = 18, bw = (W / n) * 0.62;
  const limit = Number(getData().settings.monthlyBudget) / n;
  const isNow = month === monthKey();
  const todayN = new Date().getDate();
  let bars = '';
  vals.forEach((v, i) => {
    const h = (v / Math.max(max, limit || 0)) * (H - pad);
    const x = (W / n) * i + (W / n - bw) / 2;
    const over = limit && v > limit;
    const fill = over ? 'var(--neg)' : (isNow && i + 1 === todayN) ? 'var(--accent)' : 'var(--text-2)';
    bars += `<rect x="${x.toFixed(1)}" y="${H - pad}" width="${bw.toFixed(1)}" height="0" data-y="${(H - pad - h).toFixed(1)}" data-h="${h.toFixed(1)}" fill="${fill}" opacity="${v ? (over ? 1 : .75) : .15}"><title>${i + 1} 日：${money(v)}</title></rect>`;
    if ((i + 1) % 5 === 0 || i === 0) bars += `<text x="${(x + bw / 2).toFixed(1)}" y="${H}" text-anchor="middle">${i + 1}</text>`;
  });
  let guide = '';
  if (limit) {
    const y = H - pad - (limit / Math.max(max, limit)) * (H - pad);
    guide = `<line x1="0" x2="${W}" y1="${y}" y2="${y}" stroke="var(--accent)" stroke-dasharray="3 4" stroke-width="1" opacity=".6"/>
             <text x="${W}" y="${y - 5}" text-anchor="end" style="fill:var(--accent)">日均預算 ${money(limit)}</text>`;
  }
  $('st-daily').innerHTML = `<svg viewBox="0 0 ${W} ${H + 4}" preserveAspectRatio="none">${guide}${bars}</svg>`;
  requestAnimationFrame(() => requestAnimationFrame(() =>
    $('st-daily').querySelectorAll('rect').forEach(r => { r.setAttribute('y', r.dataset.y); r.setAttribute('height', r.dataset.h); })));

  const days = isNow ? todayN : n;
  const total = vals.reduce((a, b) => a + b, 0);
  $('st-daily-avg').textContent = `日均 ${money(total / days)}`;
}

function renderStats() {
  const data = getData();
  const month = $('stats-month').value || monthKey();
  const st = monthStats(data, month);
  setNum($('st-expense'), st.expense);
  setNum($('st-income'), st.income);
  setNum($('st-balance'), st.balance, signed, st.balance >= 0 ? 'pos' : 'neg');
  setNum($('st-wasted'), st.wasted);

  const v = monthVerdict(st);
  $('st-verdict').className = `verdict ${v.tone}`;
  $('st-verdict').innerHTML = `<p>${esc(v.text)}</p>`;

  renderDonut(st.byCategory, st.expense);

  $('st-check-summary').innerHTML = `
    <div><b class="pos">${st.counts.saving}</b><span>節省</span></div>
    <div><b>${st.counts.normal}</b><span>正常</span></div>
    <div><b class="neg">${st.counts.waste}</b><span>不必要</span></div>`;
  $('st-flagged').innerHTML = st.flagged.length
    ? st.flagged.map(({ tx, c }) => `<li>
        <span>${esc(tx.category)} ${money(tx.amount)} <span class="muted">/ 上限 ${money(c.limit)}</span></span>
        <span class="o">+${money(c.over)}</span>
        <span class="d">${tx.date.slice(5)} · ${esc(tx.note) || '無備註'}</span></li>`).join('')
    : '<li><span class="ok-line">沒有不必要的消費。</span></li>';

  renderDaily(st.byDay, month);
}

function initStats() {
  $('stats-month').value = monthKey();
  $('stats-month').addEventListener('change', renderStats);
}

/* =========================================================
   03 投資
   ========================================================= */
const KIND = { stock: 'STOCK', etf: 'ETF', fund: 'FUND' };

function fxRate(currency) {
  if (!currency || currency === 'TWD') return 1;
  return getData().quotes[`FX:${currency}`]?.price || null;
}

function holdingCalc(inv) {
  const q = getData().quotes[inv.symbol.toUpperCase()];
  const price = Number(inv.manualPrice) || q?.price || null;
  const currency = q?.currency || 'TWD';
  const rate = fxRate(currency) ?? 1;
  const cost = inv.units * inv.costPrice * rate;
  const value = price != null ? inv.units * price * rate : null;
  const chg = q?.price && q?.prevClose ? (q.price - q.prevClose) / q.prevClose : null;
  return { q, price, currency, cost, value, pl: value != null ? value - cost : null, chg, manual: !!Number(inv.manualPrice) };
}

function renderInvest() {
  const data = getData();
  let cost = 0, value = 0;
  const rows = data.investments.map(inv => {
    const h = holdingCalc(inv);
    cost += h.cost;
    value += h.value ?? h.cost;
    return { inv, h };
  });
  const pl = value - cost;
  setNum($('inv-cost'), cost);
  setNum($('inv-value'), value);
  setNum($('inv-pl'), pl, signed, pl > 0 ? 'up' : pl < 0 ? 'down' : '');
  setNum($('inv-roi'), cost ? (pl / cost) * 100 : 0, n => `${n > 0 ? '+' : ''}${n.toFixed(2)}%`, pl > 0 ? 'up' : pl < 0 ? 'down' : '');

  const head = rows.length ? `<div class="holding holding-head"><span>標的</span><span>現價 / 漲跌</span><span>近一月</span><span>市值 (TWD)</span><span>損益</span><span></span></div>` : '';
  $('inv-list').innerHTML = head + rows.map(({ inv, h }, i) => {
    const chgCls = h.chg > 0 ? 'up' : h.chg < 0 ? 'down' : 'muted';
    const plCls = h.pl > 0 ? 'up' : h.pl < 0 ? 'down' : '';
    const plPct = h.pl != null && h.cost ? ` <small>${(h.pl / h.cost * 100).toFixed(2)}%</small>` : '';
    return `<div class="holding" data-id="${esc(inv.id)}" style="animation-delay:${i * 40}ms">
      <div><span class="sym">${esc(inv.symbol)}</span><span class="kind">${KIND[inv.kind] || ''}</span>
        <div class="nm">${esc(inv.name || h.q?.name || '')} · ${inv.units} 單位 @ ${inv.costPrice}</div></div>
      <div class="px">${h.price != null ? h.price.toLocaleString('zh-TW', { maximumFractionDigits: 4 }) : '—'}
        <small class="${chgCls}">${h.manual ? '手動價格' : h.chg != null ? `${h.chg > 0 ? '▲' : h.chg < 0 ? '▼' : ''} ${(h.chg * 100).toFixed(2)}%` : '尚未取得'}</small></div>
      <div class="spark">${sparkline(h.q?.history, 140, 36)}</div>
      <div class="px mv">${h.value != null ? money(h.value) : '—'}<small class="muted">${h.currency === 'TWD' ? 'TWD' : `${h.currency} → TWD`}</small></div>
      <div class="px ${plCls}">${h.pl != null ? signed(h.pl) : '—'}${plPct}</div>
      <div class="ops">
        <button class="icon-btn" data-act="edit" aria-label="編輯">${ICON.edit}</button>
        <button class="icon-btn del" data-act="del" aria-label="刪除">${ICON.del}</button>
      </div></div>`;
  }).join('');
  $('inv-empty').hidden = rows.length > 0;

  const times = Object.values(data.quotes).map(q => q.updated).filter(Boolean).sort();
  $('inv-status').textContent = times.length
    ? `報價更新於 ${new Date(times.at(-1)).toLocaleString('zh-TW', { hour12: false })}` : '';
}

function resetInvForm() {
  $('inv-form').reset();
  $('inv-id').value = '';
  $('inv-form-title').textContent = '新增持倉';
  $('inv-submit').textContent = '加入持倉';
  $('inv-cancel').hidden = true;
}

let refreshing = false;
async function doRefreshQuotes({ silent = false } = {}) {
  if (refreshing || !getData().investments.length) return;
  refreshing = true;
  const btn = $('inv-refresh');
  btn.disabled = true;
  btn.textContent = '更新中…';
  try {
    const { ok, failed } = await refreshAll((d, n) => { btn.textContent = `更新中 ${d}/${n}`; });
    renderInvest();
    if (failed.length) {
      toast('roast', 'QUOTE ERROR', `${failed.length} 個標的抓取失敗`,
        failed.map(f => `${f.symbol}：${f.error}`).join('\n') + '\n可改用手動價格，或在設定頁更換報價代理。', { ms: 9000 });
    } else if (!silent) {
      toast('info', 'QUOTES', `已更新 ${ok} 個標的的最新報價`, '', { ms: 3500 });
    }
  } finally {
    refreshing = false;
    btn.disabled = false;
    btn.textContent = '更新報價';
  }
}

function maybeAutoRefreshQuotes() {
  const data = getData();
  const stale = data.investments.some(inv => {
    const q = data.quotes[inv.symbol.toUpperCase()];
    return !q || Date.now() - new Date(q.updated).getTime() > 30 * 60 * 1000;
  });
  if (stale) doRefreshQuotes({ silent: true });
}

function initInvest() {
  $('inv-form').addEventListener('submit', e => {
    e.preventDefault();
    const symbol = $('inv-symbol').value.trim().toUpperCase();
    if (!symbol) return;
    const isNew = !$('inv-id').value;
    upsertInvestment({
      id: $('inv-id').value || undefined,
      symbol,
      name: $('inv-name').value.trim(),
      kind: $('inv-kind').value,
      units: Number($('inv-units').value) || 0,
      costPrice: Number($('inv-cost-price').value) || 0,
      manualPrice: $('inv-manual').value ? Number($('inv-manual').value) : null,
    });
    resetInvForm();
    renderInvest();
    toast('info', 'PORTFOLIO', isNew ? `已加入 ${symbol}` : `已更新 ${symbol}`, '', { ms: 3000 });
    if (isNew) doRefreshQuotes({ silent: true });
  });
  $('inv-cancel').addEventListener('click', resetInvForm);
  $('inv-refresh').addEventListener('click', () => doRefreshQuotes());
  $('inv-list').addEventListener('click', e => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const id = btn.closest('.holding').dataset.id;
    const inv = getData().investments.find(x => x.id === id);
    if (!inv) return;
    if (btn.dataset.act === 'del') {
      if (!confirm(`確定刪除 ${inv.symbol}？`)) return;
      deleteInvestment(id);
      renderInvest();
      return;
    }
    $('inv-id').value = inv.id;
    $('inv-symbol').value = inv.symbol;
    $('inv-name').value = inv.name || '';
    $('inv-kind').value = inv.kind;
    $('inv-units').value = inv.units;
    $('inv-cost-price').value = inv.costPrice;
    $('inv-manual').value = inv.manualPrice ?? '';
    $('inv-form-title').textContent = `編輯 ${inv.symbol}`;
    $('inv-submit').textContent = '儲存變更';
    $('inv-cancel').hidden = false;
    $('inv-form').scrollIntoView({ behavior: 'smooth' });
  });
}

/* =========================================================
   04 設定 / 雲端
   ========================================================= */
function renderSettings() {
  const s = getData().settings;
  $('set-budget').value = s.monthlyBudget || '';
  $('set-rules').innerHTML = EXPENSE_CATEGORIES.map(c =>
    `<label class="rule"><span>${esc(c)}</span><input type="number" min="0" step="1" data-cat="${esc(c)}" value="${s.rules[c] ?? ''}" placeholder="不檢核" /></label>`).join('');
  $('set-notify').checked = !!s.notify;
  $('set-roast').checked = s.roast !== false;
  $('set-proxy').value = s.proxy || DEFAULT_PROXY;
  $('cloud-token').value = getToken();
  $('cloud-gist').value = s.gistId || '';
}

function cloudStatus(msg, kind = '') {
  $('cloud-status').textContent = msg;
  $('cloud-status').style.color = kind === 'err' ? 'var(--neg)' : kind === 'ok' ? 'var(--pos)' : '';
}

function renderAll() {
  renderLedger(); renderStats(); renderInvest(); renderSettings();
}

function initSettings() {
  $('settings-form').addEventListener('submit', async e => {
    e.preventDefault();
    const s = getData().settings;
    s.monthlyBudget = Number($('set-budget').value) || 0;
    s.rules = {};
    document.querySelectorAll('#set-rules input').forEach(i => { if (Number(i.value) > 0) s.rules[i.dataset.cat] = Number(i.value); });
    s.roast = $('set-roast').checked;
    s.notify = $('set-notify').checked;
    if (s.notify && 'Notification' in window && Notification.permission === 'default') {
      const p = await Notification.requestPermission();
      if (p !== 'granted') { s.notify = false; $('set-notify').checked = false; toast('roast', 'NOTICE', '瀏覽器拒絕了通知權限', '將只使用畫面內通知。'); }
    }
    save();
    renderAll();
    toast('info', 'SETTINGS', '設定已儲存', '', { ms: 3000 });
  });

  $('proxy-save').addEventListener('click', () => {
    getData().settings.proxy = $('set-proxy').value.trim() || DEFAULT_PROXY;
    save();
    toast('info', 'PROXY', '報價代理已更新', '', { ms: 3000 });
  });

  const syncInputs = () => {
    setToken($('cloud-token').value.trim());
    getData().settings.gistId = $('cloud-gist').value.trim();
    save();
  };

  $('cloud-save').addEventListener('click', async () => {
    syncInputs();
    cloudStatus('上傳中…'); setSyncState('busy', '同步中');
    try {
      const gist = await uploadToCloud();
      $('cloud-gist').value = gist.id;
      cloudStatus(`已上傳 · ${new Date().toLocaleString('zh-TW', { hour12: false })}`, 'ok');
      setSyncState('ok', '已同步雲端');
      toast('praise', 'CLOUD', '資料已上傳到雲端', `Gist ID：${gist.id}\n換裝置時貼上此 ID 即可導入。`, { ms: 7000 });
    } catch (err) {
      cloudStatus(err.message, 'err'); setSyncState('err', '同步失敗');
    }
  });

  $('cloud-load').addEventListener('click', async () => {
    syncInputs();
    if (!confirm('從雲端導入會覆蓋這台裝置上的資料，確定嗎？')) return;
    cloudStatus('下載中…'); setSyncState('busy', '同步中');
    try {
      const d = await downloadFromCloud($('cloud-gist').value);
      renderAll();
      cloudStatus(`已導入 ${d.transactions.length} 筆記錄、${d.investments.length} 筆投資`, 'ok');
      setSyncState('ok', '已同步雲端');
    } catch (err) {
      cloudStatus(err.message, 'err'); setSyncState('err', '同步失敗');
    }
  });

  $('file-export').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(getData(), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `ledger-backup-${today()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });

  $('file-import').addEventListener('change', async e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = normalize(JSON.parse(await file.text()));
      if (!confirm(`將導入 ${parsed.transactions.length} 筆記錄、${parsed.investments.length} 筆投資，並覆蓋目前資料。確定嗎？`)) return;
      replaceData(parsed);
      renderAll();
      toast('praise', 'IMPORT', '資料已導入', '', { ms: 3500 });
    } catch (err) {
      toast('roast', 'IMPORT ERROR', '檔案無法讀取', err.message);
    }
  });
}

/* =========================================================
   啟動
   ========================================================= */
function render(name) {
  ({ ledger: renderLedger, stats: renderStats, invest: renderInvest, settings: renderSettings })[name]?.();
}

initClock();
initLedger();
initStats();
initInvest();
initSettings();
renderAll();
initTabs();
if (getData().settings.gistId && getToken()) setSyncState('ok', '雲端已設定');
setTimeout(() => checkMonthlyBudget(false), 900);
if (getData().investments.length) maybeAutoRefreshQuotes();
