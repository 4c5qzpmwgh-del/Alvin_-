// AI 飲食顧問：用使用者自己的 Anthropic API Key，直接從瀏覽器呼叫 Claude（串流回覆）
// API Key 與對話紀錄只存在這台裝置（localStorage），不會進入雲端同步資料。
import { getData } from '../store.js';
import { monthKey } from '../rules.js';
import { $, esc, money, today } from '../ui.js';
import { METHODS } from '../recipes.js';
import { bodyStats, targets, dayLog, dayTotals, currentPick, recipeText } from './food.js';

const KEY_STORE = 'money-roast-tracker:anthropic-key';
const HISTORY_STORE = 'money-roast-tracker:chat';
const MODEL = 'claude-opus-5-5';
const MAX_HISTORY = 40;

const SYSTEM = `你是「LEDGER」記帳 App 裡的 AI 飲食顧問，使用者在台灣。
- 一律使用繁體中文（台灣用語），語氣像懂營養也會下廚的朋友：直接、實用、不說教。
- 回答以可以馬上照做為目標：食譜要寫出份量、溫度、時間與火候；外食建議以台灣常見的店家與價格為準。
- 每則使用者訊息前面的 <context> 是 App 自動附上的即時資料（身體數據、今日營養目標與已攝取量、目前抽到的餐點與食譜、本月餐飲花費），請依此給出個人化建議；使用者沒問到的部分不用逐項複述。
- 營養數字為估算值。若使用者提到疾病、懷孕、用藥或飲食障礙相關狀況，提醒他諮詢醫師或營養師。
- 回答精簡，善用短段落與條列；除非使用者要求，不要超過約 300 字。`;

let sdk = null;          // 第一次使用時才載入 SDK（約 400KB）
let client = null;
let history = loadHistory();
let streaming = null;    // 進行中的串流（可中止）

/* ---------- 儲存 ---------- */
export const getApiKey = () => localStorage.getItem(KEY_STORE) || '';
function setApiKey(k) {
  if (k) localStorage.setItem(KEY_STORE, k); else localStorage.removeItem(KEY_STORE);
  client = null;
}
function loadHistory() {
  try { return JSON.parse(localStorage.getItem(HISTORY_STORE)) || []; } catch { return []; }
}
function saveHistory() {
  history = history.slice(-MAX_HISTORY);
  // 對話必須以 user 開頭
  while (history.length && history[0].role !== 'user') history.shift();
  localStorage.setItem(HISTORY_STORE, JSON.stringify(history));
}

async function getClient() {
  if (!sdk) sdk = await import('../vendor/anthropic-sdk.js');
  if (!client) {
    // 金鑰屬於使用者本人、只在他自己的瀏覽器裡使用，因此允許瀏覽器直接呼叫
    client = new sdk.default({ apiKey: getApiKey(), dangerouslyAllowBrowser: true });
  }
  return client;
}

/* ---------- 給 AI 的即時資料 ---------- */
function buildContext() {
  const data = getData();
  const lines = [];
  const pf = data.food.profile;
  const s = bodyStats();
  if (s) {
    lines.push(`身體：${pf.sex === 'female' ? '女' : '男'}、${pf.age || '?'} 歲、${pf.height}cm、${pf.weight}kg` +
      `${s.bf != null ? `、體脂 ${s.bf}%` : ''}${s.muscle ? `、骨骼肌 ${s.muscle}kg（${s.smm.toFixed(1)}%）` : ''}；目標：${s.goal.name}`);
    lines.push(`BMR ${Math.round(s.bmr)}、TDEE ${Math.round(s.tdee)} kcal`);
  } else {
    lines.push('身體數據：未填（以一般成人 2000 kcal 估算）');
  }
  const t = targets();
  lines.push(`今日目標：${t.kcal} kcal、蛋白質 ${t.p}g、碳水 ${t.c}g、脂肪 ${t.f}g、纖維 ${t.fiber}g、鈉 ≤ ${t.sodium}mg`);
  const log = dayLog(today());
  const have = dayTotals(log);
  lines.push(log.length
    ? `今天已吃：${log.map(e => `${e.name}（${e.kcal} kcal）`).join('、')}；合計 ${Math.round(have.kcal)} kcal、蛋白質 ${Math.round(have.p)}g、碳水 ${Math.round(have.c)}g、脂肪 ${Math.round(have.f)}g、鈉 ${Math.round(have.sodium)}mg`
    : '今天還沒有飲食紀錄');
  lines.push(`今日剩餘：${Math.round(t.kcal - have.kcal)} kcal、蛋白質 ${Math.round(t.p - have.p)}g`);

  const m = monthKey();
  const foodSpend = data.transactions.filter(x => x.type === 'expense' && x.category === '餐飲' && x.date.startsWith(m))
    .reduce((sum, x) => sum + Number(x.amount), 0);
  lines.push(`本月餐飲花費 ${money(foodSpend)} 元；每筆餐飲上限 ${data.settings.rules['餐飲'] ?? '未設定'} 元`);

  const pick = currentPick();
  if (pick) lines.push(`目前抽到的餐點：\n${recipeText(pick)}`);
  return `<context>\n${lines.join('\n')}\n</context>\n\n`;
}

/* ---------- 畫面 ---------- */
// 簡易 Markdown：粗體、行內程式碼、標題、條列
function md(text) {
  const inline = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>');
  let html = '', list = null;
  const close = () => { if (list) { html += `</${list}>`; list = null; } };
  for (const raw of text.split('\n')) {
    const line = raw.trimEnd();
    let m;
    if ((m = line.match(/^\s*[-*•]\s+(.*)/))) {
      if (list !== 'ul') { close(); html += '<ul>'; list = 'ul'; }
      html += `<li>${inline(m[1])}</li>`;
    } else if ((m = line.match(/^\s*\d+[.)、]\s+(.*)/))) {
      if (list !== 'ol') { close(); html += '<ol>'; list = 'ol'; }
      html += `<li>${inline(m[1])}</li>`;
    } else {
      close();
      if ((m = line.match(/^#{1,6}\s+(.*)/))) html += `<h4>${inline(m[1])}</h4>`;
      else if (line.trim()) html += `<p>${inline(line)}</p>`;
    }
  }
  close();
  return html;
}

function bubble(msg) {
  return `<div class="msg ${msg.role}">${msg.role === 'user' ? `<p>${esc(msg.content).replace(/\n/g, '<br>')}</p>` : md(msg.content)}</div>`;
}

export function renderChat() {
  const hasKey = !!getApiKey();
  $('chat-setup').hidden = hasKey;
  $('chat-mode').textContent = hasKey ? 'API · App 內回答' : '免費版 · claude.ai';
  $('chat-rekey').hidden = !hasKey;
  $('chat-send').textContent = hasKey ? '送出' : '問 Claude';
  const log = $('chat-log');
  if (!hasKey) {
    log.innerHTML = freeNote || '<p class="empty">輸入問題或點下面的按鈕，會自動附上你的身體數據、今日飲食與抽到的食譜，<br>複製後開啟 Claude 免費版，貼上（Ctrl/⌘ + V）送出即可。</p>';
    return;
  }
  log.innerHTML = history.length
    ? history.map(bubble).join('')
    : '<p class="empty">問我任何飲食問題：怎麼煮、外食怎麼選、今天還能吃什麼。<br>我看得到你的身體數據、今天吃了什麼和抽到的餐點。</p>';
  log.scrollTop = log.scrollHeight;
}

function setBusy(on) {
  $('chat-send').hidden = on;
  $('chat-stop').hidden = !on;
  $('chat-input').disabled = on;
  document.querySelectorAll('#chat-quick .chip').forEach(b => { b.disabled = on; });
}

function errorText(err) {
  const E = sdk || {};
  if (E.AuthenticationError && err instanceof E.AuthenticationError) return 'API Key 無效，請按「更換金鑰」重新輸入。';
  if (E.PermissionDeniedError && err instanceof E.PermissionDeniedError) return '這組 API Key 沒有使用權限（可能是帳戶額度不足或模型未開通）。';
  if (E.RateLimitError && err instanceof E.RateLimitError) return '請求太頻繁或額度用完了，稍等一下再試。';
  if (E.BadRequestError && err instanceof E.BadRequestError) return `請求有誤：${err.message}`;
  if (E.APIConnectionError && err instanceof E.APIConnectionError) return '無法連線到 Claude，請檢查網路。';
  if (E.APIError && err instanceof E.APIError) return `Claude 回傳錯誤（${err.status ?? ''}）：${err.message}`;
  return `發生錯誤：${err.message}`;
}

/** 送出一則訊息並串流顯示回覆 */
let freeNote = '';

/** 免費版：把問題連同個人資料複製到剪貼簿，開啟 claude.ai 讓使用者貼上 */
function askFree(text) {
  const prompt = `${SYSTEM}\n\n${buildContext()}${text}`;
  // 必須在點擊當下開新分頁，否則會被瀏覽器擋下
  const win = window.open('https://claude.ai/new', '_blank');
  if (win) win.opener = null;
  const done = ok => {
    freeNote = `<div class="msg user"><p>${esc(text)}</p></div>
      <div class="msg assistant"><p>${ok ? '已複製問題（含你的身體數據與今日飲食）。' : '無法自動複製，請手動選取下方文字複製。'}
      ${win ? '在剛開啟的 Claude 分頁按 <b>Ctrl/⌘ + V</b> 貼上並送出。' : '請開啟 <b>claude.ai</b>，貼上並送出。'}</p>
      <p class="muted">需要登入 Claude 帳號（免費方案即可）。</p></div>
      ${ok ? '' : `<textarea class="free-copy" readonly>${esc(prompt)}</textarea>`}`;
    renderChat();
  };
  if (navigator.clipboard?.writeText) navigator.clipboard.writeText(prompt).then(() => done(true), () => done(false));
  else done(false);
}

export async function send(text) {
  text = text.trim();
  if (!text || streaming) return;
  if (!getApiKey()) { askFree(text); return; }
  history.push({ role: 'user', content: text });
  saveHistory();
  renderChat();

  const log = $('chat-log');
  const out = document.createElement('div');
  out.className = 'msg assistant streaming';
  out.innerHTML = '<p class="muted">思考中…</p>';
  log.appendChild(out);
  log.scrollTop = log.scrollHeight;
  setBusy(true);

  // 只有最新一則附上即時資料，之前的對話保持不變（可以命中快取）
  const messages = history.map((m, i) => ({
    role: m.role,
    content: i === history.length - 1 ? buildContext() + m.content : m.content,
  }));

  let reply = '';
  try {
    const api = await getClient();
    streaming = api.beta.messages.stream({
      model: MODEL,
      max_tokens: 16000,
      output_config: { effort: 'low' }, // 聊天用低 effort，回覆比較快
      cache_control: { type: 'ephemeral' },
      // 被安全機制擋下時，自動改由其他模型回答
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: SYSTEM,
      messages,
    });
    streaming.on('text', delta => {
      reply += delta;
      out.innerHTML = md(reply);
      log.scrollTop = log.scrollHeight;
    });
    const final = await streaming.finalMessage();
    if (final.stop_reason === 'refusal') {
      reply = reply || '這個問題我沒辦法回答，換個問法試試看。';
    } else if (final.stop_reason === 'max_tokens') {
      reply += '\n\n（回覆太長被截斷了）';
    }
  } catch (err) {
    if (err?.name === 'APIUserAbortError' || /abort/i.test(err?.message || '')) {
      reply = reply ? `${reply}\n\n（已停止）` : '';
    } else {
      out.className = 'msg error';
      out.textContent = errorText(err);
      // 失敗的提問移除，避免下一次送出時連續兩個 user 訊息
      history.pop();
      saveHistory();
      streaming = null;
      setBusy(false);
      return;
    }
  }
  streaming = null;
  setBusy(false);
  if (reply) history.push({ role: 'assistant', content: reply });
  else history.pop();
  saveHistory();
  renderChat();
}

/** 從抽到的餐點直接問 AI */
export function askAboutMeal(meal) {
  const box = $('chat-box');
  box.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const q = meal.recipe
    ? `我抽到「${meal.name}」，打算用${METHODS[meal.recipe.method].name}照這個食譜做。怎麼做會更好吃？溫度和時間有沒有要調整的？`
    : `我抽到「${meal.name}」，這餐怎麼吃比較健康？有沒有點餐或搭配的建議？`;
  send(q);
}

export function initChat() {
  $('chat-key-form').addEventListener('submit', e => {
    e.preventDefault();
    const k = $('chat-key').value.trim();
    if (!k) return;
    setApiKey(k);
    $('chat-key').value = '';
    renderChat();
    $('chat-input').focus();
  });
  $('chat-form').addEventListener('submit', e => {
    e.preventDefault();
    const v = $('chat-input').value;
    $('chat-input').value = '';
    send(v);
  });
  $('chat-input').addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('chat-form').requestSubmit(); }
  });
  $('chat-stop').addEventListener('click', () => streaming?.abort());
  $('chat-quick').addEventListener('click', e => {
    const b = e.target.closest('[data-q]');
    if (b) send(b.dataset.q);
  });
  $('chat-clear').addEventListener('click', () => {
    if (!getApiKey()) { freeNote = ''; renderChat(); return; }
    if (!history.length || !confirm('清除所有對話紀錄？')) return;
    history = [];
    saveHistory();
    renderChat();
  });
  $('chat-rekey').addEventListener('click', () => {
    if (!confirm('移除這台裝置上的 API Key？')) return;
    setApiKey('');
    renderChat();
  });
  renderChat();
}
