// 01 記賬：記錄表單、快速記帳、明細（搜尋/篩選）、固定收支與訂閱
import {
  getData, save, upsertTransaction, deleteTransaction, upsertQuickItem, deleteQuickItem,
  upsertRecurring, deleteRecurring, expenseCategories, incomeCategories, uid,
} from '../store.js';
import { monthKey, txInMonth, classify, monthStats, addMonths } from '../rules.js';
import { toast, reactToExpense } from '../messages.js';
import { applyRecurring, recurringSummary, streakInfo } from '../insights.js';
import { $, money, signed, esc, today, WEEK, ICON, setNum, changed } from '../ui.js';

let txCategory = '';
let txFilter = 'all';
let search = '';

const txType = () => document.querySelector('input[name="tx-type"]:checked').value;
const catsFor = type => (type === 'income' ? incomeCategories() : expenseCategories());

/* ---------- 記錄表單 ---------- */
function renderChips() {
  const cats = catsFor(txType());
  if (!cats.includes(txCategory)) txCategory = cats[0];
  $('tx-category').innerHTML = cats.map(c =>
    `<button type="button" class="chip${c === txCategory ? ' on' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('');
  updateLimitHint();
}

function updateLimitHint() {
  const el = $('tx-limit-hint');
  const amount = Number($('tx-amount').value);
  el.className = 'limit-hint';
  if (txType() !== 'expense') { el.textContent = ''; return; }
  const limit = Number(getData().settings.rules[txCategory]) || 0;
  if (!limit) { el.textContent = `${txCategory} · 未設定每筆上限`; return; }
  if (!amount) { el.textContent = `${txCategory} · 每筆上限 ${money(limit)}`; return; }
  const c = classify({ type: 'expense', category: txCategory, amount }, getData().settings.rules);
  el.textContent = c.level === 'waste'
    ? `超出上限 ${money(c.over)} · 將被判定為不必要消費`
    : c.level === 'saving' ? `低於上限 ${Math.round((1 - c.ratio) * 100)}% · 節省` : `上限 ${money(limit)} 內 · 正常`;
  el.classList.add(c.level === 'waste' ? 'over' : 'ok');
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

/** 新增一筆並觸發嘲諷/誇獎 */
function record(tx) {
  const isNew = !tx.id;
  const prevStreak = isNew ? streakInfo(getData()).current : streakInfo(getData(), { excludeId: tx.id }).current;
  upsertTransaction(tx);
  if (tx.type === 'expense') reactToExpense(tx, { prevStreak });
  else toast('praise', 'INCOME', `入帳 ${money(tx.amount)}`, '收入記好了，記得先存再花。', { ms: 4000 });
  if (!tx.date.startsWith($('ledger-month').value)) $('ledger-month').value = tx.date.slice(0, 7);
  changed();
}

function removeTx(id, rowEl) {
  const t = getData().transactions.find(x => x.id === id);
  if (!t) return;
  const done = () => {
    deleteTransaction(id);
    if ($('tx-id').value === id) resetTxForm();
    changed();
    toast('info', 'DELETED', `已刪除：${t.category} ${money(t.amount)}`, '點這裡復原', {
      ms: 6000,
      onClick: () => { upsertTransaction(t); changed(); },
    });
  };
  if (rowEl) { rowEl.classList.add('removing'); setTimeout(done, 320); } else done();
}

/* ---------- 快速記帳 ---------- */
function renderQuick() {
  const items = getData().quickItems;
  $('quick-list').innerHTML = items.length
    ? items.map(q => `<div class="quick-item ${q.type}" data-id="${esc(q.id)}">
        <button type="button" class="q-main" data-act="add"><span>${esc(q.note || q.category)}</span><b>${money(q.amount)}</b></button>
        <button type="button" class="q-del" data-act="del" aria-label="刪除快捷">${ICON.x}</button></div>`).join('')
    : '<p class="muted small">填好下方表單後按「存為快捷」，就能一鍵記帳。</p>';
}

/* ---------- 明細 ---------- */
function matches(t, q) {
  const hay = `${t.note || ''} ${t.category} ${t.amount} ${t.date}`.toLowerCase();
  return q.split(/\s+/).every(w => hay.includes(w));
}

function renderList() {
  const data = getData();
  const month = $('ledger-month').value || monthKey();
  const q = search.trim().toLowerCase();
  const source = q ? data.transactions.filter(t => matches(t, q)) : txInMonth(data.transactions, month);

  const list = source
    .map(t => ({ t, c: classify(t, data.settings.rules) }))
    .filter(({ t, c }) => txFilter === 'all' || (txFilter === 'waste' ? c.level === 'waste' : t.type === txFilter))
    .sort((a, b) => b.t.date.localeCompare(a.t.date) || (b.t.id > a.t.id ? 1 : -1));

  const info = $('tx-search-info');
  info.hidden = !q;
  if (q) {
    const sum = list.reduce((s, { t }) => s + (t.type === 'income' ? 1 : -1) * t.amount, 0);
    info.textContent = `找到 ${list.length} 筆 · 合計 ${signed(sum)}`;
  }

  const groups = new Map();
  for (const row of list.slice(0, 300)) {
    if (!groups.has(row.t.date)) groups.set(row.t.date, []);
    groups.get(row.t.date).push(row);
  }
  let html = '', i = 0;
  for (const [date, rows] of groups) {
    const d = new Date(`${date}T00:00:00`);
    const net = rows.reduce((s, { t }) => s + (t.type === 'income' ? 1 : -1) * Number(t.amount), 0);
    const label = q ? date.replaceAll('-', '.') : date.slice(5).replace('-', '.');
    html += `<li class="tx-day"><span>${label}　週${WEEK[d.getDay()]}</span><span>${signed(net)}</span></li>`;
    for (const { t, c } of rows) {
      const cls = t.type === 'income' ? 'income' : t.recurringId ? 'fixed' : c.level;
      const tag = t.type === 'income' ? (t.symbol ? '股利' : t.recurringId ? '固定' : '收入') : c.label;
      html += `<li class="tx ${cls}" data-id="${esc(t.id)}" style="animation-delay:${Math.min(i++, 12) * 25}ms">
        <span class="bar"></span>
        <div class="main"><div class="cat">${esc(t.category)}${t.recurringId ? '<span class="pill">自動</span>' : ''}</div><div class="meta">${esc(t.note) || '—'}</div></div>
        <div class="amt ${t.type === 'income' ? 'pos' : ''}">${t.type === 'income' ? '+' : '−'}${money(t.amount)}<small>${esc(tag)}</small></div>
        <div class="ops">
          <button class="icon-btn" data-act="edit" aria-label="編輯">${ICON.edit}</button>
          <button class="icon-btn del" data-act="del" aria-label="刪除">${ICON.del}</button>
        </div>
      </li>`;
    }
  }
  $('tx-list').innerHTML = html;
  $('tx-empty').hidden = list.length > 0;
  $('tx-empty').textContent = q ? '沒有符合搜尋的記錄' : txFilter === 'all' ? '本月尚無記錄' : '沒有符合條件的記錄';
}

/* ---------- 固定收支 ---------- */
function renderRecCategory() {
  const type = $('rec-type').value;
  const cats = catsFor(type);
  const cur = $('rec-category').value;
  $('rec-category').innerHTML = cats.map(c => `<option${c === cur ? ' selected' : ''}>${esc(c)}</option>`).join('');
  if (type === 'income') $('rec-sub').checked = false;
  $('rec-sub').disabled = type === 'income';
}

function resetRecForm() {
  $('rec-form').reset();
  $('rec-id').value = '';
  $('rec-submit').textContent = '加入';
  $('rec-cancel').hidden = true;
  renderRecCategory();
}

function renderRecurring() {
  const data = getData();
  const s = recurringSummary(data);
  $('rec-summary').innerHTML = `
    <div><span>每月固定支出</span><b class="neg">${money(s.fixedExpense)}</b></div>
    <div><span>每月固定收入</span><b class="pos">${money(s.fixedIncome)}</b></div>
    <div><span>訂閱 ${s.subCount} 項 / 月</span><b>${money(s.subMonthly)}</b></div>
    <div><span>訂閱一年要花</span><b class="warn">${money(s.subYearly)}</b></div>`;

  const idle = new Set(s.idle.map(r => r.id));
  const list = [...data.recurring].sort((a, b) => (b.active - a.active) || a.day - b.day);
  $('rec-list').innerHTML = list.map(r => `
    <li class="rec ${r.active ? '' : 'paused'} ${idle.has(r.id) ? 'idle' : ''}" data-id="${esc(r.id)}">
      <span class="day mono">${String(r.day).padStart(2, '0')}<small>日</small></span>
      <div class="main">
        <div>${esc(r.name)} ${r.subscription ? '<span class="pill">訂閱</span>' : ''}${!r.active ? '<span class="pill">暫停</span>' : ''}</div>
        <div class="meta">${esc(r.category)}${idle.has(r.id) ? ' · <span class="neg">超過 30 天沒確認有在用</span>' : r.subscription && r.lastUsed ? ` · 最後確認 ${r.lastUsed.slice(5, 10)}` : ''}</div>
      </div>
      <span class="amt mono ${r.type === 'income' ? 'pos' : ''}">${r.type === 'income' ? '+' : '−'}${money(r.amount)}</span>
      <div class="ops">
        ${r.subscription && r.active ? '<button class="btn tiny" data-act="used">有在用</button>' : ''}
        <button class="icon-btn" data-act="toggle" aria-label="${r.active ? '暫停' : '恢復'}">${r.active ? ICON.pause : ICON.play}</button>
        <button class="icon-btn" data-act="edit" aria-label="編輯">${ICON.edit}</button>
        <button class="icon-btn del" data-act="del" aria-label="刪除">${ICON.del}</button>
      </div>
    </li>`).join('');
  $('rec-empty').hidden = list.length > 0;
}

/* ---------- 匯出 ---------- */
export function renderLedger() {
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
  renderChips();
  renderQuick();
  renderList();
  renderRecurring();
  renderRecCategory();
}

export function initLedger() {
  $('ledger-month').value = monthKey();
  $('tx-date').value = today();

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
    const old = id ? getData().transactions.find(t => t.id === id) : null;
    record({
      ...(old || {}),
      id: id || undefined,
      type: txType(),
      amount,
      category: txCategory,
      date: $('tx-date').value || today(),
      note: $('tx-note').value.trim(),
    });
    resetTxForm();
  });
  $('tx-cancel').addEventListener('click', resetTxForm);
  $('ledger-month').addEventListener('change', renderLedger);

  // 存為快捷
  $('tx-save-quick').addEventListener('click', () => {
    const amount = Number($('tx-amount').value);
    if (!(amount > 0)) { toast('info', 'QUICK', '先填好金額，再存成快捷', '', { ms: 3000 }); $('tx-amount').focus(); return; }
    upsertQuickItem({ type: txType(), category: txCategory, amount, note: $('tx-note').value.trim() });
    renderQuick();
    toast('info', 'QUICK', `已新增快捷：${$('tx-note').value.trim() || txCategory} ${money(amount)}`, '', { ms: 3000 });
  });
  $('quick-list').addEventListener('click', e => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const id = btn.closest('.quick-item').dataset.id;
    const q = getData().quickItems.find(x => x.id === id);
    if (!q) return;
    if (btn.dataset.act === 'del') { deleteQuickItem(id); renderQuick(); return; }
    btn.closest('.quick-item').classList.add('flash');
    record({ type: q.type, category: q.category, amount: q.amount, note: q.note, date: today() });
  });

  // 搜尋 / 篩選
  let timer;
  $('tx-search').addEventListener('input', e => {
    clearTimeout(timer);
    timer = setTimeout(() => { search = e.target.value; renderList(); }, 150);
  });
  document.querySelector('#tab-ledger .filter').addEventListener('click', e => {
    const b = e.target.closest('.f');
    if (!b) return;
    txFilter = b.dataset.filter;
    document.querySelectorAll('#tab-ledger .f').forEach(x => x.classList.toggle('active', x === b));
    renderList();
  });
  $('tx-list').addEventListener('click', e => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const row = btn.closest('.tx');
    if (btn.dataset.act === 'edit') startEditTx(row.dataset.id);
    else removeTx(row.dataset.id, row);
  });

  // 固定收支
  $('rec-type').addEventListener('change', renderRecCategory);
  $('rec-form').addEventListener('submit', e => {
    e.preventDefault();
    const id = $('rec-id').value;
    const old = id ? getData().recurring.find(r => r.id === id) : null;
    const r = {
      ...(old || { id: uid(), active: true, startMonth: monthKey(), createdAt: new Date().toISOString() }),
      name: $('rec-name').value.trim(),
      amount: Number($('rec-amount').value),
      type: $('rec-type').value,
      category: $('rec-category').value,
      day: Math.min(31, Math.max(1, Number($('rec-day').value) || 1)),
      subscription: $('rec-type').value === 'expense' && $('rec-sub').checked,
    };
    if (r.subscription && !r.lastUsed) r.lastUsed = new Date().toISOString();
    upsertRecurring(r);
    const added = applyRecurring();
    resetRecForm();
    changed();
    toast('info', 'RECURRING', old ? `已更新：${r.name}` : `已加入固定${r.type === 'income' ? '收入' : '支出'}：${r.name}`,
      added ? `本月已到期，自動記了 ${added} 筆。` : `每月 ${r.day} 號自動入帳。`, { ms: 4000 });
  });
  $('rec-cancel').addEventListener('click', resetRecForm);
  $('rec-list').addEventListener('click', e => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const id = btn.closest('.rec').dataset.id;
    const r = getData().recurring.find(x => x.id === id);
    if (!r) return;
    const act = btn.dataset.act;
    if (act === 'used') { r.lastUsed = new Date().toISOString(); save(); renderRecurring(); return; }
    if (act === 'toggle') {
      r.active = !r.active;
      if (r.active && !(r.lastApplied >= monthKey())) {
        // 恢復時不補暫停期間的帳，從本月開始
        r.lastApplied = addMonths(monthKey(), -1);
      }
      save(); applyRecurring(); changed(); return;
    }
    if (act === 'del') {
      if (!confirm(`刪除「${r.name}」？已經記錄的帳不會被刪除。`)) return;
      deleteRecurring(id); changed(); return;
    }
    $('rec-id').value = r.id;
    $('rec-name').value = r.name;
    $('rec-amount').value = r.amount;
    $('rec-type').value = r.type;
    renderRecCategory();
    $('rec-category').value = r.category;
    $('rec-day').value = r.day;
    $('rec-sub').checked = !!r.subscription;
    $('rec-submit').textContent = '儲存變更';
    $('rec-cancel').hidden = false;
    $('rec-form').scrollIntoView({ behavior: 'smooth', block: 'center' });
  });

  resetRecForm();
}
