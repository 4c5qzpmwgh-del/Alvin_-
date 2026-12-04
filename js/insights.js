// 進階分析：固定收支、連續紀錄、成就、月報告、月度對比、淨資產、資產配置、儲蓄目標
import { getData, save, uid } from './store.js';
import { monthKey, dateKey, addMonths, txInMonth, classify, monthStats, daysInMonth } from './rules.js';

const DAY = 86400000;
const parseDate = s => new Date(`${s}T00:00:00`);
const todayKey = () => dateKey(new Date());

/* =========================================================
   固定收支：每月自動入帳
   ========================================================= */
/** 補上所有到期、尚未入帳的固定收支，回傳新增的筆數 */
export function applyRecurring() {
  const data = getData();
  const now = new Date();
  const thisMonth = monthKey(now);
  const today = todayKey();
  let added = 0;
  for (const r of data.recurring) {
    if (!r.active) continue;
    let m = r.lastApplied ? addMonths(r.lastApplied, 1) : r.startMonth || thisMonth;
    while (m <= thisMonth) {
      const day = Math.min(Number(r.day) || 1, daysInMonth(m));
      const date = `${m}-${String(day).padStart(2, '0')}`;
      if (date > today) break;
      data.transactions.push({
        id: uid(), type: r.type, amount: Number(r.amount), category: r.category,
        date, note: r.name, recurringId: r.id,
      });
      r.lastApplied = m;
      added++;
      m = addMonths(m, 1);
    }
  }
  if (added) save();
  return added;
}

export function recurringSummary(data) {
  const active = data.recurring.filter(r => r.active);
  const exp = active.filter(r => r.type === 'expense');
  const subs = exp.filter(r => r.subscription);
  const sum = list => list.reduce((s, r) => s + Number(r.amount), 0);
  const idle = subs.filter(r => Date.now() - new Date(r.lastUsed || r.createdAt || 0).getTime() > 30 * DAY);
  return {
    fixedExpense: sum(exp), fixedIncome: sum(active.filter(r => r.type === 'income')),
    subMonthly: sum(subs), subYearly: sum(subs) * 12, subCount: subs.length, idle,
  };
}

/* =========================================================
   連續守住預算：一天內沒有任何「不必要消費」= 守住
   ========================================================= */
export function streakInfo(data, { excludeId } = {}) {
  const rules = data.settings.rules;
  const txs = data.transactions.filter(t => t.id !== excludeId);
  if (!txs.length) return { current: 0, best: 0, days: [] };
  const broken = new Set(txs.filter(t => classify(t, rules).level === 'waste').map(t => t.date));
  const first = txs.reduce((a, t) => (t.date < a ? t.date : a), todayKey());
  const start = parseDate(first), end = parseDate(todayKey());
  let run = 0, best = 0;
  for (let d = new Date(start); d <= end; d = new Date(d.getTime() + DAY)) {
    if (broken.has(dateKey(d))) run = 0; else run++;
    best = Math.max(best, run);
  }
  // 最近 14 天的狀態：ok / bad / none（記錄開始前）
  const days = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date(end.getTime() - i * DAY), k = dateKey(d);
    days.push({ date: k, state: k < first ? 'none' : broken.has(k) ? 'bad' : 'ok' });
  }
  return { current: run, best, days };
}

/* =========================================================
   月報告卡：A–F
   ========================================================= */
export function reportCard(data, month) {
  const st = monthStats(data, month);
  if (!st.count) return null;
  let score = 0;
  const notes = [];

  if (st.budget) {
    const r = st.budgetRatio;
    score += r <= 0.8 ? 40 : r <= 1 ? 30 : r <= 1.1 ? 15 : 0;
    notes.push(['預算', `${Math.round(r * 100)}%`, r <= 1]);
  } else score += 25;

  const checked = st.counts.saving + st.counts.normal + st.counts.waste;
  const wasteRate = checked ? st.counts.waste / checked : 0;
  score += checked ? Math.round((1 - wasteRate) * 30) : 20;
  notes.push(['超標比例', `${Math.round(wasteRate * 100)}%`, wasteRate < 0.2]);

  const saveRate = st.income ? st.balance / st.income : null;
  score += saveRate == null ? 10 : saveRate >= 0.3 ? 30 : saveRate >= 0.2 ? 24 : saveRate >= 0.1 ? 16 : saveRate >= 0 ? 8 : 0;
  notes.push(['儲蓄率', saveRate == null ? '—' : `${Math.round(saveRate * 100)}%`, saveRate == null || saveRate >= 0.2]);

  const grade = score >= 90 ? 'A' : score >= 80 ? 'B' : score >= 70 ? 'C' : score >= 60 ? 'D' : 'F';
  const COMMENT = {
    A: '無可挑剔。這個月的你，是理財課本裡的範例。',
    B: '表現不錯，再少幾筆衝動消費就是滿分。',
    C: '及格邊緣。錢有花在刀口上，也有花在刀背上。',
    D: '勉強過關。下個月請把「想要」和「需要」分清楚。',
    F: '不及格。你的錢包已經申請轉學了。',
  };
  const top = Object.entries(st.byCategory).sort((a, b) => b[1] - a[1])[0];
  const biggest = txInMonth(data.transactions, month)
    .filter(t => t.type === 'expense' && !t.recurringId)
    .sort((a, b) => b.amount - a.amount)[0];
  return { month, score, grade, comment: COMMENT[grade], notes, top, biggest, st };
}

/* =========================================================
   月度對比
   ========================================================= */
export function monthTrend(data, month, n = 6) {
  return Array.from({ length: n }, (_, i) => {
    const m = addMonths(month, i - n + 1);
    const st = monthStats(data, m);
    return { month: m, income: st.income, expense: st.expense };
  });
}

export function categoryCompare(data, month) {
  const now = monthStats(data, month).byCategory;
  const prev = monthStats(data, addMonths(month, -1)).byCategory;
  const cats = new Set([...Object.keys(now), ...Object.keys(prev)]);
  return [...cats].map(c => {
    const a = now[c] || 0, b = prev[c] || 0;
    return { category: c, now: a, prev: b, diff: a - b, pct: b ? (a - b) / b : null };
  }).sort((x, y) => Math.abs(y.diff) - Math.abs(x.diff));
}

/* =========================================================
   淨資產
   ========================================================= */
function fxRate(data, currency) {
  if (!currency || currency === 'TWD') return 1;
  return data.quotes[`FX:${currency}`]?.price || 1;
}

export function holdingValue(data, inv) {
  const q = data.quotes[inv.symbol.toUpperCase()];
  const price = Number(inv.manualPrice) || q?.price || null;
  const currency = q?.currency || 'TWD';
  const rate = fxRate(data, currency);
  const cost = inv.units * inv.costPrice * rate;
  const value = price != null ? inv.units * price * rate : null;
  return { q, price, currency, rate, cost, value };
}

export function investTotals(data) {
  let cost = 0, value = 0;
  for (const inv of data.investments) {
    const h = holdingValue(data, inv);
    cost += h.cost;
    value += h.value ?? h.cost;
  }
  return { cost, value };
}

/** 現金 = 期初現金 + 累計收入 − 累計支出（到該月底為止） */
export function cashAt(data, month) {
  let cash = Number(data.settings.initialCash) || 0;
  for (const t of data.transactions) {
    if (t.date.slice(0, 7) > month) continue;
    cash += (t.type === 'income' ? 1 : -1) * Number(t.amount);
  }
  return cash;
}

/** 記錄本月投資市值快照（每次更新報價時呼叫） */
export function snapshotNetWorth() {
  const data = getData();
  if (!data.investments.length) return;
  data.netWorthHistory[monthKey()] = { invest: Math.round(investTotals(data).value) };
  save({ touch: false }); // 衍生資料，不算使用者的變更
}

export function netWorthNow(data) {
  const cash = cashAt(data, monthKey());
  const invest = investTotals(data).value;
  return { cash, invest, total: cash + invest };
}

/** 近 n 個月的淨資產走勢。投資市值以該月快照為準，沒有快照時沿用前一個月 */
export function netWorthSeries(data, n = 12) {
  const now = monthKey();
  const months = Array.from({ length: n }, (_, i) => addMonths(now, i - n + 1));
  const snapMonths = Object.keys(data.netWorthHistory).sort();
  return months.map(m => {
    let invest = 0;
    if (m === now) invest = investTotals(data).value;
    else {
      const k = snapMonths.filter(x => x <= m).at(-1);
      if (k) invest = data.netWorthHistory[k].invest;
    }
    const cash = cashAt(data, m);
    return { month: m, cash, invest, total: cash + invest };
  });
}

/* =========================================================
   資產配置
   ========================================================= */
export function allocation(data) {
  const byKind = {}, byMarket = {};
  const KIND = { stock: '股票', etf: 'ETF', fund: '基金' };
  for (const inv of data.investments) {
    const h = holdingValue(data, inv);
    const v = h.value ?? h.cost;
    const kind = KIND[inv.kind] || '其他';
    const sym = inv.symbol.toUpperCase();
    const market = /\.TWO?$/.test(sym) ? '台股' : h.currency === 'USD' ? '美股' : h.currency === 'TWD' ? '台灣基金/其他' : `${h.currency} 市場`;
    byKind[kind] = (byKind[kind] || 0) + v;
    byMarket[market] = (byMarket[market] || 0) + v;
  }
  return { byKind, byMarket };
}

export function dividendsBySymbol(data) {
  const out = {};
  for (const t of data.transactions) {
    if (t.type === 'income' && t.symbol) out[t.symbol] = (out[t.symbol] || 0) + Number(t.amount);
  }
  return out;
}

/* =========================================================
   儲蓄目標
   ========================================================= */
export function goalInfo(g) {
  const saved = (g.log || []).reduce((s, e) => s + Number(e.amount), 0);
  const remaining = Math.max(0, g.target - saved);
  const pct = g.target ? Math.min(1, saved / g.target) : 0;
  let daysLeft = null, dailyNeeded = null;
  if (g.deadline) {
    daysLeft = Math.max(0, Math.ceil((parseDate(g.deadline) - parseDate(todayKey())) / DAY));
    dailyNeeded = daysLeft ? remaining / daysLeft : remaining;
  }
  return { saved, remaining, pct, daysLeft, dailyNeeded, done: saved >= g.target };
}

/** 超支 over 元，會讓目標延後幾天（用達成目標所需的每日存款換算） */
export function goalDelay(data, over) {
  const g = data.goals
    .map(g => ({ g, i: goalInfo(g) }))
    .filter(x => !x.i.done && x.i.dailyNeeded > 0)
    .sort((a, b) => a.i.daysLeft - b.i.daysLeft)[0];
  if (!g) return null;
  return { name: g.g.name, days: Math.max(1, Math.ceil(over / g.i.dailyNeeded)) };
}

/* =========================================================
   成就徽章
   ========================================================= */
function completedMonths(data) {
  const now = monthKey();
  return [...new Set(data.transactions.map(t => t.date.slice(0, 7)))].filter(m => m < now);
}

export const BADGES = [
  { id: 'first', name: '第一步', desc: '記下第一筆帳', glyph: '01',
    test: d => d.transactions.length >= 1 },
  { id: 'rec100', name: '記帳達人', desc: '累積 100 筆記錄', glyph: '100',
    test: d => d.transactions.length >= 100 },
  { id: 'streak7', name: '七日自律', desc: '連續 7 天沒有不必要消費', glyph: '7D',
    test: (d, c) => c.streak.best >= 7 },
  { id: 'streak30', name: '月度苦行僧', desc: '連續 30 天沒有不必要消費', glyph: '30D',
    test: (d, c) => c.streak.best >= 30 },
  { id: 'frugal10', name: '精打細算', desc: '累積 10 筆「節省」消費', glyph: '−20%',
    test: d => d.transactions.filter(t => classify(t, d.settings.rules).level === 'saving').length >= 10 },
  { id: 'clean', name: '零失誤月', desc: '整個月（至少 10 筆支出）零不必要消費', glyph: '0×',
    test: d => completedMonths(d).some(m => { const s = monthStats(d, m); return s.counts.saving + s.counts.normal + s.counts.none >= 10 && s.counts.waste === 0; }) },
  { id: 'budget', name: '守住預算', desc: '一整個月的支出沒有超過預算', glyph: '≤100',
    test: d => d.settings.monthlyBudget > 0 && completedMonths(d).some(m => { const s = monthStats(d, m); return s.expense > 0 && s.expense <= s.budget; }) },
  { id: 'save20', name: '存錢高手', desc: '單月儲蓄率達 20%', glyph: '20%',
    test: d => completedMonths(d).some(m => { const s = monthStats(d, m); return s.income > 0 && s.balance / s.income >= 0.2; }) },
  { id: 'gradeA', name: '模範生', desc: '月報告拿到 A', glyph: 'A',
    test: d => completedMonths(d).some(m => reportCard(d, m)?.grade === 'A') },
  { id: 'goal', name: '說到做到', desc: '完成一個儲蓄目標', glyph: 'GO',
    test: d => d.goals.some(g => goalInfo(g).done) },
  { id: 'investor', name: '投資起步', desc: '記錄第一筆投資', glyph: 'INV',
    test: d => d.investments.length >= 1 },
  { id: 'dividend', name: '被動收入', desc: '收到第一筆股利', glyph: 'DIV',
    test: d => d.transactions.some(t => t.symbol) },
  { id: 'nw100k', name: '十萬俱樂部', desc: '淨資產達 10 萬', glyph: '10⁵',
    test: (d, c) => c.netWorth >= 100000 },
  { id: 'nw1m', name: '百萬俱樂部', desc: '淨資產達 100 萬', glyph: '10⁶',
    test: (d, c) => c.netWorth >= 1000000 },
];

/** 檢查新解鎖的徽章，回傳新解鎖清單（並寫入資料） */
export function checkBadges() {
  const data = getData();
  const ctx = { streak: streakInfo(data), netWorth: netWorthNow(data).total };
  const fresh = [];
  for (const b of BADGES) {
    if (data.badges[b.id]) continue;
    let ok = false;
    try { ok = b.test(data, ctx); } catch { /* ignore */ }
    if (ok) { data.badges[b.id] = new Date().toISOString(); fresh.push(b); }
  }
  if (fresh.length) save({ touch: false });
  return fresh;
}
