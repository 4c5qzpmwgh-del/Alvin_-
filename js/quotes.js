// 投資報價：Yahoo Finance chart API（透過 CORS 代理）
import { getData, save, DEFAULT_PROXY } from './store.js';

function proxied(url) {
  const prefix = getData().settings.proxy?.trim() || DEFAULT_PROXY;
  return prefix + encodeURIComponent(url);
}

/** 抓單一標的：最新價、前收、近一個月日收盤 */
export async function fetchQuote(symbol) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=1mo&interval=1d`;
  const res = await fetch(proxied(url));
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = await res.json();
  const r = json?.chart?.result?.[0];
  if (!r) throw new Error(json?.chart?.error?.description || '查無此代號');
  const closes = (r.indicators?.quote?.[0]?.close || []).filter(v => v != null);
  const price = r.meta.regularMarketPrice ?? closes.at(-1);
  // 前一交易日收盤：優先用日線倒數第二筆，否則用 meta
  const prevClose = closes.length >= 2 ? closes.at(-2) : (r.meta.chartPreviousClose ?? r.meta.previousClose);
  return {
    price,
    prevClose,
    currency: r.meta.currency,
    name: r.meta.longName || r.meta.shortName || '',
    history: closes.map(v => Math.round(v * 1000) / 1000),
    updated: new Date().toISOString(),
  };
}

/** 更新所有已記錄標的的報價，回傳 { ok, failed: [{symbol, error}] } */
export async function refreshAll(onProgress) {
  const data = getData();
  const symbols = [...new Set(data.investments.map(i => i.symbol.trim().toUpperCase()))];
  const failed = [];
  let ok = 0;
  await Promise.all(symbols.map(async s => {
    try {
      data.quotes[s] = await fetchQuote(s);
      ok++;
    } catch (e) {
      failed.push({ symbol: s, error: e.message });
    }
    onProgress?.(ok + failed.length, symbols.length);
  }));

  // 非台幣計價的標的：抓匯率換算成台幣（例如 USDTWD=X）
  const currencies = new Set(symbols.map(s => data.quotes[s]?.currency).filter(c => c && c !== 'TWD'));
  await Promise.all([...currencies].map(async cur => {
    try {
      const fx = await fetchQuote(`${cur}TWD=X`);
      data.quotes[`FX:${cur}`] = { price: fx.price, updated: fx.updated };
    } catch (e) {
      failed.push({ symbol: `${cur}/TWD 匯率`, error: e.message });
    }
  }));
  save({ touch: false }); // 報價是快取，不算使用者的變更
  return { ok, failed };
}

/** 迷你走勢圖 SVG */
export function sparkline(values, w = 120, h = 32) {
  if (!values || values.length < 2) return '<span class="muted">—</span>';
  const min = Math.min(...values), max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) =>
    `${(i / (values.length - 1) * w).toFixed(1)},${(h - 2 - (v - min) / span * (h - 4)).toFixed(1)}`).join(' ');
  const up = values.at(-1) >= values[0];
  const color = up ? 'var(--up)' : 'var(--down)'; // 紅漲綠跌
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="近一個月走勢${up ? '上漲' : '下跌'}">
    <polyline fill="none" stroke="${color}" stroke-width="1.8" stroke-linejoin="round" points="${pts}"/></svg>`;
}
