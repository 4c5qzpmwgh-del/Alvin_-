// 共用的介面工具
import { monthKey } from './rules.js';

export const $ = id => document.getElementById(id);
export const money = n => (n < 0 ? '−' : '') + Math.abs(Math.round(n)).toLocaleString('zh-TW');
export const signed = n => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(Math.round(n)).toLocaleString('zh-TW');
export const pct = (n, digits = 0) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n * 100).toFixed(digits)}%`;
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const today = () => {
  const d = new Date();
  return `${monthKey(d)}-${String(d.getDate()).padStart(2, '0')}`;
};
export const WEEK = ['日', '一', '二', '三', '四', '五', '六'];
export const PALETTE = ['#f2a93b', '#5fd3a0', '#7aa7ff', '#ff6b5b', '#c49bff', '#e8e6e1', '#4fc3d9', '#8b8d90'];

export const ICON = {
  edit: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M11 2.5l2.5 2.5L6 12.5H3.5V10z"/></svg>',
  del: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.5 8.5h6l.5-8.5"/></svg>',
  x: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M4 4l8 8M12 4l-8 8"/></svg>',
  pause: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M6 4v8M10 4v8"/></svg>',
  play: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M5 3.5l7 4.5-7 4.5z"/></svg>',
};

/** 資料變更通知：各頁面改了資料後呼叫 changed()，由 app.js 統一重繪 */
const listeners = [];
export const onChange = fn => listeners.push(fn);
export const changed = (opts) => listeners.forEach(fn => fn(opts));

/** 數字滾動動畫 */
export function setNum(el, value, fmt = money, cls) {
  const from = Number(el.dataset.v ?? 0);
  el.dataset.v = value;
  if (cls !== undefined) el.className = `v ${cls}`;
  if (from === value || !Number.isFinite(from)) { el.textContent = fmt(value); return; }
  const t0 = performance.now(), dur = 700;
  const step = t => {
    const p = Math.min(1, (t - t0) / dur);
    const e = 1 - Math.pow(1 - p, 4);
    el.textContent = fmt(from + (value - from) * e);
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** 環圖 + 圖例。entries: [[label, value], ...] */
export function renderDonut(svg, legend, entries, { center = 'TOTAL' } = {}) {
  entries = entries.filter(e => e[1] > 0).sort((a, b) => b[1] - a[1]);
  const total = entries.reduce((s, e) => s + e[1], 0);
  const R = 48, C = 2 * Math.PI * R;
  let offset = 0;
  let html = `<circle cx="60" cy="60" r="${R}" stroke="var(--line)" />`;
  entries.forEach(([, v], i) => {
    const len = total ? (v / total) * C : 0;
    const gap = entries.length > 1 ? Math.min(1.5, len / 3) : 0;
    html += `<circle cx="60" cy="60" r="${R}" stroke="${PALETTE[i % PALETTE.length]}"
      stroke-dasharray="0 ${C}" data-dash="${Math.max(0, len - gap)} ${C}" stroke-dashoffset="${-offset}" />`;
    offset += len;
  });
  html += `<text x="60" y="57" text-anchor="middle" font-size="7" fill="var(--muted)" style="letter-spacing:.2em">${esc(center)}</text>
           <text x="60" y="70" text-anchor="middle" font-size="12">${money(total)}</text>`;
  svg.innerHTML = html;
  requestAnimationFrame(() => requestAnimationFrame(() =>
    svg.querySelectorAll('circle[data-dash]').forEach(c => c.setAttribute('stroke-dasharray', c.dataset.dash))));

  legend.innerHTML = entries.length
    ? entries.map(([k, v], i) => `<li><span class="sw" style="background:${PALETTE[i % PALETTE.length]}"></span>
        <span>${esc(k)}</span><span class="n">${money(v)}</span><span class="p">${Math.round(v / total * 100)}%</span></li>`).join('')
    : '<li class="muted" style="display:block">尚無資料</li>';
}

/** 下載文字檔 */
export function download(filename, text, type) {
  const blob = new Blob([text], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
