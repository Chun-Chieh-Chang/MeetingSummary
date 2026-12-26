# 🗺️ MeetingSummary Pro — 專案修復與升級路線圖 (Project Roadmap)

> **建立日期**：2026-12-26  
> **目標**：系統性解決錄音與逐字稿轉換卡點、強化執行期韌性，並推進「真實音訊直傳大模型（Native Audio Multimodal）」無縫整合。  
> **治理原則**：遵循 MECE 分類與可量化之 **驗收標準（Acceptance Criteria, AC）**，每項任務須通過全自動編譯與實機行為驗證後方可結案。

---

## 📊 里程碑總覽 (Milestone Overview)

```mermaid
flowchart LR
  P1["Phase 1 (P0)<br/>錄音與 STT 狀態機修復"] --> P2["Phase 2 (P1)<br/>執行期韌性與防休眠"]
  P2 --> P3["Phase 3 (P1/P2)<br/>音訊直傳 Gemini 無縫整合"]
  P3 --> P4["Phase 4 (P2)<br/>Markdown 渲染、列印與 PWA 優化"]
```

| 階段 | 優先級 | 核心目標 | 關鍵交付成果 |
| :--- | :---: | :--- | :--- |
| **Phase 1** | **P0（最高）** | 消除錄音漏字、假錄音死迴圈與流程卡點 | 停止時保留未結算語句、致命錯誤斷路器、「新會議」流程、計時器閉包修正、Android 防疊字 |
| **Phase 2** | **P1（高）** | 防止長時間會議中斷、白屏崩潰與資料遺失 | `localStorage` 容錯與配額保護、Screen Wake Lock 防休眠、API 逾時與取消機制 |
| **Phase 3** | **P1 / P2** | 實現錄音與大模型原生多模態無縫整合 | `MediaRecorder` 真實錄音＋音訊備份、錄音檔上傳、Gemini `inline_data` / Files API 音訊直傳與聲紋語者分離 |
| **Phase 4** | **P2（中）** | 提升報告閱讀列印品質與基礎設施健康度 | 安全 Markdown 表格渲染、PDF 單欄列印優化、多語系智慧標點、PWA Precache 去重與金鑰治理 |

---

## 🔴 Phase 1：核心錄音與逐字稿狀態機修復 (P0 — Critical STT & State Machine)

### R1.1 停止錄音時完整結算並保留最後語句（Flush Interim Transcript on Stop）
- **問題背景**：`SpeechRecognition.stop()` 為非同步操作，目前 [`stopRecording`](src/App.tsx) 在呼叫 `stop()` 後立即同步讀取 `liveTranscriptRef.current`，導致尚未結算（`isFinal === false`，顯示於 `[...]` 中）的最後一段話直接遺失；若使用者連續說話未停頓即按停止，甚至會被誤判為空字串並清空畫面。此外未清除 `onresult` 可能在分析期間延遲覆寫狀態。
- **修復方案**：
  1. 新增 `interimTranscriptRef` 即時追蹤未結算語音片段。
  2. `stopRecording` 加入 `isStopping` 過渡鎖定狀態，等待 `onend`（含安全 fallback timeout，例如 800ms）讓瀏覽器完成最後一次 `isFinal` 結算。
  3. 若 `onend` 或逾時後仍有殘留的 `interimTranscriptRef.current`，自動將其併入最終逐字稿，並在結束後完整解除 `onresult` / `onerror` / `onend` 綁定。
- **驗收標準 (Acceptance Criteria)**：
  - [x] **AC-1.1.1**：連續說話不作停頓（畫面上僅有 `[暫時辨識文字]`）並立即點擊 `⏹ Stop & Analyze`，文字**不會消失**也不會跳出「未偵測到任何語音內容」，且能完整送交 AI 分析。
  - [x] **AC-1.1.2**：已講完兩句話、正在講第三句時點擊停止，最終逐字稿與送入 AI Prompt 的內容均完整包含第三句。
  - [x] **AC-1.1.3**：停止錄音進入 `Analyzing...` 後，不會再有任何延遲的 `onresult` 事件改動 `liveTranscript`，快速連點按鈕亦不會重複觸發錄音或分析。

---

### R1.2 麥克風權限與硬體致命錯誤斷路器（Fatal STT Error Circuit Breaker）
- **問題背景**：`recognition.start()` 在權限被拒（`not-allowed`）、無麥克風或被佔用（`audio-capture`）、服務禁用（`service-not-allowed`）時不會同步拋錯；目前 [`recognition.onerror`](src/App.tsx) 僅彈窗卻未終止錄音狀態與計時器，導致 `onend` 檢查 `isRecordingRef.current === true` 後進入無限重啟死迴圈，畫面持續假計時。
- **修復方案**：
  1. 區分可忽略／可重試錯誤（如 `no-speech`）與致命錯誤（`not-allowed`、`service-not-allowed`、`audio-capture`、`language-not-supported`）及網路錯誤（`network` 限制重試次數與退避延遲）。
  2. 發生致命錯誤時，立即呼叫內部清理函式：將 `isRecordingRef.current` 與 `isRecording` 設為 `false`、清除所有 `setInterval` 計時器、解除 `recognitionRef` 事件並顯示對應排障指引（區分權限被拒 vs 找不到麥克風硬體 vs 網路連線失敗）。
  3. 新增元件卸載（`useEffect` unmount）清理機制，確保釋放麥克風與計時器。
- **驗收標準 (Acceptance Criteria)**：
  - [x] **AC-1.2.1**：在瀏覽器封鎖麥克風權限下點擊 `▶ Start Meeting`，系統彈出權限指引、按鈕立即恢復為未錄音狀態、計時器維持 `0:00` 不跳動，且 Console 無重複 `recognition.start()` 迴圈錯誤。
  - [x] **AC-1.2.2**：無實體麥克風或麥克風遭其他程式獨佔（`audio-capture`）時，立即中止錄音狀態並提示檢查音訊輸入裝置。
  - [x] **AC-1.2.3**：錄音中途拔除麥克風或關閉網路，系統能安全停止計時並**完整保留已辨識出的逐字稿**，不丟失既有文字。

---

### R1.3 會議生命週期與「開始新會議」流程解鎖（Session Lifecycle & New Meeting Flow）
- **問題背景**：完成一次分析後 `hasStoppedOnce` 永久為 `true`，主按鈕鎖死在 `🎙️ Continue Recording`，缺乏「開始新會議」入口（除非重整頁面或按 `Reset` 刪除所有歷史與 API Key）；且繼續錄音時 `setDuration(0)` 會將先前累計時長歸零，載入歷史紀錄後按錄音也會誤串接舊紀錄。
- **修復方案**：
  1. 在錄音控制區或逐字稿面板提供明確的 **「➕ 新會議 (New Meeting)」** 按鈕（保留 API Key、模型設定與歷史紀錄，僅清空當前逐字稿、摘要、計時器並重置 `hasStoppedOnce = false`）。
  2. 點擊 `🎙️ Continue Recording` 時，保留並**累加**既有 `duration`（不再歸零），且新舊段落之間自動加入換行或分段標記。
  3. 從 `History` 載入歷史紀錄時標記為檢視狀態（或明確提供「以此紀錄繼續錄音」vs「開始新會議」），避免誤覆寫或誤串接。
- **驗收標準 (Acceptance Criteria)**：
  - [x] **AC-1.3.1**：完成第一場會議摘要後，點擊「新會議」即可清空當前畫面並回到 `▶ Start Meeting` 初始狀態，且 `History` 紀錄與 Google AI Studio API Key 均完好保留。
  - [x] **AC-1.3.2**：第一段錄音 `1:20` 停止後，點擊 `🎙️ Continue Recording` 再錄 `0:40`，計時器從 `1:20` 繼續累計至 `2:00`，儲存至歷史紀錄的總時長為 `2:00`。
  - [x] **AC-1.3.3**：在 `History` 點開舊會議檢視後，使用者能清楚開始新會議，不會在無預警下將新語音混入舊會議逐字稿。

---

### R1.4 分段計時器閉包重構與倒數顯示修正（Segment Timer & Stale Closure Fix）
- **問題背景**：
  1. `setSegmentTimer((prev) => ...)` 內部直接執行 `stopRecording()` 與 `setModalMessage()` 副作用，違反 React 純函式規則（在 `<React.StrictMode>` 下會重複執行）。
  2. `setInterval` 捕獲開始錄音當下的過期閉包，導致 4 分鐘自動停止存入歷史紀錄的 `duration` 變成舊值 `0:00`。
  3. `3:01`～`3:59` 期間 `Math.floor((240 - segmentTimer) / 60)` 計算結果為 `0`，連續 59 秒顯示 `⚠️ 剩餘 0 分鐘`。
  4. 4 分鐘自動停止時直接觸發 `analyzeTranscript()` 強制消耗 API 額度，與彈窗文字「請點擊繼續錄音或 Stop & Analyze」矛盾。
- **修復方案**：
  1. 以 `durationRef` 同步最新累計秒數，並將分段上限檢查移至獨立 `useEffect`（依賴 `segmentTimer` 與 `isRecording`），徹底消除 state updater 副作用與過期閉包。
  2. 分段達 4 分鐘上限時改為 **「自動暫停錄音（Pause Segment）」**（保留逐字稿與累計時長，不自動呼叫 AI API），讓使用者自主選擇點擊「🎙️ 繼續錄音」或「✨ 立即分析摘要」。
  3. 剩餘時間小於 60 秒時改以秒數精確顯示（例如 `⚠️ 本段剩餘 45 秒`）。
- **驗收標準 (Acceptance Criteria)**：
  - [x] **AC-1.4.1**：在 `<React.StrictMode>` 下連續錄音達分段警示時間（3:00 起），倒數文字精確顯示剩餘秒數（如 `剩餘 59 秒`...`剩餘 1 秒`），不再出現 `剩餘 0 分鐘`。
  - [x] **AC-1.4.2**：連續錄音達 4:00 自動分段暫停時，不會未經同意自動發送 AI API 請求；使用者可立即點擊「繼續錄音」無縫接續下一段，或點擊「分析摘要」送出，且歷史紀錄儲存的總時長與實際錄音秒數完全一致。

---

### R1.5 Android 行動端防疊字與自動重啟緩衝（Mobile STT Deduplication & Restart Buffer）
- **問題背景**：Android Chrome 的 `webkitSpeechRecognition` 在 `continuous = true` 模式下常回傳累積式 `SpeechRecognitionResult` 導致逐字稿重複疊字；桌面版 Chrome 約每 60 秒靜音／連線重置觸發 `onend` 自動重啟時，未結算的 `interimTranscript` 會遺失，且 `finalTranscript` 區域變數需跨重啟安全銜接。
- **修復方案**：
  1. 以 `committedTranscriptRef` 統一管理跨重啟已確認文本；當 `onend` 觸發自動重啟前，若 `interimTranscriptRef.current` 有未結算內容，先安全刷入 `committedTranscriptRef`。
  2. 針對行動端瀏覽器（Android Chrome）實作單輪重啟模式（`continuous = false` 搭配 `onend` 無縫自動續接）或前後綴重疊比對去重演算法，消除累積式重複字串。
- **驗收標準 (Acceptance Criteria)**：
  - [x] **AC-1.5.1**：在 Android Chrome 實機（或模擬累積式 `SpeechRecognitionResult` 事件測試）連續講話 3 句以上，逐字稿不會出現 `你好。你好今天。你好今天開會。` 的重複疊字現象。
  - [x] **AC-1.5.2**：桌面版 Chrome 錄音期間觸發 `onend` 自動重啟時，先前已辨識的段落與重啟瞬間未結算的語句均完整保留，不被覆蓋或清空。

---

## 🟠 Phase 2：執行期韌性、防休眠與資料安全 (P1 — Runtime Resilience & Data Safety)

### R2.1 `localStorage` 容錯解析與配額保護（Storage Fault Tolerance & Quota Guard）
- **問題背景**：初始化 `history` 時直接執行 `JSON.parse(saved)` 無例外保護，資料損毀將導致整頁白屏；`saveToHistory` 與 AI 分析放在同一個 `try/catch` 內，當瀏覽器 `localStorage` 達 5MB 上限拋出 `QuotaExceededError`（或無痕模式禁用 Storage）時，會跳入 `catch` 將剛成功生成的 AI 摘要覆蓋為 `## ❌ 分析失敗`。
- **修復方案**：
  1. 封裝安全的 `safeReadStorage` / `safeWriteStorage` 工具函式，對損毀 JSON 自動降級回傳預設值。
  2. 將 `saveToHistory` 獨立於 AI API 的 `try/catch` 之外；若寫入 `localStorage` 發生 `QuotaExceededError`，保留畫面上的 AI 摘要成果與記憶體內狀態，並透過非破壞性提示建議使用者匯出 Markdown 或清理舊歷史紀錄。
- **驗收標準 (Acceptance Criteria)**：
  - [x] **AC-2.1.1**：手動在 DevTools 將 `localStorage.setItem('meeting_history_v2', '{corrupted_json')` 後重新整理頁面，應用程式正常載入不白屏，並安全重置為空歷史陣列。
  - [x] **AC-2.1.2**：模擬 `localStorage.setItem` 拋出 `QuotaExceededError` 時執行 AI 分析，AI 摘要報告依然完整顯示於畫面且可正常下載 `.md` / 列印 PDF，絕不會被錯誤訊息覆蓋，同時顯示儲存空間已滿提示。

---

### R2.2 錄音期間螢幕防休眠（Screen Wake Lock API Integration）
- **問題背景**：會議中手機或筆電靜置於桌面時，系統自動鎖定螢幕會導致瀏覽器立即強制切斷麥克風與 `SpeechRecognition`。
- **修復方案**：
  1. 錄音開始時自動呼叫 `navigator.wakeLock?.request('screen')` 取得螢幕常亮鎖定，並於停止錄音或元件卸載時呼叫 `release()`。
  2. 監聽 `document.visibilitychange`：若錄音中頁面從背景切回前景且 Wake Lock 已失效，自動重新申請鎖定（不支援 Wake Lock API 的瀏覽器則優雅降級不報錯）。
- **驗收標準 (Acceptance Criteria)**：
  - [x] **AC-2.2.1**：在支援 Wake Lock API 的 Chrome / Edge（桌面與 Android）開始錄音時，成功取得 `WakeLockSentinel`，錄音超過系統預設休眠時間螢幕仍保持常亮不中斷收音。
  - [x] **AC-2.2.2**：停止錄音後立即釋放 `WakeLockSentinel`，不影響使用者正常裝置省電休眠；在不支援該 API 的瀏覽器上無任何執行期錯誤。

---

### R2.3 AI 摘要請求逾時保護與手動取消機制（API Timeout & Cancelable Requests）
- **問題背景**：[`callAgnesChat`](src/App.tsx) 與 [`callGeminiGenerateContent`](src/services/geminiApi.ts) 均未傳入 `AbortSignal` 或設定逾時；行動網路不穩時畫面將永久卡死於 `⏳ Analyzing...`。此外長會議摘要若觸發 `finish_reason === 'length'` 或 `MAX_TOKENS` 截斷時無任何提示。
- **修復方案**：
  1. 為兩大供應商 API 呼叫統一支援 `AbortController`（預設 90 秒逾時自動中止，並區分「連線逾時」與「使用者手動取消」）。
  2. 在 `isProcessing` 期間提供 **「⏹ 取消分析」** 按鈕，點擊後立即中止請求並恢復可操作狀態，且完整保留原始逐字稿供重試或切換模型。
  3. 檢查 API 回傳之 `finishReason`（`MAX_TOKENS` / `length`），若輸出達上限遭截斷，於狀態列附加提醒。
- **驗收標準 (Acceptance Criteria)**：
  - [x] **AC-2.3.1**：AI 分析進行中點擊「取消分析」，請求立即中止（Network 面板顯示 canceled），按鈕與選單在 100ms 內恢復可點擊狀態，且逐字稿毫髮無傷。
  - [x] **AC-2.3.2**：模擬 API 超過 90 秒未回應時，系統自動中斷並顯示清晰的逾時重試提示，不會永久卡死。

---

## 🚀 Phase 3：錄音與大模型原生多模態無縫整合 (P1/P2 — Native Audio Direct-to-LLM)

### R3.1 `MediaRecorder` 真實音訊錄製與本地防呆備份（Raw Audio Capture & Local Backup）
- **問題背景**：目前僅使用 `Web Speech API` 轉純文字，無真實音訊留存，不僅受限於瀏覽器 STT 辨識率，一旦網路或 API 失敗也無原始錄音檔可救回。
- **修復方案**：
  1. 當選擇 **Google AI Studio (Gemini)** 時，支援切換／啟用 **「🎙️ 原生音訊直傳模式（Native Audio）」**：透過 `MediaRecorder`（自動偵測瀏覽器支援之最佳 MIME type，如 `audio/webm;codecs=opus` 或 `audio/mp4`）錄製真實會議音訊，取消 4 分鐘強制中斷限制（可同時並行啟用輕量本地即時字幕供畫面預覽，但不以本地 STT 作為唯一依據）。
  2. 錄音結束後於記憶體保留音訊 `Blob`，提供 **「💾 下載原始錄音檔」** 按鈕；即使 API Key 額度不足或網路斷線，使用者也能先下載音訊檔確保會議紀錄零遺失。
  3. 當選擇 **Agnes AI** 時，維持既有 `Web Speech API` 純文字模式（因 Agnes `/v1/chat/completions` 不支援音訊輸入）。
- **驗收標準 (Acceptance Criteria)**：
  - [x] **AC-3.1.1**：在 Google AI Studio 模式下可連續錄音超過 10 分鐘不中斷，停止後可於介面直接播放預覽或下載原始音訊檔（`.webm` / `.m4a`）。
  - [x] **AC-3.1.2**：即使在 AI 分析失敗（如無網路或配額不足）的情況下，剛錄完的原始音訊檔依然留在畫面上可供下載或切換模型後重試分析。

---

### R3.2 音訊直傳 Gemini 大模型與錄音檔上傳（Gemini Multimodal & Files API Integration）
- **問題背景**：大模型目前只收到純文字，無法聽聲辨人（真實語者分離）或校正專有名詞，亦不支援上傳外部錄音檔。
- **修復方案**：
  1. 支援直接拖曳或選擇本地音訊檔（`.mp3`、`.m4a`、`.wav`、`.webm`、`.ogg`、`.aac`）送交 Gemini 分析。
  2. **雙軌直傳策略**：
     - 音訊大小 **≤ 15 MB**：轉為 Base64 透過 `inline_data` 直接呼叫 `:generateContent` 單次請求完成「精準逐字稿 ＋ 真實聲紋語者分離 ＋ 結構化會議報告」。
     - 音訊大小 **> 15 MB（長會議錄音）**：自動透過 Google AI Studio **Files API**（`POST https://generativelanguage.googleapis.com/upload/v1beta/files` Resumable Upload）上傳音訊並顯示上傳進度百分比，待檔案狀態 `ACTIVE` 後以 `file_data` 餵給所選最新 Gemini 模型分析，分析完成後自動呼叫 `DELETE` 清理雲端暫存音訊以保障隱私。
- **驗收標準 (Acceptance Criteria)**：
  - [x] **AC-3.2.1**：錄製一段雙人對話音訊（或上傳 `.mp3` / `.m4a` 測試檔）送交 Gemini 模型，模型直接依據音訊產出角色標註逐字稿與 5 大結構化會議摘要，無需依賴 `Web Speech API`。
  - [x] **AC-3.2.2**：上傳超過 15 MB 的長音訊檔時，自動切換 Files API 並顯示上傳進度，分析完成（或失敗）後自動刪除雲端暫存檔案。

---

## 🎨 Phase 4：報告渲染、多語系標點與基礎設施優化 (P2 — Rendering, UX & Infrastructure)

### R4.1 安全 Markdown HTML 渲染與 PDF 列印排版優化（Markdown Rendering & Print Layout）
- **問題背景**：[`App.css`](src/App.css) 雖已定義 `.markdown table`、`th`、`td`、`h1~h3` 樣式，但 [`App.tsx`](src/App.tsx) 直接將 `{analysisResult}` 當純文字輸出，導致「決策紀錄與待辦事項」表格顯示為原始 `| :--- |` 符號；且列印 PDF 時未隱藏分頁按鈕與操作列，桌面版雙欄並排導致 A4 版面過窄。
- **修復方案**：
  1. 整合輕量且開啟 HTML Sanitization（防範 Prompt Injection XSS）的 Markdown 渲染器（支援 GFM 表格、標題、粗體、清單、程式碼區塊），同時保留「複製原始 Markdown」與「下載 `.md`」功能。
  2. 優化 `@media print`：隱藏 `.view-toggle`、`.export-actions`、`.toast-notification`；當已有 AI 分析報告時，列印預設以全寬單欄完整輸出格式化後的會議摘要報告（無內部卷軸截斷、表格跨頁不斷行破版）。
- **驗收標準 (Acceptance Criteria)**：
  - [x] **AC-4.1.1**：AI 回傳的 Markdown 報告在畫面上正確渲染為階層標題、清單與帶邊框的 HTML 表格；若回傳內容夾帶 `<script>` 或 `onerror=` 等惡意標籤，均被安全轉義不執行。
  - [x] **AC-4.1.2**：點擊 `🖨️ PDF` 預覽列印時，無側邊欄、無頂部分頁按鈕與匯出按鈕，報告以單欄全寬完整展開且無文字被卷軸裁切。

---

### R4.2 多語系智慧標點銜接（Locale-Aware Punctuation）
- **問題背景**：目前 `onresult` 固定寫死 `segment + '。'`，選擇英文（`en-US`）時會產生 `Hello everyone。Next topic。`，且若瀏覽器已附帶標點會產生 `。。`。
- **修復方案**：
  1. 依據 `speechLang` 動態選擇句尾分隔：中文／日文（`zh-*`, `ja-*`）在句尾無標點時補 `。`；英文（`en-*`）在句尾無標點時補 `. `（含半形空白）。
  2. 若辨識片段末尾已含標點符號（`。！？!?.,;；`），不再重複附加標點。
- **驗收標準 (Acceptance Criteria)**：
  - [x] **AC-4.2.1**：切換語系為 `🇺🇸 English (US)` 錄音時，句與句之間以 `. ` 自然分隔，不再出現中文全形句號 `。`。
  - [x] **AC-4.2.2**：中／日／英任一語系辨識結果已自帶句尾標點時，不會出現 `。。` 或 `..` 重複標點。

---

### R4.3 PWA Workbox 預快取去重與部署安全治理（PWA Precache & CI Governance）
- **問題背景**：[`vite.config.ts`](vite.config.ts) 中 `workbox.globPatterns` 已涵蓋 `svg`，`includeAssets` 又重複指定 `favicon.svg` 與 `icons.svg`，導致 `dist/sw.js` 出現重複 precache 項目；此外 GitHub Actions 目前出現 Node 20 棄用提示，且公開前端內建 `VITE_AGNES_API_KEY` 需明確記錄金鑰限額治理規範。
- **修復方案**：
  1. 清理 [`vite.config.ts`](vite.config.ts) 重複的 `includeAssets` 設定，確保 `dist/sw.js` 預快取清單無重複 URL，並確認 Google AI Studio API 網域（`generativelanguage.googleapis.com`）永遠直連不走 Service Worker 快取。
  2. 更新 `.github/workflows/deploy.yml` Node 版本至 `22` / `24` 相容設定以消除 CI 警告，並於文件註明前端內建 API Key 的網域白名單（HTTP Referrer 限制）與每日配額控管建議。
- **驗收標準 (Acceptance Criteria)**：
  - [x] **AC-4.3.1**：執行 `npm run build` 後檢查 `dist/sw.js`，`precacheAndRoute` 清單中每個靜態資源 URL 均唯一不重複。
  - [x] **AC-4.3.2**：GitHub Actions 部署流程綠燈通過且無 Node 版本過時失敗風險。

---

## ✅ 全域發布驗收門檻 (Global Definition of Done)

任何 Roadmap 階段合併至 `main` 分支前，**必須全數通過以下檢核**：

1. **自動化靜態與建置檢查零錯誤**：
   - `npm run validate` 通過（確保既有 Agnes 相容性不受破壞）。
   - `npm run lint` 通過（零 ESLint Error 與 Warning）。
   - `npm run build`（`tsc -b && vite build`）通過（零 TypeScript 型別錯誤、PWA Service Worker 正常產出）。
2. **雙供應商回歸測試**：
   - **Agnes AI 模式**：內建 Key 狀態顯示、即時 STT 錄音、停止分析、歷史儲存皆正常。
   - **Google AI Studio 模式**：API Key 本機儲存、`/v1beta/models` 動態模型同步、模型切換、重新分析與摘要產出皆正常。
3. **跨裝置 RWD 與無障礙檢核**：
   - 桌面版（`≥ 1280px`）與行動版（`375px` 寬度）雙欄／單欄切換無破版、無橫向溢出卷軸，所有互動按鈕於 `isProcessing` / `isStopping` 狀態具備明確防連點保護。
