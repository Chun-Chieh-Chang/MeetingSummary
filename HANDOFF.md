# 🤝 MeetingSummary Pro — 專案交接文件 (HANDOFF)

> **最後更新**：2026-12-26 (Asia/Taipei)  
> **當前分支**：`main`  
> **線上環境**：`https://chun-chieh-chang.github.io/MeetingSummary/`  
> **關聯文件**：[ROADMAP.md](ROADMAP.md) ｜ [DEV_LOG.md](DEV_LOG.md) ｜ [README.md](README.md) ｜ [Wiki Index](wiki/index.md)

---

## 1. 專案現況快照 (Current State Snapshot)

`MeetingSummary Pro` 是一款純前端 Serverless 架構（React 19 + TypeScript 6 + Vite 8 + PWA）的會議逐字稿與 AI 結構化摘要系統，部署於 GitHub Pages。

### 已上線核心能力
1. **雙 AI 供應商架構**（Commit `c9ae157` 已部署上線）：
   - **Agnes AI（內建）**：透過 CI 建置時由 GitHub Actions Secrets 注入 `VITE_AGNES_API_KEY`，呼叫 OpenAI 相容端點 `/v1/chat/completions`（預設模型 `agnes-2.0-flash`）。
   - **Google AI Studio (Gemini)**：使用者於前端介面輸入自己的 API Key（僅儲存於瀏覽器 `localStorage`），自動呼叫 `GET https://generativelanguage.googleapis.com/v1beta/models`（支援 `nextPageToken` 分頁）**即時列舉最新可用 Gemini 模型**，不再依賴寫死的模型清單。
2. **動態模型篩選與重新分析**：
   - 自動篩選 `gemini-*` 且 `supportedGenerationMethods` 含 `generateContent` 的模型，排除 `embedding`、`imagen`、`veo`、`tts`、`native-audio`、`image`、`live`、`robotics` 等非文字摘要模型，並依 `-latest` 與版本號自動排序。
   - 支援「🔄 同步模型」手動刷新與「✨ 重新分析」切換不同模型重跑現有逐字稿。
3. **本地語音辨識與匯出**：
   - 使用瀏覽器 `Web Speech API (SpeechRecognition)` 進行中／英／日即時語音轉文字。
   - 支援本機 `localStorage` 會議歷史紀錄、Markdown (`.md`) 下載與瀏覽器 PDF 列印。

---

## 2. 關鍵架構認知與開發守則 (Critical Context & Guardrails)

接手開發的工程師或 AI Agent **動工前請務必注意以下 4 點**：

### ⚠️ 守則 A：`npm run validate` CI 守門腳本限制
[`package.json`](package.json) 與 [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) 內建以下驗證指令：
```js
c.includes('agnes-2.0-flash') && c.includes('AGNES_BASE_URL') && !c.includes('GoogleGenerativeAI')
```
- **絕對不可**在 [`src/App.tsx`](src/App.tsx) 中出現 `GoogleGenerativeAI` 字串（即使是註解也不行），否則 CI 部署會直接失敗。
- Google AI Studio 一律透過 [`src/services/geminiApi.ts`](src/services/geminiApi.ts) 使用原生 REST `fetch` 串接。

### ⚠️ 守則 B：目前錄音「尚未」將真實音訊直傳大模型
- 現況為 **兩段式純文字串接**：`Web Speech API` 轉純文字 → 將純文字包入 Prompt 送給大模型。
- 大模型目前「聽不到真實聲音」，因此語者分離僅靠文字上下文推論，且逐字稿精準度受限於瀏覽器 STT。
- **升級方向**已規劃於 [ROADMAP.md](ROADMAP.md) **Phase 3（R3.1 & R3.2）**：在 Google AI Studio 模式下啟用 `MediaRecorder` 錄製真實音訊（及音訊檔上傳），透過 `inline_data`（≤15MB）與 Gemini Files API（>15MB）直接將音訊餵給 Gemini 模型。

### ⚠️ 守則 C：`localStorage` 儲存鍵值規範
所有本機狀態鍵值統一集中於 [`src/App.tsx`](src/App.tsx) 的 `STORAGE_KEYS`：
| 常數名稱 | `localStorage` Key | 用途 |
| :--- | :--- | :--- |
| `STORAGE_KEYS.history` | `meeting_history_v2` | 會議歷史紀錄陣列 (`MeetingRecord[]`) |
| `STORAGE_KEYS.provider` | `meeting_ai_provider` | 當前選擇的供應商 (`'agnes' \| 'gemini'`) |
| `STORAGE_KEYS.geminiApiKey` | `meeting_gemini_api_key` | 使用者自行輸入的 Google AI Studio API Key |
| `STORAGE_KEYS.geminiModel` | `meeting_gemini_model` | 使用者上次選擇的 Gemini 模型 ID |

### ⚠️ 守則 D：樣式與 RWD 規範
- 色彩系統定義於 [`src/index.css`](src/index.css)（**Sea Salt Blue** 淺色玻璃擬態 Glassmorphism）。
- 版面結構必須維持 `.app-container` 下的 **左側 `.sidebar` + 右側 `.main-content`（內含 `.content-grid`）**，切勿破壞 Flex 層級（歷史事故詳見 [`DEV_LOG.md`](DEV_LOG.md) `UI Layout Collapse Restoration`）。

---

## 3. 待辦任務與下一棒接手順序 (Next Steps for Incoming Developer / Agent)

完整問題根因與驗收標準（Acceptance Criteria）已詳列於 **[ROADMAP.md](ROADMAP.md)**，建議依下列順序分批實作與驗收：

### 第一優先：Phase 1（P0 — 核心錄音與逐字稿狀態機修復）
- [ ] **R1.1 停止錄音保留未結算語句**：在 [`src/App.tsx`](src/App.tsx) 新增 `interimTranscriptRef` 與 `isStopping` 狀態，等待 `onend`（含 800ms fallback timeout）刷入最後一句話，解決按停止瞬間掉字與誤判空語音問題。
- [ ] **R1.2 麥克風致命錯誤斷路器**：在 `recognition.onerror` 攔截 `not-allowed`、`audio-capture`、`service-not-allowed`，立即停止計時器並將 `isRecordingRef.current = false`，阻斷 `onend` 無限重啟死迴圈；補齊 unmount `useEffect` 清理。
- [ ] **R1.3 新增「➕ 新會議」按鈕與累計時長**：解開 `hasStoppedOnce` 鎖死在 `Continue Recording` 的卡點；繼續錄音時累加 `duration` 而非歸零；區分歷史紀錄檢視狀態。
- [ ] **R1.4 分段計時器去副作用與倒數修正**：移除 `setSegmentTimer` state updater 內的 `stopRecording()` 呼叫（相容 `<React.StrictMode>`），使用 `durationRef` 解決歷史紀錄存成 `0:00` 的過期閉包問題，將 `3:01~3:59` 倒數改為顯示剩餘秒數，且達 4 分鐘時僅「自動暫停分段」而不強制打 API。
- [ ] **R1.5 Android 行動端防疊字**：處理 Android Chrome `webkitSpeechRecognition` 累積結果重複疊字與桌面版 ~60 秒自動重啟緩衝。

### 第二優先：Phase 2（P1 — 執行期韌性與防休眠）
- [ ] **R2.1 `localStorage` 防白屏與配額保護**：`JSON.parse` 包覆 `try/catch`；將 `saveToHistory` 移出 AI 請求的 `try/catch`，避免 `QuotaExceededError` 覆蓋已生成的 AI 摘要。
- [ ] **R2.2 Screen Wake Lock 防休眠**：錄音期間申請 `navigator.wakeLock.request('screen')`，防止手機螢幕熄滅切斷收音。
- [ ] **R2.3 API 逾時與手動取消**：為 Agnes 與 Gemini API 加入 `AbortController`（90 秒逾時 + UI「取消分析」按鈕）。

### 第三優先：Phase 3（P1/P2 — 音訊直傳 Gemini 無縫整合）
- [ ] **R3.1 `MediaRecorder` 真實錄音與本地音訊下載備份**（Gemini 模式無 4 分鐘限制）。
- [ ] **R3.2 音訊直傳 Gemini（≤15MB `inline_data` ／ >15MB Files API）與外部錄音檔上傳**，實現真實聲紋語者分離。

### 第四優先：Phase 4（P2 — 渲染、標點與基礎設施優化）
- [ ] **R4.1 安全 Markdown HTML 渲染（支援表格與防 XSS）與 `@media print` 單欄列印優化**。
- [ ] **R4.2 多語系智慧標點銜接**（修復 `en-US` 強制補中文全形句號問題）。
- [ ] **R4.3 [`vite.config.ts`](vite.config.ts) PWA `includeAssets` 去重與 GitHub Actions Node 版本升級**。

---

## 4. 關鍵檔案地圖 (Key File Map)

| 檔案路徑 | 職責說明 |
| :--- | :--- |
| [`src/App.tsx`](src/App.tsx) | 主應用元件：供應商切換、Web Speech API 錄音狀態機、會議歷史管理、匯出與 UI 佈局 |
| [`src/services/geminiApi.ts`](src/services/geminiApi.ts) | Google AI Studio REST 服務：`/v1beta/models` 動態模型分頁列舉、篩選排序、`:generateContent` 摘要呼叫 |
| [`src/App.css`](src/App.css) | 雙欄佈局、控制項、動畫、Modal、Toast、響應式（`@media (max-width: 768px)`）與列印樣式 |
| [`src/index.css`](src/index.css) | Sea Salt Blue 設計 Token（CSS Variables）與 `.glass-card` 基礎樣式 |
| [`vite.config.ts`](vite.config.ts) | Vite 建置設定、`base: '/MeetingSummary/'` 與 `vite-plugin-pwa` Workbox 設定 |
| [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) | GitHub Pages CI/CD 自動驗證、注入 Agnes Secrets 與部署流程 |
| [`ROADMAP.md`](ROADMAP.md) | 四階段修復與升級計畫及逐項驗收標準（AC） |
| [`DEV_LOG.md`](DEV_LOG.md) | 歷次變更之 PDCA / RCA / CAPA 完整工程紀錄 |

---

## 5. 提交與推送前必跑檢核 (Pre-push Verification Checklist)

每次修改完畢並準備 `git commit` / `git push` 前，請依序執行並確認全數綠燈：

```bash
# 1. 驗證 Agnes 守門規則（不可失敗）
npm run validate

# 2. 執行 ESLint 靜態檢查（零錯誤、零警告）
npm run lint

# 3. 執行 TypeScript 嚴格編譯與 Vite + PWA 正式建置
npm run build
```
