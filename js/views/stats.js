// 02 統計：月統計、月報告卡、與上月比較、支出結構、消費檢核、消費日曆、近 6 月趨勢、每日支出
import { getData } from '../store.js';
import { monthKey, txInMonth, classify, monthStats, daysInMonth, addMonths } from '../rules.js';
import { monthVerdict } from '../messages.js';
import { reportCard, categoryCompare, monthTrend } from '../insights.js';
import { $, money, signed, esc, setNum, renderDonut, WEEK, today } from '../ui.js';

const monthLabel = m => `${Number(m.slice(5))} 月`;

function renderReport(month) {
  const r = reportCard(getData(), month);
  const el = $('st-report');
  if (!r) {
    el.innerHTML = `<div class="sheet-head"><h2>月報告卡</h2></div><p class="empty">這個月沒有資料，無法評分。</p>`;
    return;
  }
  el.innerHTML = `
    <div class="sheet-head"><h2>月報告卡</h2><span class="muted mono">${month.replace('-', '.')} · ${r.score} 分</span></div>
    <div class="report-body">
      <div class="grade g-${r.grade}">${r.grade}</div>
      <div>
        <p class="report-comment">${esc(r.comment)}</p>
        <ul class="report-notes">
          ${r.notes.map(([k, v, ok]) => `<li><span>${esc(k)}</span><b class="${ok ? 'pos' : 'neg'}">${esc(v)}</b></li>`).join('')}
          ${r.top ? `<li><span>最花錢的分類</span><b>${esc(r.top[0])} ${money(r.top[1])}</b></li>` : ''}
          ${r.biggest ? `<li><span>單筆最大</span><b>${esc(r.biggest.note || r.biggest.category)} ${money(r.biggest.amount)}</b></li>` : ''}
        </ul>
      </div>
    </div>`;
}

function renderCompare(month) {
  const rows = categoryCompare(getData(), month);
  $('st-compare-sub').textContent = `${monthLabel(addMonths(month, -1))} → ${monthLabel(month)}`;
  if (!rows.length) { $('st-compare').innerHTML = '<li class="muted">兩個月都沒有支出資料</li>'; return; }
  const max = Math.max(...rows.map(r => Math.max(r.now, r.prev)), 1);
  $('st-compare').innerHTML = rows.slice(0, 7).map(r => {
    const cls = r.diff > 0 ? 'neg' : r.diff < 0 ? 'pos' : 'muted';
    const tag = r.pct == null ? (r.now ? '新增' : '—') : `${r.diff > 0 ? '+' : r.diff < 0 ? '−' : ''}${Math.abs(Math.round(r.pct * 100))}%`;
    return `<li>
      <span class="c-name">${esc(r.category)}</span>
      <span class="c-bars"><i class="prev" style="width:${r.prev / max * 100}%"></i><i class="now" style="width:${r.now / max * 100}%"></i></span>
      <span class="c-num mono">${money(r.now)}</span>
      <span class="c-diff mono ${cls}">${tag}</span>
    </li>`;
  }).join('');
}

function renderCalendar(month) {
  const data = getData();
  const n = daysInMonth(month);
  const first = new Date(`${month}-01T00:00:00`).getDay();
  const byDay = {}, waste = new Set();
  for (const t of txInMonth(data.transactions, month)) {
    if (t.type !== 'expense') continue;
    const d = Number(t.date.slice(8));
    byDay[d] = (byDay[d] || 0) + Number(t.amount);
    if (classify(t, data.settings.rules).level === 'waste') waste.add(d);
  }
  // 以日均預算的 2 倍為最深色；沒有預算就用當月最高
  const budgetDay = (Number(data.settings.monthlyBudget) || 0) / n;
  const scale = budgetDay ? budgetDay * 2 : Math.max(...Object.values(byDay), 1);
  const todayStr = today();
  let html = WEEK.map(w => `<span class="cal-h">${w}</span>`).join('');
  html += '<span class="cal-pad"></span>'.repeat(first);
  for (let d = 1; d <= n; d++) {
    const v = byDay[d] || 0;
    const lv = v ? Math.min(1, v / scale) : 0;
    const date = `${month}-${String(d).padStart(2, '0')}`;
    html += `<span class="cal-d${lv >= 0.55 ? ' hot' : ''}${date === todayStr ? ' today' : ''}${date > todayStr ? ' future' : ''}" style="--lv:${lv.toFixed(2)}" title="${date}：${money(v)}">
      <b>${d}</b>${v ? `<small>${v >= 10000 ? `${(v / 1000).toFixed(0)}k` : money(v)}</small>` : ''}${waste.has(d) ? '<i></i>' : ''}</span>`;
  }
  $('st-calendar').innerHTML = html;
}

function renderTrend(month) {
  const rows = monthTrend(getData(), month, 6);
  const max = Math.max(...rows.flatMap(r => [r.income, r.expense]), 1);
  const W = 420, H = 180, pad = 22, gw = W / rows.length, bw = gw * 0.26;
  let svg = '';
  rows.forEach((r, i) => {
    const x = gw * i + gw / 2;
    const hi = (r.income / max) * (H - pad - 14), he = (r.expense / max) * (H - pad - 14);
    svg += `<rect x="${(x - bw - 1).toFixed(1)}" y="${H - pad - hi}" width="${bw.toFixed(1)}" height="${hi}" fill="var(--pos)" opacity=".8"><title>${r.month} 收入 ${money(r.income)}</title></rect>`;
    svg += `<rect x="${(x + 1).toFixed(1)}" y="${H - pad - he}" width="${bw.toFixed(1)}" height="${he}" fill="var(--neg)" opacity="${r.month === month ? 1 : .7}"><title>${r.month} 支出 ${money(r.expense)}</title></rect>`;
    svg += `<text x="${x}" y="${H - 6}" text-anchor="middle" class="${r.month === month ? 'cur' : ''}">${monthLabel(r.month)}</text>`;
  });
  // 結餘折線
  const pts = rows.map((r, i) => {
    const bal = r.income - r.expense;
    const y = (H - pad) - ((bal + max) / (2 * max)) * (H - pad - 14);
    return `${(gw * i + gw / 2).toFixed(1)},${y.toFixed(1)}`;
  });
  svg += `<polyline points="${pts.join(' ')}" fill="none" stroke="var(--accent)" stroke-width="1.5" stroke-dasharray="3 3"/>`;
  $('st-trend').innerHTML = `<svg viewBox="0 0 ${W} ${H}">${svg}</svg>
    <p class="muted mono small">虛線＝每月結餘走勢 · 6 個月平均支出 ${money(rows.reduce((s, r) => s + r.expense, 0) / rows.length)}</p>`;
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
             <text class="guide" x="${W}" y="${y - 5}" text-anchor="end" style="fill:var(--accent)">日均預算 ${money(limit)}</text>`;
  }
  $('st-daily').innerHTML = `<svg viewBox="0 0 ${W} ${H + 4}" preserveAspectRatio="none">${guide}${bars}</svg>`;
  requestAnimationFrame(() => requestAnimationFrame(() =>
    $('st-daily').querySelectorAll('rect').forEach(r => { r.setAttribute('y', r.dataset.y); r.setAttribute('height', r.dataset.h); })));

  const days = isNow ? todayN : n;
  const total = vals.reduce((a, b) => a + b, 0);
  $('st-daily-avg').textContent = `日均 ${money(total / days)}`;
}

export function renderStats() {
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

  renderReport(month);
  renderCompare(month);
  renderDonut($('st-donut'), $('st-categories'), Object.entries(st.byCategory));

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

  renderCalendar(month);
  renderTrend(month);
  renderDaily(st.byDay, month);
}

export function setStatsMonth(month) {
  $('stats-month').value = month;
}

export function initStats() {
  $('stats-month').value = monthKey();
  $('stats-month').addEventListener('change', renderStats);
}
