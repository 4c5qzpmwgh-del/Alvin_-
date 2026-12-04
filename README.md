# LEDGER — 個人財務終端

一個純前端、免安裝的記賬網頁 App：記賬、統計檢核、投資追蹤、毒舌嘲諷／誇獎，並可同步到雲端。
不需要後端伺服器，部署在 GitHub Pages 就能用（手機、電腦都可以）。

## 功能

| 分頁 | 內容 |
| --- | --- |
| **01 記賬** | 新增／編輯／刪除收支（刪除可復原）、分類晶片、即時顯示是否超出每筆上限、本月收入／支出／結餘／預算剩餘、依日期分組與篩選（全部／支出／收入／超標） |
| **02 統計** | 本月花了多少、賺了多少、結餘、「本可省下」的金額；支出結構環圖；自動檢核每筆消費為 **節省／正常／不必要**；不必要消費清單；每日支出長條圖（含日均預算線）；整月評語 |
| **03 投資** | 記錄股票／ETF／基金持倉，自動抓 Yahoo Finance 最新價、日漲跌、近一個月走勢圖；市值、損益、報酬率；外幣標的自動換算台幣；抓不到報價時可填手動價格 |
| **04 設定** | 月預算、各分類每筆上限、嘲諷機制與系統通知開關、GitHub Gist 雲端上傳／導入、JSON 本地備份、報價代理設定 |

### 消費檢核規則

每個支出分類可設定「每筆上限」（預設：餐飲 200、娛樂 1500、購物 2000、交通 500、其他 1000，可在設定頁修改）：

- **不必要**：金額 > 上限
- **正常**：上限 × 80% < 金額 ≤ 上限
- **節省**：金額 ≤ 上限 × 80%（低於上限 20% 以上）

### 嘲諷／誇獎機制

- 記一筆超過上限的支出 → 跳出嘲諷通知，並要求你減少花費
- 本月支出達預算 80% → 警告；超過預算 → 嘲諷（打開 App 時每天最多提醒一次，每次記帳也會檢查）
- 在上限內 → 誇獎；低於上限 20% 以上 → 大力誇獎
- 開啟「系統通知」後，App 在背景時也會跳出系統通知

## 使用方式

### 部署到 GitHub Pages

1. 到存放庫 **Settings → Pages → Build and deployment → Source** 選 **GitHub Actions**
2. 推送到 `main` 後，`.github/workflows/pages.yml` 會自動部署
3. 網址為 `https://<帳號>.github.io/<存放庫名>/`

### 本機執行

因為使用 ES Modules，需要透過 HTTP 開啟（不能直接雙擊 `index.html`）：

```bash
python3 -m http.server 8000
```

然後打開 http://localhost:8000

## 雲端同步（GitHub Gist）

1. 到 GitHub → Settings → Developer settings → Personal access tokens，建立一組 **只勾選 `gist` 權限** 的 Token
2. 在 App 設定頁填入 Token，按「上傳到雲端」→ 會建立一個**私人 Gist** 並自動填入 Gist ID
3. 換裝置時：填入同一組 Token 與 Gist ID，按「從雲端導入」

Token 只存在該裝置瀏覽器的 localStorage，不會被寫進同步資料。

## 報價來源

報價來自 Yahoo Finance。瀏覽器有 CORS 限制，所以需透過代理：

- 預設使用公共代理 `corsproxy.io`（免設定，但可能不穩）
- 建議部署 `worker/cors-proxy.js` 到 Cloudflare Workers（免費），只轉發 Yahoo Finance 的請求，再把 `https://<你的worker>.workers.dev/?url=` 填進設定頁

代號格式：上市 `2330.TW`、上櫃 `6488.TWO`、美股 `AAPL`／`VOO`。

## 操作小技巧

- 鍵盤 `←` `→` 或 `1`–`4` 切換分頁；手機可左右滑動
- 網址 `#stats`、`#invest` 可直接開到指定分頁

## 專案結構

```
index.html            介面
css/style.css         樣式與分頁轉場動畫
js/app.js             分頁、各頁渲染與互動
js/store.js           資料存取（localStorage）
js/rules.js           統計與消費檢核規則
js/messages.js        嘲諷／誇獎與通知
js/quotes.js          報價抓取與走勢圖
js/cloud.js           GitHub Gist 雲端同步
worker/cors-proxy.js  Cloudflare Workers 報價代理
```
