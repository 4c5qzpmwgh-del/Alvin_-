// 資料儲存：localStorage，並提供匯出/匯入（雲端同步也用這份資料）
const KEY = 'money-roast-tracker:data';
const TOKEN_KEY = 'money-roast-tracker:gist-token'; // Token 只存本機，不會進入同步資料

export const DEFAULT_EXPENSE_CATEGORIES = ['餐飲', '交通', '娛樂', '購物', '居住', '醫療', '教育', '訂閱', '其他'];
export const DEFAULT_INCOME_CATEGORIES = ['薪資', '獎金', '投資收益', '兼職', '其他收入'];
export const DIVIDEND_CATEGORY = '投資收益';

export const DEFAULT_PROXY = 'https://corsproxy.io/?url=';

function defaultData() {
  return {
    version: 2,
    transactions: [],   // { id, type, amount, category, date, note, recurringId?, symbol? }
    investments: [],    // { id, symbol, name, kind, units, costPrice, manualPrice, alertBelow, alertAbove, alertState }
    quotes: {},
    goals: [],          // { id, name, target, deadline, log: [{ date, amount }], doneAt }
    recurring: [],      // { id, type, name, amount, category, day, subscription, active, startMonth, lastApplied, lastUsed }
    quickItems: [
      { id: 'q1', type: 'expense', category: '餐飲', amount: 60, note: '早餐' },
      { id: 'q2', type: 'expense', category: '餐飲', amount: 120, note: '午餐' },
      { id: 'q3', type: 'expense', category: '交通', amount: 30, note: '捷運' },
      { id: 'q4', type: 'expense', category: '餐飲', amount: 65, note: '咖啡' },
    ],
    badges: {},         // { badgeId: unlockedAtISO }
    netWorthHistory: {},// { 'YYYY-MM': { invest } } 每月最後一次記錄的投資市值
    reportSeen: '',     // 已看過月報告的月份
    food: {             // 飲食：身體數據與每日飲食紀錄
      profile: { sex: 'male', age: '', height: '', weight: '', bodyFat: '', muscle: '', activity: 1.375, goal: 'keep' },
      log: {},          // { 'YYYY-MM-DD': [{ id, name, slot, price, kcal, p, c, f, fiber, sodium, txId? }] }
      autoExpense: false,
    },
    settings: {
      monthlyBudget: 20000,
      initialCash: 0,
      // 每筆消費上限：超過 = 不必要消費；沒設定 = 不檢核
      rules: { 餐飲: 200, 娛樂: 1500, 購物: 2000, 交通: 500, 其他: 1000 },
      categories: { expense: [...DEFAULT_EXPENSE_CATEGORIES], income: [...DEFAULT_INCOME_CATEGORIES] },
      notify: false,
      roast: true,
      autoSync: true,
      proxy: DEFAULT_PROXY,
      gistId: '',
    },
    updatedAt: '', // 空字串＝從未編輯過（同步時用來判斷新裝置）
  };
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaultData();
    return normalize(JSON.parse(raw));
  } catch (err) {
    // 資料無法解析時，先備份原始內容，避免之後的儲存把它覆蓋掉
    const raw = localStorage.getItem(KEY);
    if (raw) localStorage.setItem(`${KEY}:corrupt-${Date.now()}`, raw);
    console.error('讀取資料失敗，已備份原始資料', err);
    return defaultData();
  }
}

const arr = v => (Array.isArray(v) ? v : null);
const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);

export function normalize(input) {
  const base = defaultData();
  if (!obj(input)) throw new Error('資料格式不正確');
  const s = obj(input.settings) || {};
  const cats = obj(s.categories) || {};
  return {
    ...base,
    ...input,
    version: 2,
    transactions: arr(input.transactions) || [],
    investments: arr(input.investments) || [],
    quotes: obj(input.quotes) || {},
    goals: arr(input.goals) || [],
    recurring: arr(input.recurring) || [],
    quickItems: arr(input.quickItems) || base.quickItems,
    badges: obj(input.badges) || {},
    netWorthHistory: obj(input.netWorthHistory) || {},
    food: {
      ...base.food,
      ...(obj(input.food) || {}),
      profile: { ...base.food.profile, ...(obj(input.food?.profile) || {}) },
      log: obj(input.food?.log) || {},
    },
    settings: {
      ...base.settings,
      ...s,
      rules: { ...(obj(s.rules) ?? base.settings.rules) },
      categories: {
        expense: arr(cats.expense)?.length ? cats.expense : base.settings.categories.expense,
        income: arr(cats.income)?.length ? cats.income : base.settings.categories.income,
      },
    },
  };
}

// 必須在上面的輔助函式都定義之後才載入，否則 normalize 會因 TDZ 失敗而回傳空資料
let data = load();

export function getData() { return data; }

const saveListeners = [];
/** 資料儲存後通知（自動同步用） */
export const onSave = fn => saveListeners.push(fn);

/**
 * touch：是否更新 updatedAt（同步寫入時不更新，才能比較哪邊比較新）
 * silent：不通知 onSave（避免同步寫入又觸發一次上傳）
 */
export function save({ touch = true, silent = false } = {}) {
  if (touch) data.updatedAt = new Date().toISOString();
  localStorage.setItem(KEY, JSON.stringify(data));
  if (!silent) saveListeners.forEach(fn => fn());
}

/** 用匯入的資料取代本機資料（保留對方的 updatedAt） */
export function replaceData(input, { silent = true } = {}) {
  data = normalize(input);
  save({ touch: false, silent });
}

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export const expenseCategories = () => data.settings.categories.expense;
export const incomeCategories = () => data.settings.categories.income;

// ---- 通用的新增/更新/刪除 ----
function upsert(list, item) {
  const i = data[list].findIndex(t => t.id === item.id);
  if (item.id && i >= 0) data[list][i] = item;
  else data[list].push({ ...item, id: item.id || uid() });
  save();
}
function remove(list, id) {
  data[list] = data[list].filter(t => t.id !== id);
  save();
}

export const upsertTransaction = tx => upsert('transactions', tx);
export const deleteTransaction = id => remove('transactions', id);
export const upsertInvestment = inv => upsert('investments', inv);
export const deleteInvestment = id => remove('investments', id);
export const upsertGoal = g => upsert('goals', g);
export const deleteGoal = id => remove('goals', id);
export const upsertRecurring = r => upsert('recurring', r);
export const deleteRecurring = id => remove('recurring', id);
export const upsertQuickItem = q => upsert('quickItems', q);
export const deleteQuickItem = id => remove('quickItems', id);

// ---- Token（僅本機）----
export function getToken() { return localStorage.getItem(TOKEN_KEY) || ''; }
export function setToken(t) {
  if (t) localStorage.setItem(TOKEN_KEY, t); else localStorage.removeItem(TOKEN_KEY);
}
