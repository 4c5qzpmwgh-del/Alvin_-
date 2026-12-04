// 自動同步：資料變更後自動上傳；開啟/切回 App 時檢查雲端是否有其他裝置的新資料
import { getData, onSave, replaceData, getToken } from './store.js';
import { uploadToCloud, fetchCloud, keepLocalPrefs } from './cloud.js';

const LAST_KEY = 'money-roast-tracker:last-synced'; // 上次和雲端一致時的 updatedAt（只存本機）
const DELAY = 3000;

let ui = { state: () => {}, toast: () => {}, imported: () => {} };
let timer = null;
let inFlight = null;
let pending = false;
let conflict = false;
let lastCheck = 0;

const lastSynced = () => localStorage.getItem(LAST_KEY) || '';
const markSynced = updatedAt => localStorage.setItem(LAST_KEY, updatedAt);
const time = () => new Date().toLocaleTimeString('zh-TW', { hour12: false, hour: '2-digit', minute: '2-digit' });

/** 已填 Token 與 Gist ID，且開啟自動同步 */
export function autoSyncReady() {
  const s = getData().settings;
  return s.autoSync !== false && !!getToken() && !!s.gistId;
}

export const hasConflict = () => conflict;

/** 手動上傳或導入成功後呼叫：兩邊已一致，解除衝突 */
export function syncedNow() {
  conflict = false;
  markSynced(getData().updatedAt);
  ui.state('ok', `已同步 ${time()}`);
}

function schedule() {
  if (!autoSyncReady() || conflict) return;
  clearTimeout(timer);
  ui.state('busy', '等待同步…');
  timer = setTimeout(() => flush(), DELAY);
}

/** 立即上傳尚未同步的變更 */
export async function flush({ keepalive = false } = {}) {
  clearTimeout(timer);
  timer = null;
  if (!autoSyncReady() || conflict) return;
  if (getData().updatedAt === lastSynced()) return;
  const d = getData();
  if (!lastSynced() && !d.transactions.length && !d.investments.length && !d.goals.length && !d.recurring.length) return;
  if (inFlight) { pending = true; return inFlight; }
  ui.state('busy', '同步中');
  inFlight = (async () => {
    try {
      const { updatedAt } = await uploadToCloud({ keepalive });
      markSynced(updatedAt);
      ui.state('ok', `已同步 ${time()}`);
    } catch (err) {
      ui.state('err', '同步失敗');
      ui.toast('roast', 'SYNC', '自動上傳失敗', `${err.message}\n一分鐘後會再試一次。`, { ms: 6000, key: 'sync' });
      timer = setTimeout(() => flush(), 60000);
    } finally {
      inFlight = null;
      if (pending) { pending = false; schedule(); }
    }
  })();
  return inFlight;
}

/**
 * 和雲端比對：
 * - 只有雲端變了（別的裝置上傳過）→ 自動導入
 * - 只有本機變了 → 上傳
 * - 兩邊都變了 → 暫停自動同步，讓使用者選
 */
export async function pullIfNewer({ force = false } = {}) {
  if (!autoSyncReady()) return;
  if (!force && Date.now() - lastCheck < 30000) return; // 30 秒內不重複檢查
  lastCheck = Date.now();
  if (inFlight) await inFlight;

  let cloud;
  try {
    ui.state('busy', '檢查雲端');
    cloud = await fetchCloud();
  } catch (err) {
    ui.state('err', '無法連線雲端');
    return;
  }
  const local = getData();
  const last = lastSynced();
  const cloudAt = cloud.updatedAt || '';
  const localEmpty = !local.transactions.length && !local.investments.length && !local.goals.length && !local.recurring.length;
  const cloudEmpty = !cloud.transactions?.length && !cloud.investments?.length && !cloud.goals?.length && !cloud.recurring?.length;
  let cloudChanged = cloudAt !== last && cloudAt !== local.updatedAt;
  const localChanged = local.updatedAt !== last;
  // 這台裝置還沒有同步紀錄（例如之前只用過手動上傳）：雲端比本機舊，就當作只有本機有變更
  if (!last && !localEmpty && cloudAt && cloudAt < local.updatedAt) cloudChanged = false;
  // 安全規則：本機是空的、雲端有資料 → 一律載入雲端，絕不用空資料覆蓋雲端
  if (localEmpty && !cloudEmpty) cloudChanged = true;

  if (!cloudChanged) {
    if (localChanged) await flush(); else ui.state('ok', `已同步 ${time()}`);
    return;
  }
  // 本機沒有未同步的變更，或本機根本沒有資料 → 直接用雲端資料
  if (!localChanged || localEmpty) {
    keepLocalPrefs(cloud);
    replaceData(cloud);
    markSynced(cloudAt);
    ui.state('ok', `已同步 ${time()}`);
    ui.imported();
    ui.toast('info', 'SYNC', '已載入其他裝置的最新資料', '', { ms: 3500, low: true });
    return;
  }

  conflict = true;
  clearTimeout(timer);
  ui.state('err', '同步衝突');
  const fmt = s => (s ? new Date(s).toLocaleString('zh-TW', { hour12: false }) : '未知');
  ui.toast('roast', 'SYNC · 需要你決定', '雲端和這台裝置都有尚未同步的變更',
    `雲端：${fmt(cloudAt)}\n這台：${fmt(local.updatedAt)}\n點這裡改用雲端版本；或到設定頁按「上傳到雲端」保留這台的版本。`, {
      ms: 15000, urgent: true, key: 'sync',
      onClick: () => {
        if (!confirm('改用雲端版本？這台裝置上尚未同步的變更會被覆蓋。')) return;
        keepLocalPrefs(cloud);
        replaceData(cloud);
        syncedNow();
        ui.imported();
      },
    });
}

export function initAutoSync({ state, toast, imported }) {
  ui = { state, toast, imported };
  onSave(schedule);

  // 切走或關閉頁面時，立刻送出還沒上傳的變更；切回來時檢查雲端
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { if (timer) flush({ keepalive: true }); }
    else pullIfNewer();
  });
  window.addEventListener('pagehide', () => { if (timer) flush({ keepalive: true }); });

  if (getToken() && getData().settings.gistId && getData().settings.autoSync === false) state('', '自動同步已關閉');
  return autoSyncReady() ? pullIfNewer({ force: true }) : Promise.resolve();
}
