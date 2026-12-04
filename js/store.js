// 資料儲存：localStorage，並提供匯出/匯入（雲端同步也用這份資料）
const KEY = 'money-roast-tracker:data';
const TOKEN_KEY = 'money-roast-tracker:gist-token'; // Token 只存本機，不會進入同步資料

export const EXPENSE_CATEGORIES = ['餐飲', '交通', '娛樂', '購物', '居住', '醫療', '教育', '其他'];
export const INCOME_CATEGORIES = ['薪資', '獎金', '投資收益', '兼職', '其他收入'];

export const DEFAULT_PROXY = 'https://corsproxy.io/?url=';

function defaultData() {
  return {
    version: 1,
    transactions: [],
    investments: [],
    quotes: {},
    settings: {
      monthlyBudget: 20000,
      // 每筆消費上限：超過 = 不必要消費；0 或空白 = 不檢核
      rules: { 餐飲: 200, 娛樂: 1500, 購物: 2000, 交通: 500, 其他: 1000 },
      notify: false,
      roast: true,
      proxy: DEFAULT_PROXY,
      gistId: '',
    },
    updatedAt: new Date().toISOString(),
  };
}

let data = load();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaultData();
    return normalize(JSON.parse(raw));
  } catch {
    return defaultData();
  }
}

export function normalize(obj) {
  const base = defaultData();
  if (!obj || typeof obj !== 'object') throw new Error('資料格式不正確');
  return {
    ...base,
    ...obj,
    transactions: Array.isArray(obj.transactions) ? obj.transactions : [],
    investments: Array.isArray(obj.investments) ? obj.investments : [],
    quotes: obj.quotes && typeof obj.quotes === 'object' ? obj.quotes : {},
    settings: {
      ...base.settings,
      ...(obj.settings || {}),
      rules: { ...(obj.settings?.rules ?? base.settings.rules) },
    },
  };
}

export function getData() { return data; }

export function save() {
  data.updatedAt = new Date().toISOString();
  localStorage.setItem(KEY, JSON.stringify(data));
}

export function replaceData(obj) {
  data = normalize(obj);
  save();
}

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

// ---- 交易 ----
export function upsertTransaction(tx) {
  const i = data.transactions.findIndex(t => t.id === tx.id);
  if (i >= 0) data.transactions[i] = tx; else data.transactions.push({ ...tx, id: tx.id || uid() });
  save();
}
export function deleteTransaction(id) {
  data.transactions = data.transactions.filter(t => t.id !== id);
  save();
}

// ---- 投資 ----
export function upsertInvestment(inv) {
  const i = data.investments.findIndex(t => t.id === inv.id);
  if (i >= 0) data.investments[i] = inv; else data.investments.push({ ...inv, id: inv.id || uid() });
  save();
}
export function deleteInvestment(id) {
  data.investments = data.investments.filter(t => t.id !== id);
  save();
}

// ---- Token（僅本機）----
export function getToken() { return localStorage.getItem(TOKEN_KEY) || ''; }
export function setToken(t) {
  if (t) localStorage.setItem(TOKEN_KEY, t); else localStorage.removeItem(TOKEN_KEY);
}
