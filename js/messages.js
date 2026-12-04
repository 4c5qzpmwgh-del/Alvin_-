// 嘲諷 / 誇獎機制
import { getData } from './store.js';
import { classify, monthStats, monthKey } from './rules.js';
import { goalDelay } from './insights.js';

const pick = arr => arr[Math.floor(Math.random() * arr.length)];
const fmt = n => Math.round(n).toLocaleString('zh-TW');

// 分類專屬的嘲諷，沒有的分類就用通用版
const ROAST_BY_CAT = {
  餐飲: ['一餐 {amt}？你是在吃飯，還是在吃面子？上限明明是 {limit}。', '這頓 {amt}，夠你吃 {times} 頓正常的飯了。'],
  娛樂: ['娛樂花了 {amt}，快樂是有了，存款不太快樂。', '一次娛樂 {amt}，你是包場了嗎？'],
  購物: ['又買了？{amt} 元的東西，三個月後你還記得它嗎？', '購物車不是收藏夾，{amt} 元請三思。'],
  交通: ['交通 {amt}？下次試試看雙腿，免費又健康。'],
};
const ROAST_TX = [
  '{cat}花了 {amt}，超標 {over}。錢包想問：我做錯了什麼？',
  '恭喜，又成功把 {over} 元捐給了「不必要」。',
  '{amt} 元的{cat}。你的存款正在默默流淚。',
  '這筆超出上限 {pct}%。下次刷卡前，先深呼吸三次。',
  '富豪人設很穩，可惜存款不配合。{cat}超標 {over} 元。',
  '照這個速度，月底只能吃空氣了。好消息是空氣免費。',
];
const ROAST_TX_ASK = ['請把下一筆{cat}控制在 {limit} 以內。', '接下來三天，{cat}請自動降級。', '減少花費，從下一筆開始。'];

const ROAST_BUDGET = [
  '本月已花 {expense}，超出預算 {over}。請放下購物車，慢慢後退。',
  '預算爆了 {over} 元。建議你立刻修習「不花錢也能快樂」這門課。',
  '月預算 {budget}，你花了 {expense}。數學老師看了會哭。',
];
const WARN_BUDGET = [
  '本月預算已用掉 {pct}%，只剩 {left} 元。省著點花。',
  '預算剩 {left} 元。接下來每一筆，都請三思。',
];

const PRAISE_SAVING = [
  '{cat}只花 {amt}，比上限省了 {save}。理財這件事，你是認真的。',
  '低於上限 {pct}%。未來的你會感謝現在的你。',
  '精打細算的模範生，存款正在為你鼓掌。',
];
const PRAISE_NORMAL = [
  '{cat} {amt}，在預算範圍內。很好，保持。',
  '花得剛剛好。有節制的人最好看。',
  '控制得不錯，繼續維持這個節奏。',
];

const fill = (tpl, vars) => tpl.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');

let box;
const queue = [];
let showing = null;

/**
 * 畫面內通知：右上角的小型通知條，一次只顯示一則，其餘排隊。
 * 同 key 的通知會互相取代（例如預算警告只保留最新一則）。
 */
export function toast(kind, tag, title, body, { big = false, ms = 5000, onClick, key, low = false, urgent = false } = {}) {
  const item = { kind, tag, title, body, big, ms, onClick, key, low, urgent };
  if (key) {
    for (let i = queue.length - 1; i >= 0; i--) if (queue[i].key === key) queue.splice(i, 1);
    if (showing?.item.key === key) { queue.unshift(item); showing.close(); return; }
  }
  // 優先順序：嘲諷、價格提醒 > 一般 > 低優先（啟動時的提醒）
  const rank = it => (it.urgent || (it.kind === 'roast' && !it.low) ? 0 : it.low ? 2 : 1);
  const at = queue.findIndex(q => rank(q) > rank(item));
  if (at >= 0) queue.splice(at, 0, item); else queue.push(item);
  // 太多時先丟掉低優先的，再丟最舊的一般通知；嘲諷與提醒永遠保留
  while (queue.length > 8) {
    let i = queue.findLastIndex(q => q.low);
    if (i < 0) i = queue.findIndex(q => rank(q) === 1 && q !== item);
    if (i < 0) break;
    queue.splice(i, 1);
  }
  if (!showing) next();
  else if (showing.item.low && !item.low) {
    // 新的即時回饋取代正在顯示的低優先提醒（被取代的排回隊伍最後）
    queue.push(showing.item);
    showing.close();
  } else {
    updateMore();
    // 後面還有排隊的，就讓目前這則提早結束（滑鼠停在上面時除外）
    if (queue.length >= 2) showing.hurry();
  }
}

function updateMore() {
  const head = showing?.el.querySelector('.head');
  if (!head) return;
  let more = head.querySelector('.more');
  if (!queue.length) { more?.remove(); return; }
  if (!more) { more = document.createElement('div'); more.className = 'more'; head.append(more); }
  more.textContent = `還有 ${queue.length} 則`;
}

function next() {
  const item = queue.shift();
  if (!item) { showing = null; return; }
  box ||= document.getElementById('toasts');
  const { kind, tag, title, body, big, onClick } = item;
  // 還有很多則在排隊時，每則顯示短一點
  const ms = queue.length >= 2 ? Math.min(item.ms, 2800) : item.ms;

  const el = document.createElement('div');
  el.className = `toast ${kind}${big ? ' big' : ''}`;
  el.setAttribute('role', kind === 'roast' ? 'alert' : 'status');
  const mk = (cls, text) => { const d = document.createElement('div'); d.className = cls; d.textContent = text; return d; };
  const head = document.createElement('div');
  head.className = 'head';
  head.append(mk('tag', tag));
  el.append(head, mk('title', title));
  if (body) el.append(mk('body', body));
  const life = document.createElement('span');
  life.className = 'life';
  life.style.animationDuration = `${ms}ms`;
  el.append(life);

  let timer, closed = false, hovered = false, endsAt = Date.now() + ms;
  const close = () => {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    el.classList.add('out');
    setTimeout(() => { el.remove(); next(); }, 220);
  };
  const hurry = () => {
    if (hovered || closed || endsAt - Date.now() < 1500) return;
    clearTimeout(timer);
    endsAt = Date.now() + 1500;
    timer = setTimeout(close, 1500);
    life.style.animation = 'none'; void life.offsetWidth;
    life.style.animation = 'life 1.5s linear forwards';
  };
  showing = { item, close, el, hurry };
  el.addEventListener('click', () => { onClick?.(); close(); });
  el.addEventListener('mouseenter', () => { hovered = true; clearTimeout(timer); life.style.animationPlayState = 'paused'; });
  el.addEventListener('mouseleave', () => { hovered = false; timer = setTimeout(close, 1500); });
  timer = setTimeout(close, ms);
  box.replaceChildren(el);
  updateMore();
}

function systemNotify(title, body) {
  const s = getData().settings;
  if (!s.notify || !('Notification' in window) || Notification.permission !== 'granted') return;
  // 頁面在前景時已經有畫面內通知，不重複打擾
  if (document.visibilityState === 'visible' && document.hasFocus()) return;
  try { new Notification(title, { body, tag: 'ledger-roast' }); } catch { /* 部分瀏覽器不支援 */ }
}

/** 畫面內通知 + 背景時的系統通知 */
export function shout(kind, tag, title, body, opts) {
  toast(kind, tag, title, body, opts);
  systemNotify(title, body);
}

/**
 * 新增/編輯一筆支出後呼叫：先評單筆，再評連續紀錄、儲蓄目標、整月預算
 * ctx.prevStreak：這筆記錄之前的連續守住天數
 */
export function reactToExpense(tx, { prevStreak = 0 } = {}) {
  const data = getData();
  if (!data.settings.roast || tx.type !== 'expense') return;
  const c = classify(tx, data.settings.rules);
  const vars = {
    amt: fmt(tx.amount), cat: tx.category, limit: fmt(c.limit || 0),
    over: fmt(c.over || 0), save: fmt((c.limit || 0) - tx.amount),
    times: c.limit ? Math.floor(tx.amount / c.limit) : 0,
    pct: c.level === 'waste' ? Math.round((c.ratio - 1) * 100) : Math.round((1 - (c.ratio || 0)) * 100),
  };
  if (c.level === 'waste') {
    const pool = [...ROAST_TX, ...(ROAST_BY_CAT[tx.category] || []), ...(ROAST_BY_CAT[tx.category] || [])];
    // 有儲蓄目標時，換算成「目標延後幾天」
    const delay = goalDelay(data, c.over);
    const ask = delay ? `你的「${delay.name}」又遠了 ${delay.days} 天。` : fill(pick(ROAST_TX_ASK), vars);
    shout('roast', 'ROAST · 超標消費', fill(pick(pool), vars), ask, { big: true, ms: 6500 });
    if (prevStreak >= 3) {
      shout('roast', 'STREAK · 紀錄中斷', `連續 ${prevStreak} 天守住預算的紀錄，斷了。`, '一切歸零，明天重新開始吧。', { ms: 6000 });
    }
  } else if (c.level === 'saving') {
    shout('praise', 'PRAISE · 低於上限 20%', fill(pick(PRAISE_SAVING), vars), '', { ms: 6000 });
  } else if (c.level === 'normal') {
    shout('praise', 'PRAISE · 預算內', fill(pick(PRAISE_NORMAL), vars), '', { ms: 5000 });
  }
  if (tx.date?.startsWith(monthKey())) checkMonthlyBudget(true);
}

/** 檢查本月預算；force=false 時每天最多提醒一次（開啟 App 時用） */
export function checkMonthlyBudget(force = false) {
  const data = getData();
  if (!data.settings.roast) return;
  const st = monthStats(data, monthKey());
  if (!st.budget || st.budgetRatio < 0.8) return;
  const today = new Date().toISOString().slice(0, 10);
  const seenKey = 'ledger:budget-alert';
  if (!force && localStorage.getItem(seenKey) === today) return;

  const vars = {
    expense: fmt(st.expense), budget: fmt(st.budget),
    over: fmt(st.expense - st.budget), left: fmt(st.budgetLeft),
    pct: Math.round(st.budgetRatio * 100),
  };
  const low = !force; // 開啟 App 時的提醒不搶走即時回饋
  if (st.budgetRatio > 1) {
    shout('roast', 'ALERT · 預算超支', fill(pick(ROAST_BUDGET), vars), '從現在起，請把每一筆非必要支出都砍掉。', { big: true, ms: 7000, key: 'budget', low });
  } else {
    shout('roast', 'WARNING · 預算 80%', fill(pick(WARN_BUDGET), vars), '', { ms: 6000, key: 'budget', low });
  }
  localStorage.setItem(seenKey, today);
}

/** 統計頁的整月評語：回傳 { tone: 'good'|'bad'|'', text } */
export function monthVerdict(st) {
  if (!st.count) return { tone: '', text: '這個月還沒有資料，沒得誇也沒得罵。' };
  const parts = [];
  let bad = 0;
  if (st.budget) {
    if (st.budgetRatio > 1) { bad += 2; parts.push(`已超出預算 ${fmt(st.expense - st.budget)} 元，請立刻減少花費。`); }
    else if (st.budgetRatio >= 0.8) { bad += 1; parts.push(`預算已用掉 ${Math.round(st.budgetRatio * 100)}%，只剩 ${fmt(st.budgetLeft)} 元。`); }
    else parts.push(`預算使用 ${Math.round(st.budgetRatio * 100)}%，控制得很好。`);
  }
  const checked = st.counts.saving + st.counts.normal + st.counts.waste;
  if (checked) {
    const rate = st.counts.waste / checked;
    if (rate === 0) parts.push('本月沒有任何不必要消費，漂亮。');
    else if (rate < 0.2) parts.push(`只有 ${st.counts.waste} 筆超標，整體還算節制。`);
    else { bad += 1; parts.push(`有 ${Math.round(rate * 100)}% 的消費超標，多花了 ${fmt(st.wasted)} 元——這些錢本來可以存下來。`); }
  }
  if (st.income && st.balance < 0) { bad += 2; parts.push('支出已大於收入，你正在吃老本。'); }
  return { tone: bad >= 2 ? 'bad' : bad === 0 ? 'good' : '', text: parts.join(' ') };
}
