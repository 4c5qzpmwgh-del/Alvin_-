// 04 投資：持倉與走勢、淨資產、資產配置、股利、價格提醒
import { getData, save, upsertInvestment, deleteInvestment, upsertTransaction, deleteTransaction, DIVIDEND_CATEGORY } from '../store.js';
import { refreshAll, sparkline } from '../quotes.js';
import { toast, shout } from '../messages.js';
import {
  holdingValue, investTotals, netWorthNow, netWorthSeries, allocation, dividendsBySymbol, snapshotNetWorth,
} from '../insights.js';
import { $, money, signed, esc, today, ICON, setNum, renderDonut, changed } from '../ui.js';

const KIND = { stock: 'STOCK', etf: 'ETF', fund: 'FUND' };

function holdingCalc(inv) {
  const h = holdingValue(getData(), inv);
  const q = h.q;
  const chg = q?.price && q?.prevClose ? (q.price - q.prevClose) / q.prevClose : null;
  return { ...h, pl: h.value != null ? h.value - h.cost : null, chg, manual: !!Number(inv.manualPrice) };
}

/* ---------- 淨資產 ---------- */
function renderNetWorth() {
  const data = getData();
  const now = netWorthNow(data);
  const series = netWorthSeries(data, 12);
  setNum($('nw-total'), now.total, money);
  setNum($('nw-cash'), now.cash, money);
  setNum($('nw-invest'), now.invest, money);
  // 上個月沒有投資市值紀錄時（剛開始追蹤），只比較現金，避免把整個投資部位算成「本月增加」
  const prev = series.at(-2);
  const hasPrevInvest = !data.investments.length || !!data.netWorthHistory[prev.month];
  const diff = hasPrevInvest ? now.total - prev.total : now.cash - prev.cash;
  $('nw-change').className = diff >= 0 ? 'pos' : 'neg';
  $('nw-change').textContent = `${hasPrevInvest ? '比上月' : '現金比上月'} ${signed(diff)}`;

  const W = 640, H = 170, padB = 20, padT = 10;
  const vals = series.flatMap(s => [s.total, s.cash]);
  const max = Math.max(...vals, 1), min = Math.min(...vals, 0);
  const y = v => padT + (1 - (v - min) / (max - min || 1)) * (H - padT - padB);
  const x = i => (i / (series.length - 1)) * (W - 10) + 5;
  const line = key => series.map((s, i) => `${x(i).toFixed(1)},${y(s[key]).toFixed(1)}`).join(' ');
  const area = `${x(0)},${y(Math.max(min, 0))} ${line('total')} ${x(series.length - 1)},${y(Math.max(min, 0))}`;
  let svg = `<defs><linearGradient id="nwg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="var(--accent)" stop-opacity=".25"/><stop offset="1" stop-color="var(--accent)" stop-opacity="0"/></linearGradient></defs>`;
  if (min < 0) svg += `<line x1="0" x2="${W}" y1="${y(0)}" y2="${y(0)}" stroke="var(--line-2)" stroke-dasharray="2 3"/>`;
  svg += `<polygon points="${area}" fill="url(#nwg)"/>`;
  svg += `<polyline points="${line('cash')}" fill="none" stroke="var(--text-2)" stroke-width="1" stroke-dasharray="3 3"/>`;
  svg += `<polyline points="${line('total')}" fill="none" stroke="var(--accent)" stroke-width="1.8"/>`;
  series.forEach((s, i) => {
    svg += `<circle cx="${x(i)}" cy="${y(s.total)}" r="${i === series.length - 1 ? 3.5 : 2}" fill="var(--accent)"><title>${s.month}：淨資產 ${money(s.total)}（現金 ${money(s.cash)}、投資 ${money(s.invest)}）</title></circle>`;
    if (i % 2 === series.length % 2 || i === series.length - 1) svg += `<text x="${x(i)}" y="${H - 4}" text-anchor="middle">${Number(s.month.slice(5))}月</text>`;
  });
  $('nw-chart').innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${svg}</svg>
    <p class="muted mono small">實線＝淨資產 · 虛線＝現金 · 期初現金可在設定頁填寫</p>`;
}

/* ---------- 持倉 ---------- */
function renderHoldings() {
  const data = getData();
  const divs = dividendsBySymbol(data);
  const rows = data.investments.map(inv => ({ inv, h: holdingCalc(inv) }));
  const head = rows.length ? `<div class="holding holding-head"><span>標的</span><span>現價 / 漲跌</span><span>近一月</span><span>市值 (TWD)</span><span>損益</span><span></span></div>` : '';
  $('inv-list').innerHTML = head + rows.map(({ inv, h }, i) => {
    const chgCls = h.chg > 0 ? 'up' : h.chg < 0 ? 'down' : 'muted';
    const plCls = h.pl > 0 ? 'up' : h.pl < 0 ? 'down' : '';
    const plPct = h.pl != null && h.cost ? ` <small>${(h.pl / h.cost * 100).toFixed(2)}%</small>` : '';
    const div = divs[inv.symbol];
    const alerts = [inv.alertBelow && `↓${inv.alertBelow}`, inv.alertAbove && `↑${inv.alertAbove}`].filter(Boolean).join(' ');
    return `<div class="holding" data-id="${esc(inv.id)}" style="animation-delay:${i * 40}ms">
      <div><span class="sym">${esc(inv.symbol)}</span><span class="kind">${KIND[inv.kind] || ''}</span>${alerts ? `<span class="kind alert" title="價格提醒">${esc(alerts)}</span>` : ''}
        <div class="nm">${esc(inv.name || h.q?.name || '')} · ${inv.units} 單位 @ ${inv.costPrice}${div ? ` · 股利 ${money(div)}` : ''}</div></div>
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

/* ---------- 股利 ---------- */
function renderDividends() {
  const data = getData();
  const sel = $('div-symbol'), cur = sel.value;
  const syms = [...new Set(data.investments.map(i => i.symbol))];
  sel.innerHTML = syms.length
    ? syms.map(s => `<option${s === cur ? ' selected' : ''}>${esc(s)}</option>`).join('')
    : '<option value="">先新增持倉</option>';
  if (!$('div-date').value) $('div-date').value = today();
  const list = data.transactions.filter(t => t.symbol).sort((a, b) => b.date.localeCompare(a.date));
  const total = list.reduce((s, t) => s + Number(t.amount), 0);
  const year = new Date().getFullYear().toString();
  const ytd = list.filter(t => t.date.startsWith(year)).reduce((s, t) => s + Number(t.amount), 0);
  $('div-total').textContent = list.length ? `累計 ${money(total)} · 今年 ${money(ytd)}` : '';
  $('div-list').innerHTML = list.slice(0, 8).map(t => `<li data-id="${esc(t.id)}">
    <span class="mono">${t.date.replaceAll('-', '.')}</span><span>${esc(t.symbol)}</span>
    <b class="pos mono">+${money(t.amount)}</b>
    <button class="icon-btn del" data-act="del" aria-label="刪除">${ICON.del}</button></li>`).join('');
}

/* ---------- 價格提醒 ---------- */
function checkAlerts() {
  const data = getData();
  let dirty = false;
  for (const inv of data.investments) {
    const price = data.quotes[inv.symbol.toUpperCase()]?.price;
    if (price == null) continue;
    let state = 'mid';
    if (inv.alertBelow && price <= inv.alertBelow) state = 'below';
    else if (inv.alertAbove && price >= inv.alertAbove) state = 'above';
    if (state !== (inv.alertState || 'mid')) {
      if (state === 'below') shout('roast', 'PRICE ALERT', `${inv.symbol} 跌破 ${inv.alertBelow}`, `現價 ${price}。要加碼還是停損，冷靜再決定。`, { ms: 8000, urgent: true });
      if (state === 'above') shout('praise', 'PRICE ALERT', `${inv.symbol} 突破 ${inv.alertAbove}`, `現價 ${price}。記得你當初設這個價格的理由。`, { ms: 8000, urgent: true });
      inv.alertState = state;
      dirty = true;
    }
  }
  if (dirty) save({ touch: false });
}

let refreshing = false;
export async function refreshQuotes({ silent = false } = {}) {
  if (refreshing || !getData().investments.length) return;
  refreshing = true;
  const btn = $('inv-refresh');
  btn.disabled = true;
  btn.textContent = '更新中…';
  try {
    const { ok, failed } = await refreshAll((d, n) => { btn.textContent = `更新中 ${d}/${n}`; });
    snapshotNetWorth();
    checkAlerts();
    changed();
    if (failed.length) {
      toast('roast', 'QUOTE ERROR', `${failed.length} 個標的抓取失敗`,
        failed.map(f => `${f.symbol}：${f.error}`).join('\n') + '\n可改用手動價格，或在設定頁更換報價代理。', { ms: 8000 });
    } else if (!silent) {
      toast('info', 'QUOTES', `已更新 ${ok} 個標的的最新報價`, '', { ms: 3000 });
    }
  } finally {
    refreshing = false;
    btn.disabled = false;
    btn.textContent = '更新報價';
  }
}

export function maybeAutoRefreshQuotes() {
  const data = getData();
  const stale = data.investments.some(inv => {
    const q = data.quotes[inv.symbol.toUpperCase()];
    return !q || Date.now() - new Date(q.updated).getTime() > 10 * 60 * 1000;
  });
  if (stale) refreshQuotes({ silent: true });
}

function resetInvForm() {
  $('inv-form').reset();
  $('inv-id').value = '';
  $('inv-form-title').textContent = '新增持倉';
  $('inv-submit').textContent = '加入持倉';
  $('inv-cancel').hidden = true;
}

export function renderInvest() {
  const { cost, value } = investTotals(getData());
  const pl = value - cost;
  setNum($('inv-cost'), cost);
  setNum($('inv-value'), value);
  setNum($('inv-pl'), pl, signed, pl > 0 ? 'up' : pl < 0 ? 'down' : '');
  setNum($('inv-roi'), cost ? (pl / cost) * 100 : 0, n => `${n > 0 ? '+' : ''}${n.toFixed(2)}%`, pl > 0 ? 'up' : pl < 0 ? 'down' : '');
  renderNetWorth();
  renderHoldings();
  const al = allocation(getData());
  renderDonut($('al-kind'), $('al-kind-legend'), Object.entries(al.byKind));
  renderDonut($('al-market'), $('al-market-legend'), Object.entries(al.byMarket));
  renderDividends();
}

const numOrNull = v => (v === '' ? null : Number(v));

export function initInvest() {
  $('inv-form').addEventListener('submit', e => {
    e.preventDefault();
    const symbol = $('inv-symbol').value.trim().toUpperCase();
    if (!symbol) return;
    const id = $('inv-id').value;
    const old = id ? getData().investments.find(x => x.id === id) : null;
    const alertBelow = numOrNull($('inv-alert-below').value), alertAbove = numOrNull($('inv-alert-above').value);
    upsertInvestment({
      ...(old || {}),
      id: id || undefined,
      symbol,
      name: $('inv-name').value.trim(),
      kind: $('inv-kind').value,
      units: Number($('inv-units').value) || 0,
      costPrice: Number($('inv-cost-price').value) || 0,
      manualPrice: numOrNull($('inv-manual').value),
      alertBelow, alertAbove,
      alertState: old && old.alertBelow === alertBelow && old.alertAbove === alertAbove ? old.alertState : 'mid',
    });
    resetInvForm();
    changed();
    toast('info', 'PORTFOLIO', old ? `已更新 ${symbol}` : `已加入 ${symbol}`, '', { ms: 3000 });
    refreshQuotes({ silent: true });
  });
  $('inv-cancel').addEventListener('click', resetInvForm);
  $('inv-refresh').addEventListener('click', () => refreshQuotes());

  $('inv-list').addEventListener('click', e => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const id = btn.closest('.holding').dataset.id;
    const inv = getData().investments.find(x => x.id === id);
    if (!inv) return;
    if (btn.dataset.act === 'del') {
      if (!confirm(`確定刪除 ${inv.symbol}？`)) return;
      deleteInvestment(id);
      changed();
      return;
    }
    $('inv-id').value = inv.id;
    $('inv-symbol').value = inv.symbol;
    $('inv-name').value = inv.name || '';
    $('inv-kind').value = inv.kind;
    $('inv-units').value = inv.units;
    $('inv-cost-price').value = inv.costPrice;
    $('inv-manual').value = inv.manualPrice ?? '';
    $('inv-alert-below').value = inv.alertBelow ?? '';
    $('inv-alert-above').value = inv.alertAbove ?? '';
    $('inv-form-title').textContent = `編輯 ${inv.symbol}`;
    $('inv-submit').textContent = '儲存變更';
    $('inv-cancel').hidden = false;
    $('inv-form').scrollIntoView({ behavior: 'smooth' });
  });

  $('div-form').addEventListener('submit', e => {
    e.preventDefault();
    const symbol = $('div-symbol').value;
    const amount = Number($('div-amount').value);
    if (!symbol || !(amount > 0)) return;
    upsertTransaction({ type: 'income', amount, category: DIVIDEND_CATEGORY, date: $('div-date').value || today(), note: `${symbol} 股利`, symbol });
    $('div-amount').value = '';
    toast('praise', 'DIVIDEND', `${symbol} 股利入帳 ${money(amount)}`, '被動收入 +1。錢替你工作的感覺很好吧。', { ms: 4500 });
    changed();
  });
  $('div-list').addEventListener('click', e => {
    const btn = e.target.closest('[data-act=del]');
    if (!btn) return;
    if (!confirm('刪除這筆股利紀錄？')) return;
    deleteTransaction(btn.closest('li').dataset.id);
    changed();
  });

  // App 開著時，每 10 分鐘自動更新報價（觸發價格提醒）
  setInterval(() => { if (document.visibilityState === 'visible') maybeAutoRefreshQuotes(); }, 60 * 1000);
}
