// 雲端同步：存到使用者自己的私人 GitHub Gist
import { getData, replaceData, save, getToken } from './store.js';

const API = 'https://api.github.com/gists';
const FILE = 'money-roast-tracker.json';

function headers() {
  const token = getToken();
  if (!token) throw new Error('請先填入 GitHub Token');
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
}

async function check(res) {
  if (res.ok) return res.json();
  let msg = `HTTP ${res.status}`;
  try { msg += `：${(await res.json()).message}`; } catch { /* ignore */ }
  if (res.status === 401) msg += '（Token 無效或過期）';
  if (res.status === 404) msg += '（找不到 Gist，或 Token 沒有 gist 權限）';
  throw new Error(msg);
}

/** 上傳：有 gistId 就更新，沒有就建立新的私人 Gist */
export async function uploadToCloud({ keepalive = false } = {}) {
  const data = getData();
  const content = JSON.stringify(data);
  const body = {
    description: '毒舌記賬本 Money Roast Tracker 備份',
    files: { [FILE]: { content } },
  };
  const id = data.settings.gistId?.trim();
  // keepalive 讓關閉頁面時的上傳也能送出（瀏覽器限制約 64KB）
  const ka = keepalive && content.length < 60000;
  const res = id
    ? await fetch(`${API}/${id}`, { method: 'PATCH', headers: headers(), body: JSON.stringify(body), keepalive: ka })
    : await fetch(API, { method: 'POST', headers: headers(), body: JSON.stringify({ ...body, public: false }) });
  const gist = await check(res);
  if (data.settings.gistId !== gist.id) {
    data.settings.gistId = gist.id;
    save({ touch: false, silent: true });
  }
  return { gist, updatedAt: data.updatedAt };
}

/** 讀取雲端資料（不寫入本機） */
export async function fetchCloud(gistId) {
  const id = (gistId || getData().settings.gistId || '').trim();
  if (!id) throw new Error('請先填入 Gist ID');
  const gist = await check(await fetch(`${API}/${id}`, { headers: headers(), cache: 'no-store' }));
  const file = gist.files?.[FILE];
  if (!file) throw new Error(`這個 Gist 裡沒有 ${FILE}`);
  // 檔案太大時 GitHub 會截斷 content，需改抓 raw_url
  const text = file.truncated ? await (await fetch(file.raw_url, { cache: 'no-store' })).text() : file.content;
  const parsed = JSON.parse(text);
  parsed.settings = { ...(parsed.settings || {}), gistId: id };
  return parsed;
}

/** 下載並覆蓋本機資料 */
export async function downloadFromCloud(gistId) {
  const parsed = await fetchCloud(gistId);
  keepLocalPrefs(parsed);
  replaceData(parsed);
  return getData();
}

/** 這台裝置自己的偏好（通知權限、自動同步開關）不被其他裝置覆蓋 */
export function keepLocalPrefs(parsed) {
  const s = getData().settings;
  parsed.settings = { ...parsed.settings, notify: s.notify, autoSync: s.autoSync };
}
