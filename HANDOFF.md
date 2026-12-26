# 🤝 MeetingSummary Pro — 專案交接文件 (HANDOFF)

> **最後更新 / 封存日期**：2026-12-26 (Asia/Taipei)  
> **Session 狀態**：✅ 已複查封存（Code Baseline: `d0073f1`，CI Run `#51870628195` 全綠）  
> **當前分支**：`main`  
> **線上環境**：`https://chun-chieh-chang.github.io/MeetingSummary/`  
> **關聯文件**：[ROADMAP.md](ROADMAP.md) ｜ [DEV_LOG.md](DEV_LOG.md) ｜ [README.md](README.md) ｜ [Wiki Index](wiki/index.md)

---

## 1. 專案現況快照 (Current State Snapshot)

`MeetingSummary Pro` 是一款純前端 Serverless 架構（React 19 + TypeScript 6 + Vite 8 + PWA）的會議錄音、逐字稿與 AI 結構化摘要系統，部署於 GitHub Pages。

### 已完成並上線之核心能力（含 ROADMAP Phase 1～4 全階段）
1. **雙 AI 供應商「全動態最新模型同步」**：
   - **Agnes AI（內建 Key）**：透過 [`src/services/agnesApi.ts`](src/services/agnesApi.ts) 呼叫 OpenAI 相容端點 `GET ${AGNES_BASE_URL}/models`，自動排除影像／影片等非文字模型並將最新版本（如 `agnes-3.0-flash`、`agnes-3.0-pro`）排於最前，無縫跟隨 Agnes 3.0+ 更新；若清單暫無法取得則自動 fallback 至 `agnes-3.0-flash`。
   - **Google AI Studio (Gemini)**：透過 [`src/services/geminiApi.ts`](src/services/geminiApi.ts) 使用使用者於介面輸入之本機 API Key，分頁查詢 `GET /v1beta/models` 即時列舉支援 `generateContent` 的最新 Gemini 模型。
2. **原生音訊直傳大模型（Google AI Studio Native Audio）**：
   - 支援 **「🎙️ 原生音訊直傳」**（`MediaRecorder` 長時錄音、無 4 分鐘上限、保留音訊 `<audio>` 試聽與 **💾 下載原始錄音** 防呆備份）與 **「📂 上傳會議錄音檔」**（`.mp3` / `.m4a` / `.wav` / `.webm` / `.ogg` / `.aac` / `.flac`）。
   - 雙軌直傳：≤ 15 MB 走 `inline_data`；> 15 MB 自動走 Gemini **Files API** Resumable Upload，分析完成或異常後自動呼叫 `DELETE` 刪除雲端暫存音訊。
3. **高韌性錄音狀態機與防呆保護（Phase 1 & 2）**：
   - 停止 STT 時等待瀏覽器最終結算並刷入殘留 `interimTranscriptRef`，杜絕最後一句話消失。
   - 致命錯誤斷路器（`not-allowed`、`audio-capture`、`service-not-allowed` 立即中止計時並釋放資源；`network` 退避重試上限保護）＋ 元件卸載清理。
   - 提供 **「➕ 開始新會議」** 按鈕（保留歷史與 API Key）、繼續錄音累加時長、4 分鐘達上限自動暫停分段（不強制扣 API 額度）與精確秒數倒數。
   - Android Chrome 單輪防疊字與前後綴重疊去重（[`src/utils/transcript.ts`](src/utils/transcript.ts)）、多語系智慧標點（中／日 `。`、英 `. `）。
   - Screen Wake Lock 錄音防休眠、`localStorage` 容錯與 `QuotaExceededError` 非破壞性提示（[`src/utils/storage.ts`](src/utils/storage.ts)）、API 逾時（文字 90s／音訊 180s）與 **「⏹ 取消分析」** 按鈕。
4. **安全 Markdown 表格渲染、列印與 PWA 優化（Phase 4）**：
   - 純 React XSS-safe [`MarkdownRenderer`](src/components/MarkdownRenderer.tsx)（零 `dangerouslySetInnerHTML`，完整支援 GFM 表格）＋ 一鍵「📋 複製」與單欄無截斷 `@media print` PDF 輸出。
   - PWA Workbox Precache 已完成去重，Gemini API 明確設定 `NetworkOnly`，CI Node 版本升級至 22。

---

## 2. 關鍵架構認知與開發守則 (Critical Context & Guardrails)

### ⚠️ 守則 A：`npm run validate` CI 守門腳本規則
[`package.json`](package.json) 與 [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) 驗證：
```js
c.includes('AGNES_BASE_URL') && c.includes('fetchAgnesModels') && !c.includes('GoogleGenerativeAI')
```
- **不可**在 [`src/App.tsx`](src/App.tsx) 引入 `@google/generative-ai` 或出現 `GoogleGenerativeAI` 字串；Google AI Studio 一律經由 [`src/services/geminiApi.ts`](src/services/geminiApi.ts) 使用原生 REST `fetch`。
- Agnes 模型已全面改為動態探索（[`fetchAgnesModels`](src/services/agnesApi.ts)）並以 `agnes-3.0-flash` 為預設 fallback，切勿重新寫死舊版 `2.0`。

### ⚠️ 守則 B：`localStorage` 儲存鍵值規範
| 常數名稱 | `localStorage` Key | 用途 |
| :--- | :--- | :--- |
| `STORAGE_KEYS.history` | `meeting_history_v2` | 會議歷史紀錄陣列 (`MeetingRecord[]`) |
| `STORAGE_KEYS.provider` | `meeting_ai_provider` | 當前供應商 (`'agnes' \| 'gemini'`) |
| `STORAGE_KEYS.recordingMode` | `meeting_recording_mode` | Gemini 模式偏好 (`'audio' \| 'stt'`) |
| `STORAGE_KEYS.agnesModel` | `meeting_agnes_model` | 使用者選擇／同步之最新 Agnes 模型 ID |
| `STORAGE_KEYS.geminiApiKey` | `meeting_gemini_api_key` | 使用者自行輸入之 Google AI Studio API Key |
| `STORAGE_KEYS.geminiModel` | `meeting_gemini_model` | 使用者選擇／同步之最新 Gemini 模型 ID |

### ⚠️ 守則 C：實機驗收重點與後續建議
1. **實機麥克風與手機測試**：已在 Node 環境完成核心工具與建置／PWA 驗證，建議於線上 GitHub Pages 實機測試 Android Chrome STT 連續收音、iOS/Android Screen Wake Lock、以及 >15MB 音訊檔上傳 Files API 流程。
2. **公開前端金鑰安全**：`VITE_AGNES_API_KEY` 仍屬於純前端建置注入，建議於 Agnes API 後台設定 HTTP Referrer（限 `chun-chieh-chang.github.io`）與每日配額上限。

---

## 3. 關鍵檔案地圖 (Key File Map)

| 檔案路徑 | 職責說明 |
| :--- | :--- |
| [`src/App.tsx`](src/App.tsx) | 主應用元件：雙供應商切換、動態模型同步、雙模式錄音狀態機（Native Audio + 即時音量條 + STT）、逐字稿編修／貼上、Wake Lock、取消分析、歷史與匯出 |
| [`src/services/agnesApi.ts`](src/services/agnesApi.ts) | Agnes AI REST 服務：`/v1/models` 動態模型同步排序（優先 3.0+）與 `/v1/chat/completions` 呼叫 |
| [`src/services/geminiApi.ts`](src/services/geminiApi.ts) | Google AI Studio REST 服務：`/v1beta/models` 分頁探索、文字 `:generateContent`、原生音訊直傳（`inline_data` ＋ Files API 自動清理） |
| [`src/utils/storage.ts`](src/utils/storage.ts) | 容錯 `localStorage` 讀寫與 `QuotaExceededError` 偵測 |
| [`src/utils/transcript.ts`](src/utils/transcript.ts) | 多語系標點銜接、Android／重啟重複疊字去重、`MediaRecorder` MIME 偵測與檔案大小格式化 |
| [`src/components/MarkdownRenderer.tsx`](src/components/MarkdownRenderer.tsx) | 純 React XSS-safe Markdown 渲染器（支援 GFM 表格、標題、清單、程式碼區塊、安全連結） |
| [`tests/*.test.ts`](tests/) | Node 22 原生自動化單元測試（Agnes 3.0 同步、Gemini 分頁、逐字稿去重／標點、Storage 容錯） |
| [`src/App.css`](src/App.css) | Sea Salt Blue 樣式、模式切換、音訊備份卡片、即時音量條、逐字稿編輯器、Markdown 表格、RWD 與單欄 `@media print` |
| [`vite.config.ts`](vite.config.ts) | Vite + PWA Workbox（去重 precache、`NetworkOnly` Gemini API） |
| [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) | GitHub Pages CI/CD（Node 22、`npm run validate`、`npm run lint`、`npm test`、`npm run build`） |
| [`ROADMAP.md`](ROADMAP.md) | 專案四階段路線圖與全數驗收標準（AC） |
| [`DEV_LOG.md`](DEV_LOG.md) | 完整 PDCA / RCA / CAPA 開發紀錄 |

---

## 4. 提交與推送前必跑檢核 (Pre-push Verification Checklist)

```bash
npm run validate
npm run lint
npm test
npm run build
```
