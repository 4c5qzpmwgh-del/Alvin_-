// 05 設定：預算規則、分類管理、雲端同步、備份、CSV 匯出、報價代理
import {
  getData, save, replaceData, normalize, getToken, setToken, DEFAULT_PROXY,
  DEFAULT_EXPENSE_CATEGORIES, DEFAULT_INCOME_CATEGORIES,
} from '../store.js';
import { classify } from '../rules.js';
import { holdingValue } from '../insights.js';
import { uploadToCloud, downloadFromCloud } from '../cloud.js';
import { syncedNow, pullIfNewer, autoSyncReady } from '../sync.js';
import { toast } from '../messages.js';
import { $, esc, today, ICON, download, changed } from '../ui.js';

let setSyncState = () => {};

function renderCategories() {
  const c = getData().settings.categories;
  const chip = (type, name) => {
    const locked = (type === 'expense' ? DEFAULT_EXPENSE_CATEGORIES : DEFAULT_INCOME_CATEGORIES).includes(name);
    return `<span class="cat-chip${locked ? ' locked' : ''}">${esc(name)}${locked ? '' : `<button type="button" data-type="${type}" data-name="${esc(name)}" aria-label="刪除 ${esc(name)}">${ICON.x}</button>`}</span>`;
  };
  $('cat-expense').innerHTML = c.expense.map(n => chip('expense', n)).join('');
  $('cat-income').innerHTML = c.income.map(n => chip('income', n)).join('');
}

export function renderSettings() {
  const s = getData().settings;
  $('set-budget').value = s.monthlyBudget || '';
  $('set-cash').value = s.initialCash || '';
  $('set-rules').innerHTML = s.categories.expense.map(c =>
    `<label class="rule"><span>${esc(c)}</span><input type="number" min="0" step="1" data-cat="${esc(c)}" value="${s.rules[c] ?? ''}" placeholder="不檢核" /></label>`).join('');
  $('set-notify').checked = !!s.notify;
  $('set-roast').checked = s.roast !== false;
  $('set-proxy').value = s.proxy || DEFAULT_PROXY;
  $('cloud-token').value = getToken();
  $('cloud-gist').value = s.gistId || '';
  $('set-autosync').checked = s.autoSync !== false;
  renderCategories();
}

function cloudStatus(msg, kind = '') {
  $('cloud-status').textContent = msg;
  $('cloud-status').style.color = kind === 'err' ? 'var(--neg)' : kind === 'ok' ? 'var(--pos)' : '';
}

/* ---------- CSV（加 BOM，Excel 開啟中文不會亂碼）---------- */
const csvCell = v => {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const toCsv = rows => '﻿' + rows.map(r => r.map(csvCell).join(',')).join('\r\n');

function exportTxCsv() {
  const data = getData();
  const rows = [['日期', '類型', '分類', '金額', '備註', '檢核', '來源']];
  [...data.transactions].sort((a, b) => a.date.localeCompare(b.date)).forEach(t => {
    const c = classify(t, data.settings.rules);
    rows.push([t.date, t.type === 'income' ? '收入' : '支出', t.category, t.amount, t.note || '',
      t.type === 'expense' ? c.label : '', t.recurringId ? '固定收支' : t.symbol ? `股利 ${t.symbol}` : '手動']);
  });
  download(`ledger-transactions-${today()}.csv`, toCsv(rows), 'text/csv;charset=utf-8');
}

function exportInvCsv() {
  const data = getData();
  const rows = [['代號', '名稱', '類型', '數量', '平均成本', '現價', '幣別', '成本(TWD)', '市值(TWD)', '損益(TWD)']];
  data.investments.forEach(inv => {
    const h = holdingValue(data, inv);
    rows.push([inv.symbol, inv.name || h.q?.name || '', inv.kind, inv.units, inv.costPrice, h.price ?? '', h.currency,
      Math.round(h.cost), h.value != null ? Math.round(h.value) : '', h.value != null ? Math.round(h.value - h.cost) : '']);
  });
  download(`ledger-portfolio-${today()}.csv`, toCsv(rows), 'text/csv;charset=utf-8');
}

export function initSettings({ syncState }) {
  setSyncState = syncState;

  $('settings-form').addEventListener('submit', async e => {
    e.preventDefault();
    const s = getData().settings;
    s.monthlyBudget = Number($('set-budget').value) || 0;
    s.initialCash = Number($('set-cash').value) || 0;
    s.rules = {};
    document.querySelectorAll('#set-rules input').forEach(i => { if (Number(i.value) > 0) s.rules[i.dataset.cat] = Number(i.value); });
    s.roast = $('set-roast').checked;
    s.notify = $('set-notify').checked;
    if (s.notify && 'Notification' in window && Notification.permission === 'default') {
      const p = await Notification.requestPermission();
      if (p !== 'granted') { s.notify = false; $('set-notify').checked = false; toast('roast', 'NOTICE', '瀏覽器拒絕了通知權限', '將只使用畫面內通知。'); }
    }
    save();
    changed();
    toast('info', 'SETTINGS', '設定已儲存', '', { ms: 3000 });
  });

  // 分類管理
  $('cat-form').addEventListener('submit', e => {
    e.preventDefault();
    const type = $('cat-type').value;
    const name = $('cat-name').value.trim();
    const list = getData().settings.categories[type];
    if (!name) return;
    if (list.includes(name)) { toast('info', 'CATEGORY', `「${name}」已經存在`, '', { ms: 3000 }); return; }
    list.push(name);
    save();
    $('cat-name').value = '';
    changed();
    toast('info', 'CATEGORY', `已新增${type === 'income' ? '收入' : '支出'}分類「${name}」`, type === 'expense' ? '可以在上方幫它設定每筆上限。' : '', { ms: 3500 });
  });
  document.querySelectorAll('.cat-edit').forEach(box => box.addEventListener('click', e => {
    const btn = e.target.closest('button[data-name]');
    if (!btn) return;
    const { type, name } = btn.dataset;
    if (!confirm(`刪除分類「${name}」？已經記錄的帳會保留原本的分類名稱。`)) return;
    const s = getData().settings;
    s.categories[type] = s.categories[type].filter(n => n !== name);
    delete s.rules[name];
    save();
    changed();
  }));

  $('proxy-save').addEventListener('click', () => {
    getData().settings.proxy = $('set-proxy').value.trim() || DEFAULT_PROXY;
    save();
    toast('info', 'PROXY', '報價代理已更新', '', { ms: 3000 });
  });

  // 雲端
  const syncInputs = () => {
    setToken($('cloud-token').value.trim());
    getData().settings.gistId = $('cloud-gist').value.trim();
    save({ touch: false, silent: true });
  };
  // 填好 Token 與 Gist ID 後就自動檢查雲端（新裝置會直接載入資料）
  ['cloud-token', 'cloud-gist'].forEach(id => $(id).addEventListener('change', () => {
    syncInputs();
    if (autoSyncReady()) pullIfNewer({ force: true });
  }));
  $('set-autosync').addEventListener('change', e => {
    getData().settings.autoSync = e.target.checked;
    save({ touch: false, silent: true });
    if (e.target.checked && autoSyncReady()) { pullIfNewer({ force: true }); toast('info', 'SYNC', '已開啟自動同步', '', { ms: 3000 }); }
    else if (!e.target.checked) setSyncState('', '自動同步已關閉');
  });
  $('cloud-save').addEventListener('click', async () => {
    syncInputs();
    cloudStatus('上傳中…'); setSyncState('busy', '同步中');
    try {
      const { gist } = await uploadToCloud();
      syncedNow();
      $('cloud-gist').value = gist.id;
      cloudStatus(`已上傳 · ${new Date().toLocaleString('zh-TW', { hour12: false })}`, 'ok');
      toast('praise', 'CLOUD', '資料已上傳到雲端', `Gist ID：${gist.id}\n${getData().settings.autoSync !== false ? '之後的變更會自動同步。' : ''}換裝置時貼上此 ID 即可導入。`, { ms: 7000 });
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
      syncedNow();
      changed({ reset: true });
      cloudStatus(`已導入 ${d.transactions.length} 筆記錄、${d.investments.length} 筆投資`, 'ok');
    } catch (err) {
      cloudStatus(err.message, 'err'); setSyncState('err', '同步失敗');
    }
  });

  // 備份
  $('file-export').addEventListener('click', () =>
    download(`ledger-backup-${today()}.json`, JSON.stringify(getData(), null, 2), 'application/json'));
  $('file-import').addEventListener('change', async e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = normalize(JSON.parse(await file.text()));
      if (!confirm(`將導入 ${parsed.transactions.length} 筆記錄、${parsed.investments.length} 筆投資，並覆蓋目前資料。確定嗎？`)) return;
      replaceData(parsed);
      save(); // 視為本機的新變更，開啟自動同步時會上傳
      changed({ reset: true });
      toast('praise', 'IMPORT', '資料已導入', '', { ms: 3500 });
    } catch (err) {
      toast('roast', 'IMPORT ERROR', '檔案無法讀取', err.message);
    }
  });

  $('csv-tx').addEventListener('click', exportTxCsv);
  $('csv-inv').addEventListener('click', exportInvCsv);
}
