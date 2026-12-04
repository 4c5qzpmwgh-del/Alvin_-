// 統計與消費檢核規則

export const monthKey = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

export function txInMonth(transactions, month) {
  return transactions.filter(t => (t.date || '').startsWith(month));
}

/**
 * 檢核單筆支出
 * - waste  ：超過每筆上限 → 不必要消費
 * - saving ：低於上限 20% 以上（≤ 上限 × 0.8）→ 節省
 * - normal ：在上限內
 * - none   ：該分類沒有設定上限，或是固定支出
 */
export function classify(tx, rules) {
  if (tx.type !== 'expense') return { level: 'none', label: '—' };
  if (tx.recurringId) return { level: 'none', label: '固定' }; // 固定支出（房租、訂閱）不列入檢核
  const limit = Number(rules?.[tx.category]) || 0;
  if (!limit) return { level: 'none', label: '未設上限', limit: 0 };
  const amt = Number(tx.amount);
  if (amt > limit) return { level: 'waste', label: '不必要', limit, over: amt - limit, ratio: amt / limit };
  if (amt <= limit * 0.8) return { level: 'saving', label: '節省', limit, ratio: amt / limit };
  return { level: 'normal', label: '正常', limit, ratio: amt / limit };
}

export function monthStats(data, month) {
  const list = txInMonth(data.transactions, month);
  const rules = data.settings.rules;
  let income = 0, expense = 0, wasted = 0;
  const byCategory = {};
  const byDay = {};
  const counts = { saving: 0, normal: 0, waste: 0, none: 0 };
  const flagged = [];

  for (const t of list) {
    const amt = Number(t.amount) || 0;
    if (t.type === 'income') { income += amt; continue; }
    expense += amt;
    byCategory[t.category] = (byCategory[t.category] || 0) + amt;
    const day = Number(t.date.slice(8, 10));
    byDay[day] = (byDay[day] || 0) + amt;
    const c = classify(t, rules);
    counts[c.level]++;
    if (c.level === 'waste') { wasted += c.over; flagged.push({ tx: t, c }); }
  }
  flagged.sort((a, b) => b.c.over - a.c.over);
  const budget = Number(data.settings.monthlyBudget) || 0;
  return {
    income, expense, balance: income - expense, wasted,
    budget, budgetLeft: budget - expense, budgetRatio: budget ? expense / budget : 0,
    byCategory, byDay, counts, flagged, count: list.length,
  };
}

export function daysInMonth(month) {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}

/** 月份加減：addMonths('2026-01', -1) → '2025-12' */
export function addMonths(month, n) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return monthKey(d);
}

export const dateKey = d =>
  `${monthKey(d)}-${String(d.getDate()).padStart(2, '0')}`;
