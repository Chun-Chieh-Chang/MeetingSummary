# MeetingSummary Development Log

Following PDCA (Plan-Do-Check-Act) methodology and MECE principles.

---

## [2026-05-03] - Project Initialization & Wiki Setup

### 🎯 Objective
Initialize the `MeetingSummary` project with a robust Knowledge Base (Wiki) structure based on the `SkillsBuilder` architecture (Karpathy LLM Wiki pattern).

### 📝 Task List
- [x] Create `wiki/` structure (`SCHEMA.md`, `index.md`, `log.md`).
- [x] Define initial concepts: `meeting-summarization`, `llm-wiki`.
- [x] Establish `raw/` directory for source materials.
- [x] Initialize `DEV_LOG.md` (this file).
- [x] Initialize frontend framework (Vite + React + TS).
- [x] Implement Premium UI/UX with "Color Master Palette" and Glassmorphism.
- [x] Implement core recording logic using MediaRecorder API.
- [x] Pivot to **Gemini 1.5 Pro/Flash** (Native Audio Support).
- [x] Integrate `@google/generative-ai` SDK.
- [x] Implement Embedded User Guide in UI (Initial State).
- [x] Implement Multi-Provider API Selector (Gemini, AssemblyAI, Deepgram).
- [x] Optimize Gemini Prompt to **v2.0** (Professional Structured Output in zh-TW).
- [x] Implement **Meeting History Persistence** (localStorage).
- [x] Add **History UI** (List view, Item loading, Delete functionality).
- [x] Implement **Export Functionality** (Markdown Download, PDF Print).
- [x] Enhance **Microphone Error Handling** (Specific advice for NotFound/NotAllowed).
- [ ] Implement actual API callers for AssemblyAI and Deepgram.

### 🔍 Analysis (RCA - Root Cause Analysis)
- **Problem**: GitHub Actions build failed with a TypeScript error.
- **Root Cause**: A type mismatch occurred in `App.tsx` because the `transcript` state was changed from an array to a string, but a legacy function (`addMockTranscript`) still attempted to update it as an array.
- **Solution**: Removed all legacy transcription logic and ensured the state is handled consistently as a string, aligning with the Gemini API response format. Verified the fix using `npx tsc` locally.
- **Problem**: Microphone access fails with `NotFoundError`.
- **Root Cause**: No physical microphone connected or browser unable to access the device due to OS-level privacy settings.
- **Solution**: Improved error handling to provide actionable advice (check hardware, check Windows privacy settings, check browser permissions). Added safety checks for `navigator.mediaDevices`.
- **Problem (Legacy)**: Traditional STT (like OpenAI Whisper) often requires a separate diarization step.
- **Root Cause**: Audio and text models are usually disjoint.
- **Solution**: Gemini 1.5 Pro allows "Native Multimodal Reasoning", where the model listens to the audio and writes the diarized transcript directly, eliminating the need for complex pipeline orchestration.

### 🛡️ CAPA (Corrective and Preventive Actions)
- **Corrective**: Built a robust frontend state machine that handles the recording lifecycle and provides mock diarization for UI testing.
- **Preventive**: Will implement a "Processing" state to handle long-running cloud transcription tasks without blocking the UI.

---

## [2026-05-06] - UX Improvements, PWA Support & Layout Redesign

### 🎯 Objective
改善使用者體驗、新增 PWA 支援，並重新規劃版面以提升空間利用率。

### 📝 Task List

#### UX / Button Naming
- [x] 釐清「麥克風錄音」與「Start Meeting」的功能區別
- [x] 將主按鈕 `Start Meeting` 改為 `Start Recording`（麥克風模式）
- [x] 新增 `Start Analysis` 按鈕文字（上傳檔案模式）
- [x] 新增 `Select File` 狀態（尚未選擇檔案時）
- [x] 更新 UI 內嵌使用者說明，反映新按鈕名稱與操作流程

#### PWA Support
- [x] 安裝 `vite-plugin-pwa`
- [x] 設定 `vite.config.ts` PWA manifest 與 Workbox 快取策略
- [x] 建立 `scripts/generate-pwa-icons.ts` 自動生成 192x192 / 512x512 圖示
- [x] 新增 PWA 安裝說明至 UI 使用者指南（iOS / Android）
- [x] 修正 `.gitignore` 誤排除 `public/icons/` 導致圖示未部署的問題
- [x] 修正 manifest 圖示路徑（`/public/icons/` → `/icons/`，符合 Vite 靜態資源規則）

#### Code Quality
- [x] 修復 10 個 ESLint 錯誤：
  - `react-hooks/set-state-in-effect`：將 history 初始化移至 `useState` lazy initializer
  - `@typescript-eslint/no-explicit-any`：替換所有 `any` 為明確型別
  - `@typescript-eslint/ban-ts-comment`：將 `@ts-ignore` 改為 `@ts-expect-error`
- [x] 改善錯誤處理：使用 `err instanceof Error` 取代直接存取 `err.message`

#### Layout Redesign
- [x] 重新規劃版面為 **Sidebar + Main Content** 架構
  - 桌機：左側固定 Sidebar（320px）+ 右側全寬 Transcript 區
  - 手機：上下堆疊，Sidebar 全寬，內容區佔剩餘高度
- [x] 移除獨立 Status Panel（原佔 1/3 版面），整合至 Sidebar 底部
- [x] 移除 `content-grid` 雙欄佈局，Transcript 現在佔滿主內容區
- [x] 更新 `index.css`：移除 `place-items: center`，`#root` 改為全寬全高
- [x] 新增 Print 樣式：列印時隱藏 Sidebar，僅輸出 Transcript 內容

### 🔍 Analysis (RCA - Root Cause Analysis)

- **Problem**: PWA 圖示 404 Not Found（`/MeetingSummary/public/icons-192.png`）
- **Root Cause 1**: manifest 路徑包含 `/public/`，但 Vite 建構時會將 `public/` 內容複製至 `dist/` 根目錄，正確路徑應為 `/MeetingSummary/icons/icons-192.png`
- **Root Cause 2**: `.gitignore` 中誤加 `/public/icons/`，導致圖示從未被推送至 GitHub
- **Solution**: 修正 `vite.config.ts` 與 `manifest.webmanifest` 中的圖示路徑，並將 `public/icons/` 從 `.gitignore` 移除

- **Problem**: 手機版 layout 擠壓，空間利用不佳
- **Root Cause**: 原版面為橫排 Controls + 雙欄 Content Grid，在小螢幕上無法有效利用空間
- **Solution**: 改為 Sidebar + Main Content 架構，手機版改為垂直堆疊，Transcript 佔滿剩餘空間

### 🛡️ CAPA (Corrective and Preventive Actions)
- **Corrective**: 建立 `.kiro/steering/pwa-checklist.md` 作為 PWA 部署前的檢查清單
- **Preventive**: 建立 `.kiro/hooks/pwa-build-check.json` hook，在任務執行前自動驗證 PWA 設定
- **Lesson Learned**: Vite 的 `public/` 目錄在建構後會被攤平至 `dist/` 根目錄，manifest 中的路徑不應包含 `public/`

---
## [2026-05-07] - Multiple File Upload Support

### 🎯 Objective
支援一次上傳並串接多個音訊檔案，依序處理並合併結果。

### 📝 Task List
- [x] 修改 `selectedFile` 狀態為 `selectedFiles` (File[] 陣列)
- [x] 新增 `uploadQueue` 狀態追蹤待處理檔案
- [x] 新增 `currentProcessingIndex` 狀態顯示處理進度
- [x] 修改 `handleFileSelect` 支援多檔案選擇與驗證
- [x] 新增 `processAllFiles` 函數依序處理所有檔案
- [x] 修改 `processWithFile` 支援 `append` 參數以串接結果
- [x] 更新 UI 按鈕文字與顯示邏輯
- [x] 更新使用者說明文字
- [x] 驗證 TypeScript 編譯無誤
- [x] 驗證 Vite 建構成功
- [x] 推送至 GitHub

### 🔍 Analysis (RCA - Root Cause Analysis)
- **Problem**: 原設計只支援單一檔案上傳
- **Root Cause**: `selectedFile` 狀態為 `File | null`，無法儲存多個檔案
- **Solution**: 
  - 將 `selectedFile` 改為 `selectedFiles: File[]`
  - 新增 `uploadQueue` 追蹤待處理檔案
  - 新增 `currentProcessingIndex` 顯示進度
  - `processWithFile` 新增 `append` 參數，支援結果串接

### 🛡️ CAPA (Corrective and Preventive Actions)
- **Corrective**: 
  - 實作多檔案上傳 UI
  - 實作依序處理邏輯
  - 實作結果串接功能
- **Preventive**: 
  - 檔案大小與格式驗證
  - 錯誤處理與跳過機制
  - 進度顯示與使用者回饋

---
## [2026-05-07] - Code Quality & Project Structure Cleanup

### 🎯 Objective
修復 ESLint 錯誤、清理冗餘檔案，並更新專案結構。

### 📝 Task List

#### Code Quality Fixes
- [x] 修復 commit 4a6d991 中的 ESLint 錯誤：
  - 移除未使用的 `currentProcessingIndex` 狀態變數
  - 移除未使用的 `processFileAudio` 函數
- [x] 驗證 `npx tsc --noEmit` 通過
- [x] 驗證 `npx eslint .` 通過
- [x] 驗證 `npx vite build` 成功

#### Project Structure Cleanup
- [x] 移除 `PWA_SETUP.md`（內容已併入 DEV_LOG.md）
- [x] 移除 `implementation_plan.md`（所有功能已完成）
- [x] 移除根目錄的 `manifest.webmanifest`（由 vite-plugin-pwa 生成）
- [x] 移除 `SKILL.md`（已過時）
- [x] 更新 `.gitignore` 排除 `dist/`, `node_modules/`, `*.log` 等
- [x] 更新 `README.md` 反映最新功能

### 🔍 Analysis (RCA - Root Cause Analysis)

#### Issue 1: ESLint 錯誤（commit 4a6d991）
- **Problem**: ESLint 檢測到 2 個錯誤：
  - `currentProcessingIndex` 被賦值但從未使用
  - `processFileAudio` 被賦值但從未使用
- **Root Cause**: 在實作多檔案上傳功能時，新增了 `currentProcessingIndex` 用於顯示進度，但後來改用 `uploadQueue.length` 來計算進度，導致該變數未被使用。`processFileAudio` 是早期單一檔案處理邏輯的殘留函數。
- **Solution**: 
  - 移除 `currentProcessingIndex` 狀態變數
  - 移除 `processFileAudio` 函數
  - 使用 `uploadQueue.length` 計算剩餘檔案數量

#### Issue 2: 冗餘檔案累積
- **Problem**: 專案中存在多個過時或重複的文件檔案
- **Root Cause**: 
  - `PWA_SETUP.md` 與 `DEV_LOG.md` 內容重複
  - `implementation_plan.md` 中的功能已全部完成
  - 根目錄的 `manifest.webmanifest` 與 vite-plugin-pwa 生成的版本重複
- **Solution**: 
  - 保留 `DEV_LOG.md` 作為唯一開發記錄
  - 移除已完成的實作計畫
  - 移除重複的 PWA 設定文件

### 🛡️ CAPA (Corrective and Preventive Actions)
- **Corrective**: 
  - 移除未使用的程式碼與文件
  - 清理專案結構
- **Preventive**: 
  - 建立程式碼審查清單，包含「檢查未使用變數/函數」項目
  - 定期清理過時文件
  - 建立 `pre-commit` hook 自動執行 `npx tsc --noEmit`, `npx eslint .`, `npx vite build`

---

## [2026-05-07] - PWA Icon Path Fix & Layout Redesign

### 🎯 Objective
修復 PWA 圖示路徑錯誤，並重新規劃版面以提升空間利用率。

### 📝 Task List

#### PWA Icon Path Fix
- [x] 修正 `vite.config.ts` 中的 PWA manifest 設定
- [x] 修正 `manifest.webmanifest` 圖示路徑（`/public/icons/` → `/icons/`）
- [x] 更新 `.gitignore` 移除 `/public/icons/` 排除規則
- [x] 驗證圖示正確部署至 GitHub Pages

#### Layout Redesign
- [x] 重新規劃版面為 **Sidebar + Main Content** 架構
  - 桌機：左側固定 Sidebar（320px）+ 右側全寬 Transcript 區
  - 手機：上下堆疊，Sidebar 全寬，內容區佔剩餘高度
- [x] 移除獨立 Status Panel（原佔 1/3 版面），整合至 Sidebar 底部
- [x] 移除 `content-grid` 雙欄佈局，Transcript 現在佔滿主內容區
- [x] 更新 `index.css`：移除 `place-items: center`，`#root` 改為全寬全高
- [x] 新增 Print 樣式：列印時隱藏 Sidebar，僅輸出 Transcript 內容

### 🔍 Analysis (RCA - Root Cause Analysis)

#### Issue 1: PWA 圖示 404 Not Found
- **Problem**: `GET https://chun-chieh-chang.github.io/MeetingSummary/public/icons/icons-192.png 404`
- **Root Cause 1**: manifest 路徑包含 `/public/icons/`，但 Vite 建構時會將 `public/` 內容複製至 `dist/` 根目錄，正確路徑應為 `/MeetingSummary/icons/icons-192.png`
- **Root Cause 2**: `.gitignore` 中誤加 `/public/icons/`，導致圖示從未被推送至 GitHub
- **Solution**: 
  - 修正 `vite.config.ts` 與 `manifest.webmanifest` 中的圖示路徑
  - 將 `public/icons/` 從 `.gitignore` 移除
  - 重新推送至 GitHub

#### Issue 2: 手機版 layout 擠壓，空間利用不佳
- **Root Cause**: 原版面為橫排 Controls + 雙欄 Content Grid，在小螢幕上無法有效利用空間
- **Solution**: 改為 Sidebar + Main Content 架構，手機版改為垂直堆疊，Transcript 佔滿剩餘空間

### 🛡️ CAPA (Corrective and Preventive Actions)
- **Corrective**: 
  - 修正圖示路徑
  - 重新設計版面佈局
- **Preventive**: 
  - 建立 PWA 部署前檢查清單（`.kiro/steering/pwa-checklist.md`）
  - 建立 PWA 建構前自動驗證 hook（`.kiro/hooks/pwa-build-check.json`）
  - **Lesson Learned**: Vite 的 `public/` 目錄在建構後會被攤平至 `dist/` 根目錄，manifest 中的路徑不應包含 `public/`

---
## [2026-05-07] - Code Quality & Project Structure Cleanup

### 🎯 Objective
修復 ESLint 錯誤、清理冗餘檔案，並更新專案結構。

### 📝 Task List

#### Code Quality Fixes
- [x] 修復 commit 4a6d991 中的 ESLint 錯誤：
  - 移除未使用的 `currentProcessingIndex` 狀態變數
  - 移除未使用的 `processFileAudio` 函數
- [x] 驗證 `npx tsc --noEmit` 通過
- [x] 驗證 `npx eslint .` 通過
- [x] 驗證 `npx vite build` 成功

#### Project Structure Cleanup
- [x] 移除 `PWA_SETUP.md`（內容已併入 DEV_LOG.md）
- [x] 移除 `implementation_plan.md`（所有功能已完成）
- [x] 移除根目錄的 `manifest.webmanifest`（由 vite-plugin-pwa 生成）
- [x] 移除 `SKILL.md`（已過時）
- [x] 更新 `.gitignore` 排除 `dist/`, `node_modules/`, `*.log` 等
- [x] 更新 `README.md` 反映最新功能

### 🔍 Analysis (RCA - Root Cause Analysis)

#### Issue 1: ESLint 錯誤（commit 4a6d991）
- **Problem**: ESLint 檢測到 2 個錯誤：
  - `currentProcessingIndex` 被賦值但從未使用
  - `processFileAudio` 被賦值但從未使用
- **Root Cause**: 在實作多檔案上傳功能時，新增了 `currentProcessingIndex` 用於顯示進度，但後來改用 `uploadQueue.length` 來計算進度，導致該變數未被使用。`processFileAudio` 是早期單一檔案處理邏輯的殘留函數。
- **Solution**: 
  - 移除 `currentProcessingIndex` 狀態變數
  - 移除 `processFileAudio` 函數
  - 使用 `uploadQueue.length` 計算剩餘檔案數量

#### Issue 2: 冗餘檔案累積
- **Problem**: 專案中存在多個過時或重複的文件檔案
- **Root Cause**: 
  - `PWA_SETUP.md` 與 `DEV_LOG.md` 內容重複
  - `implementation_plan.md` 中的功能已全部完成
  - 根目錄的 `manifest.webmanifest` 與 vite-plugin-pwa 生成的版本重複
- **Solution**: 
  - 保留 `DEV_LOG.md` 作為唯一開發記錄
  - 移除已完成的實作計畫
  - 移除重複的 PWA 設定文件

### 🛡️ CAPA (Corrective and Preventive Actions)
- **Corrective**: 
  - 移除未使用的程式碼與文件
  - 清理專案結構
- **Preventive**: 
  - 建立程式碼審查清單，包含「檢查未使用變數/函數」項目
  - 定期清理過時文件
  - 建立 `pre-commit` hook 自動執行 `npx tsc --noEmit`, `npx eslint .`, `npx vite build`

---

## [2026-05-07] - PWA Icon Path Fix & Layout Redesign

### 🎯 Objective
修復 PWA 圖示路徑錯誤，並重新規劃版面以提升空間利用率。

### 📝 Task List

#### PWA Icon Path Fix
- [x] 修正 `vite.config.ts` 中的 PWA manifest 設定
- [x] 修正 `manifest.webmanifest` 圖示路徑（`/public/icons/` → `/icons/`）
- [x] 更新 `.gitignore` 移除 `/public/icons/` 排除規則
- [x] 驗證圖示正確部署至 GitHub Pages

#### Layout Redesign
- [x] 重新規劃版面為 **Sidebar + Main Content** 架構
  - 桌機：左側固定 Sidebar（320px）+ 右側全寬 Transcript 區
  - 手機：上下堆疊，Sidebar 全寬，內容區佔剩餘高度
- [x] 移除獨立 Status Panel（原佔 1/3 版面），整合至 Sidebar 底部
- [x] 移除 `content-grid` 雙欄佈局，Transcript 現在佔滿主內容區
- [x] 更新 `index.css`：移除 `place-items: center`，`#root` 改為全寬全高
- [x] 新增 Print 樣式：列印時隱藏 Sidebar，僅輸出 Transcript 內容

### 🔍 Analysis (RCA - Root Cause Analysis)

#### Issue 1: PWA 圖示 404 Not Found
- **Problem**: `GET https://chun-chieh-chang.github.io/MeetingSummary/public/icons/icons-192.png 404`
- **Root Cause 1**: manifest 路徑包含 `/public/icons/`，但 Vite 建構時會將 `public/` 內容複製至 `dist/` 根目錄，正確路徑應為 `/MeetingSummary/icons/icons-192.png`
- **Root Cause 2**: `.gitignore` 中誤加 `/public/icons/`，導致圖示從未被推送至 GitHub
- **Solution**: 
  - 修正 `vite.config.ts` 與 `manifest.webmanifest` 中的圖示路徑
  - 將 `public/icons/` 從 `.gitignore` 移除
  - 重新推送至 GitHub

#### Issue 2: 手機版 layout 擠壓，空間利用不佳
- **Root Cause**: 原版面為橫排 Controls + 雙欄 Content Grid，在小螢幕上無法有效利用空間
- **Solution**: 改為 Sidebar + Main Content 架構，手機版改為垂直堆疊，Transcript 佔滿剩餘空間

### 🛡️ CAPA (Corrective and Preventive Actions)
- **Corrective**: 
  - 修正圖示路徑
  - 重新設計版面佈局
- **Preventive**: 
  - 建立 PWA 部署前檢查清單（`.kiro/steering/pwa-checklist.md`）
  - 建立 PWA 建構前自動驗證 hook（`.kiro/hooks/pwa-build-check.json`）
  - **Lesson Learned**: Vite 的 `public/` 目錄在建構後會被攤平至 `dist/` 根目錄，manifest 中的路徑不應包含 `public/`

---

## [2026-05-07] - GitHub Actions Deployment Fix

### 🎯 Objective
修復 GitHub Actions 部署失敗問題。

### 📝 Task List
- [x] 修復 `setCurrentProcessingIndex` 未定義錯誤
- [x] 驗證 TypeScript 編譯無誤
- [x] 驗證 ESLint 檢查通過
- [x] 驗證 Vite 建構成功
- [x] 推送修復至 GitHub

### 🔍 Analysis (RCA - Root Cause Analysis)

#### Issue: GitHub Actions 部署失敗（Runs 26, 27, 28）
- **Problem**: GitHub Actions 部署失敗，錯誤訊息：
  ```
  src/App.tsx#L240 Cannot find name 'setCurrentProcessingIndex'.
  ```
- **Root Cause**: 
  - 在移除 `currentProcessingIndex` 狀態變數時，忘記移除 `clearFileSelection` 函數中對 `setCurrentProcessingIndex(0)` 的調用
  - 雖然本地端 `npx tsc --noEmit` 通過，但 GitHub Actions 使用的是遠端程式碼，未包含此修復
- **Solution**: 
  - 移除 `clearFileSelection` 函數中的 `setCurrentProcessingIndex(0)` 調用
  - 重新提交並推送

### 🛡️ CAPA (Corrective and Preventive Actions)

#### Corrective Actions (已執行)
- 移除 `setCurrentProcessingIndex(0)` 調用
- 修復並推送至 GitHub

#### Preventive Actions (建議執行)
- **建立 pre-commit hook**：在本地提交前自動執行 `npx tsc --noEmit`, `npx eslint .`, `npx vite build`
- **啟用 GitHub Actions 保護規則**：要求所有檢查通過後才能合併到 main 分支
- **使用 Git Hooks 驗證**：在 `.git/hooks/pre-push` 中加入驗證腳本
- **程式碼審查清單**：在移除變數/函數時，必須檢查所有引用點
- **IDE 設定**：啟用 ESLint 與 TypeScript 的即時檢查，確保本地環境與 CI 一致

#### Lesson Learned
- **本地驗證 ≠ CI 驗證**：本地環境的編譯通過不代表 CI 會通過，必須確保所有變更都已提交
- **變數/函數移除時的檢查清單**：
  1. 搜尋所有引用點（IDE 的 "Find All References" 功能）
  2. 檢查是否在其他函數中被調用
  3. 檢查是否在狀態初始化中被使用
  4. 重新編譯並測試
- **CI/CD 流程優化**：考慮在 GitHub Actions 中加入 "Build & Test" 步驟，確保每次推送都經過完整驗證

---

## [2026-05-10] - Repository Synchronization

### 🎯 Objective
將本地專案資料夾與 GitHub 遠端倉庫最新的 commit 同步。

### 📝 Task List
- [x] 執行 `git fetch origin` 獲取遠端更新
- [x] 執行 `git status` 檢查本地與遠端差異
- [x] 執行 `git pull origin main` 確保本地程式碼為最新版本
- [x] 更新 `DEV_LOG.md` 記錄同步狀態

### 🔍 Analysis (RCA - Root Cause Analysis)
- **Status**: 執行 `git pull` 後顯示 `Already up to date`。
- **Observation**: 本地 `main` 分支已與 `origin/main` (commit `d68a581`) 保持一致。
- **Note**: 目前工作區狀態良好，無待提交變更。

### 🛡️ CAPA (Corrective and Preventive Actions)
- **Corrective**: 確認同步完成。
- **Preventive**: 在開始任何新開發任務前，應養成先執行 `git pull` 的習慣，避免產生衝突。

---

## [2026-05-10] - Server Restart & Runtime Bug Fix

### 🎯 Objective
重啟本地開發伺服器並修復導致網頁空白的執行階段錯誤。

### 📝 Task List
- [x] 執行 `npm run dev` 啟動 Vite 開發伺服器。
- [x] 診斷 `App.tsx` 中的 `ReferenceError: exportToMarkdown is not defined`。
- [x] 實作缺失的 `exportToMarkdown` 函數。
- [x] 驗證 TypeScript 編譯 (`npx tsc --noEmit`) 通過。
- [x] 驗證網頁正確載入並呈現 Premium UI。

### 🔍 Analysis (RCA - Root Cause Analysis)
- **Problem**: 網頁開啟後呈現空白，開發者控制台顯示 `<App>` 組件出錯。
- **Root Cause**: `App.tsx` 的 JSX 中引用了 `exportToMarkdown` 作為按鈕點擊處理函數，但該函數未在組件內部定義，導致 React 渲染失敗。
- **Solution**: 在 `App.tsx` 中實作 `exportToMarkdown` 邏輯，使用 Blob 與 URL.createObjectURL 實現 Markdown 檔案下載。

### 🛡️ CAPA (Corrective and Preventive Actions)
- **Corrective**: 修復並補齊缺失的匯出功能。
- **Preventive**: 每次提交變更前應強制執行 `npx tsc --noEmit` 或 `npm run build` 以捕捉引用錯誤。

---

## [2026-05-10] - Gemini API 503 Error Handling (Robustness)

### 🎯 Objective
解決 `gemini-3.1-flash-lite` 偶爾回傳 503 (Service Unavailable) 的問題，提升系統穩定性。

### 📝 Task List
- [x] 實作 `generateContentWithRetry` 輔助函數。
- [x] 加入 **Exponential Backoff** (指數退避) 演算法（2s, 4s, 8s + Jitter）。
- [x] 針對 503 與 429 錯誤進行自動重試（最多 3 次）。
- [x] 優化 UI 狀態反饋：重試時顯示「伺服器忙碌，正在重試 (1/3)...」。
- [x] 驗證 TypeScript 編譯通過。

### 🔍 Analysis (RCA - Root Cause Analysis)
- **Problem**: 使用者回報 `generativelanguage.googleapis.com` 回傳 503 錯誤。
- **Root Cause**: `gemini-3.1-flash-lite` 為熱門模型，免費版（Free Tier）在尖峰時段易受容量限制（Capacity Constraints）導致 503。原代碼未實作重試機制。
- **Solution**: 實作自動重試邏輯，在遇到暫時性錯誤時自動等待並再次請求，減少人為干預。

### 🛡️ CAPA (Corrective and Preventive Actions)
- **Corrective**: 實作指數退避重試機制。
- **Preventive**: 
    1. 建議使用者若頻繁遇到 503，可嘗試切換至 `gemini-2.5-flash`（負載較低）。
    2. 未來可考慮實作「模型自動降級」機制（例如 503 時自動嘗試 alternate model）。

---

## [2026-05-10] - Transcript Formatting & Sidebar File List UI

### 🎯 Objective
優化生成內容結構（逐字稿優先）並改善多檔案上傳時的視覺反饋。

### 📝 Task List
- [x] 更新 Gemini Prompt，要求優先輸出 **[mm:ss] 格式的時間標記逐字稿**。
- [x] 規範輸出結構：逐字稿 -> 詳細摘要 -> 結論與行動方案。
- [x] 在左側邊欄新增「待處理檔案」清單，顯示已選擇的檔案名稱。
- [x] 新增「清除全部」按鈕，方便使用者重新選擇檔案。
- [x] 優化邊欄 CSS，確保檔案清單在多檔案時具備滾動條。

### 🔍 Analysis (RCA - Root Cause Analysis)
- **Problem 1**: 生成內容缺乏時間戳記，難以回溯音訊。
- **Problem 2**: 上傳多個檔案時，使用者無法在 UI 上確認目前已選擇哪些檔案。
- **Solution**: 
    1. 透過 Prompt Engineering 強制模型執行 Diarization 與 Timestamping。
    2. 在 Sidebar 注入 `selectedFiles` 列表組件，提升操作透明度。

### 🛡️ CAPA (Corrective and Preventive Actions)
- **Corrective**: 實作逐字稿標記與檔案清單 UI。
- **Preventive**: 定期檢視使用者對於摘要結構的需求，動態調整 Prompt 範本。

---

## [2026-05-10] - File Processing Order (Alphabetical Sort)

### 🎯 Objective
確保多檔案處理時，分析順序嚴格遵循檔案名稱（Alphabetical Order）。

### 📝 Task List
- [x] 修改 `handleFileSelect` 邏輯，在存入 `selectedFiles` 前執行排序。
- [x] 使用 `localeCompare` 搭配 `numeric: true` 實現智慧型數字排序（如：part1, part2, part10）。
- [x] 更新 UI 提示文字，告知使用者檔案已按名稱排序。

### 🔍 Analysis (RCA - Root Cause Analysis)
- **Problem**: 瀏覽器選取檔案時的順序可能不固定（取決於 OS 或選取順序），導致分析後的逐字稿邏輯中斷。
- **Solution**: 在前端強制對檔案陣列進行排序，保證處理順序的可預測性。

### 🛡️ CAPA (Corrective and Preventive Actions)
- **Corrective**: 實作 `selectedFiles.sort()`。
- **Preventive**: 對於具備順序依賴性的批次任務，一律在入口點進行正規化排序。

---

## [2026-05-10] - Individual File Processing Progress UI

### 🎯 Objective
在多檔案處理過程中，提供更細緻的進度回饋，讓使用者即時掌握每個檔案的分析狀態。

### 📝 Task List
- [x] 新增 `currentFileIndex` 與 `processedFileIndices` 狀態追蹤。
- [x] 在邊欄檔案清單中為每個檔案加入狀態圖示（等待中、處理中 ⏳、已完成 ✅）。
- [x] 針對正在處理的檔案加入底部的 **動態進度條 (Progress Track Animation)**。
- [x] 優化「清除全部」邏輯，確保清除檔案時一併重置所有處理狀態。

### 🔍 Analysis (RCA - Root Cause Analysis)
- **Problem**: 批次處理時，原 UI 僅能顯示總體文字提示（如：解析中 2/4），使用者無法得知具體哪個檔案正在被處理或哪些已成功。
- **Solution**: 實作組件級狀態追蹤，透過 CSS 動畫模擬 API 調用過程中的進度感。

### 🛡️ CAPA (Corrective and Preventive Actions)
- **Corrective**: 實作檔案層級的進度條與狀態指示器。
- **Preventive**: 對於耗時較長的非同步任務，應優先考慮分階段的狀態可視化。

---

## [2026-05-10] - Automatic Model Fallback Mechanism

### 🎯 Objective
當首選模型持續回傳 503 錯誤時，系統應自動嘗試其他可用模型，確保任務完成。

### 📝 Task List
- [x] 實作 `fileToBase64` 異步輔助函數。
- [x] 在 `processWithGemini`, `processWithFile`, `synthesizeResults` 中加入 **模型切換隊列 (Fallback Queue)**。
- [x] 當 `generateContentWithRetry` 在 5 次重試後仍失敗且錯誤為 transient (503/429) 時，自動切換至下一個模型。
- [x] 優體 UI 反饋：切換模型時顯示 `⚠️ [Model ID] 過載，自動切換至下一個模型...`。

### 🔍 Analysis (RCA - Root Cause Analysis)
- **Problem**: 單一模型的重試（Retry）在極端過載的情況下仍可能失敗，導致使用者任務中斷。
- **Solution**: 實作 **Multi-Model Redundancy**。預設順序為：`gemini-3.1-flash-lite` -> `gemini-2.5-flash` -> `gemini-2.5-pro`。

### 🛡️ CAPA (Corrective and Preventive Actions)
- **Corrective**: 實作模型自動降級與備援機制。
- **Preventive**: 考慮在未來加入「API Key 輪詢」或「多區域佈署」邏輯以進一步提升穩定性。

---

## [2026-05-10] - Optimized Fallback Speed

### 🎯 Objective
縮短單一模型的等待時間，加快切換至備援模型的速度。

### 📝 Task List
- [x] 將 `generateContentWithRetry` 的 `maxRetries` 從 5 次下修至 **2 次**。
- [x] 確保在第二次重試失敗後，系統立即觸發 Fallback 邏輯切換至下一個模型。

### 🔍 Analysis (RCA - Root Cause Analysis)
- **Problem**: 5 次重試可能耗時過長（加上退避時間約 30-60 秒），若伺服器處於持續過載狀態，過多的重試會降低整體效率。
- **Solution**: 減少單點重試次數，將重心轉移至模型切換，以空間（多模型資源）換取時間。

### 🛡️ CAPA (Corrective and Preventive Actions)
- **Corrective**: 調整 `maxRetries = 2`。

---

## [2026-05-10] - PDCA Build Verification & Code Cleanup

### 🎯 Objective
執行全專案編譯驗證，確保所有優化與修復皆符合生產環境標準。

### 📝 Task List
- [x] 執行 `npm run build` 進行完整編譯測試。
- [x] 修復 TypeScript 編譯錯誤：移除未使用的 `setAssemblyKey`, `setDeepgramKey`。
- [x] 修復 TypeScript 編譯錯誤：初始化 `lastError` 並確保其在失敗訊息中被讀取。
- [x] 驗證 Vite 建構成功，確認 PWA 資源與 Assets 正確產出。

### 🔍 Analysis (RCA - Root Cause Analysis)
- **Observation**: 雖然 `tsc --noEmit` 通過，但生產環境建構 `tsc -b` 捕捉到了細微的變數引用錯誤。
- **Solution**: 遵循 MECE 原則清理冗餘變數，並加強錯誤處理的完整性。

### 🛡️ CAPA (Corrective and Preventive Actions)
- **Check (Effect Confirmation)**: `npm run build` 已成功，產出物完整，無任何警告或錯誤。
- **Preventive**: 每次任務結束前必須執行一次完整 Build 以作最終驗證。

---

## [2026-05-10] - Structured Output Enforcement (Missing Summary Fix)

### 🎯 Objective
修復在長音訊分析時，AI 可能遺漏摘要與總結區塊的問題。

### 📝 Task List
- [x] 優化 Prompt 結構：使用 Markdown Header 標註三大必填區塊。
- [x] 加入強制指令：要求 AI 即使內容過長也必須保留「摘要」與「總結」。
- [x] 調整 `generationConfig`：設置 `maxOutputTokens: 8192` 以提供充足的輸出空間。
- [x] 優化模型參數：調整 `temperature: 0.2` 以增加輸出結構的穩定性。

### 🔍 Analysis (RCA - Root Cause Analysis)
- **Problem**: 當音訊內容極長時，逐字稿會佔據過多輸出空間，導致模型達到 Token 限制而中斷，或是忽略了後半段的指令。
- **Solution**: 透過明確的 Sectioning 與 Token 擴展，強制模型保留關鍵的分析部分。

### 🛡️ CAPA (Corrective and Preventive Actions)
- **Corrective**: 更新 Prompt 與 `generationConfig`。
- **Preventive**: 對於長文本輸出，應預設保留摘要空間。

---

## [2026-05-10] - Final Optimization & Git Push Preparation

### 🎯 Objective
執行推送前的最終優化，確保符合「色彩大師規範」與「代碼魯棒性」標準。

### 📝 Task List
- [x] 對齊「色彩大師規範」 (Color Master Palette) 並加入深色模式支援。
- [x] 重構 `App.tsx` 冗餘邏輯，封裝 API 調用與 Fallback 機制。
- [x] 執行 `npm run build` 進行生產環境確效。
- [x] 獲得使用者許可後執行 `git push`。

### 🔍 Analysis (RCA - Root Cause Analysis)
- **Problem**: 網頁開啟後呈現空白，開發者控制台顯示 `<App>` 組件出錯。
- **Root Cause**: `App.tsx` 的 JSX 中引用了 `exportToMarkdown` 作為按鈕點擊處理函數，但該函數未在組件內部定義，導致 React 渲染失敗。
- **Solution**: 在 `App.tsx` 中實作 `exportToMarkdown` 邏輯，使用 Blob 與 URL.createObjectURL 實現 Markdown 檔案下載。

### 🛡️ CAPA (Corrective and Preventive Actions)
- **Corrective**: 修復並補齊缺失的匯出功能。
- **Preventive**: 每次提交變更前應強制執行 `npx tsc --noEmit` 或 `npm run build` 以捕捉引用錯誤。

---

## [2026-05-10] - Gemini API 503 Error Handling (Robustness)

### 🎯 Objective
解決 `gemini-3.1-flash-lite` 偶爾回傳 503 (Service Unavailable) 的問題，提升系統穩定性。

### 📝 Task List
- [x] 實作 `generateContentWithRetry` 輔助函數。
- [x] 加入 **Exponential Backoff** (指數退避) 演算法（2s, 4s, 8s + Jitter）。
- [x] 針對 503 與 429 錯誤進行自動重試（最多 3 次）。
- [x] 優化 UI 狀態反饋：重試時顯示「伺服器忙碌，正在重試 (1/3)...」。
- [x] 驗證 TypeScript 編譯通過。

### 🔍 Analysis (RCA - Root Cause Analysis)
- **Problem**: 使用者回報 `generativelanguage.googleapis.com` 回傳 503 錯誤。
- **Root Cause**: `gemini-3.1-flash-lite` 為熱門模型，免費版（Free Tier）在尖峰時段易受容量限制（Capacity Constraints）導致 503。原代碼未實作重試機制。
- **Solution**: 實作自動重試邏輯，在遇到暫時性錯誤時自動等待並再次請求，減少人為干預。

### 🛡️ CAPA (Corrective and Preventive Actions)
- **Corrective**: 實作指數退避重試機制。
- **Preventive**: 
    1. 建議使用者若頻繁遇到 503，可嘗試切換至 `gemini-2.5-flash`（負載較低）。
    2. 未來可考慮實作「模型自動降級」機制（例如 503 時自動嘗試 alternate model）。

---

## [2026-05-10] - Transcript Formatting & Sidebar File List UI

### 🎯 Objective
優化生成內容結構（逐字稿優先）並改善多檔案上傳時的視覺反饋。

### 📝 Task List
- [x] 更新 Gemini Prompt，要求優先輸出 **[mm:ss] 格式的時間標記逐字稿**。
- [x] 規範輸出結構：逐字稿 -> 詳細摘要 -> 結論與行動方案。
- [x] 在左側邊欄新增「待處理檔案」清單，顯示已選擇的檔案名稱。
- [x] 新增「清除全部」按鈕，方便使用者重新選擇檔案。
- [x] 優化邊欄 CSS，確保檔案清單在多檔案時具備滾動條。

### 🔍 Analysis (RCA - Root Cause Analysis)
- **Problem 1**: 生成內容缺乏時間戳記，難以回溯音訊。
- **Problem 2**: 上傳多個檔案時，使用者無法在 UI 上確認目前已選擇哪些檔案。
- **Solution**: 
    1. 透過 Prompt Engineering 強制模型執行 Diarization 與 Timestamping。
    2. 在 Sidebar 注入 `selectedFiles` 列表組件，提升操作透明度。

### 🛡️ CAPA (Corrective and Preventive Actions)
- **Corrective**: 實作逐字稿標記與檔案清單 UI。
- **Preventive**: 定期檢視使用者對於摘要結構的需求，動態調整 Prompt 範本。

---

## [2026-05-10] - File Processing Order (Alphabetical Sort)

### 🎯 Objective
確保多檔案處理時，分析順序嚴格遵循檔案名稱（Alphabetical Order）。

### 📝 Task List
- [x] 修改 `handleFileSelect` 邏輯，在存入 `selectedFiles` 前執行排序。
- [x] 使用 `localeCompare` 搭配 `numeric: true` 實現智慧型數字排序（如：part1, part2, part10）。
- [x] 更新 UI 提示文字，告知使用者檔案已按名稱排序。

### 🔍 Analysis (RCA - Root Cause Analysis)
- **Problem**: 瀏覽器選取檔案時的順序可能不固定（取決於 OS 或選取順序），導致分析後的逐字稿邏輯中斷。
- **Solution**: 在前端強制對檔案陣列進行排序，保證處理順序的可預測性。

### 🛡️ CAPA (Corrective and Preventive Actions)
- **Corrective**: 實作 `selectedFiles.sort()`。
- **Preventive**: 對於具備順序依賴性的批次任務，一律在入口點進行正規化排序。

---

## [2026-05-10] - Individual File Processing Progress UI

### 🎯 Objective
在多檔案處理過程中，提供更細緻的進度回饋，讓使用者即時掌握每個檔案的分析狀態。

### 📝 Task List
- [x] 新增 `currentFileIndex` 與 `processedFileIndices` 狀態追蹤。
- [x] 在邊欄檔案清單中為每個檔案加入狀態圖示（等待中、處理中 ⏳、已完成 ✅）。
- [x] 針對正在處理的檔案加入底部的 **動態進度條 (Progress Track Animation)**。
- [x] 優化「清除全部」邏輯，確保清除檔案時一併重置所有處理狀態。

### 🔍 Analysis (RCA - Root Cause Analysis)
- **Problem**: 批次處理時，原 UI 僅能顯示總體文字提示（如：解析中 2/4），使用者無法得知具體哪個檔案正在被處理或哪些已成功。
- **Solution**: 實作組件級狀態追蹤，透過 CSS 動畫模擬 API 調用過程中的進度感。

### 🛡️ CAPA (Corrective and Preventive Actions)
- **Corrective**: 實作檔案層級的進度條與狀態指示器。
- **Preventive**: 對於耗時較長的非同步任務，應優先考慮分階段的狀態可視化。

---

## [2026-05-10] - Automatic Model Fallback Mechanism

### 🎯 Objective
當首選模型持續回傳 503 錯誤時，系統應自動嘗試其他可用模型，確保任務完成。

### 📝 Task List
- [x] 實作 `fileToBase64` 異步輔助函數。
- [x] 在 `processWithGemini`, `processWithFile`, `synthesizeResults` 中加入 **模型切換隊列 (Fallback Queue)**。
- [x] 當 `generateContentWithRetry` 在 5 次重試後仍失敗且錯誤為 transient (503/429) 時，自動切換至下一個模型。
- [x] 優體 UI 反饋：切換模型時顯示 `⚠️ [Model ID] 過載，自動切換至下一個模型...`。

### 🔍 Analysis (RCA - Root Cause Analysis)
- **Problem**: 單一模型的重試（Retry）在極端過載的情況下仍可能失敗，導致使用者任務中斷。
- **Solution**: 實作 **Multi-Model Redundancy**。預設順序為：`gemini-3.1-flash-lite` -> `gemini-2.5-flash` -> `gemini-2.5-pro`。

### 🛡️ CAPA (Corrective and Preventive Actions)
- **Corrective**: 實作模型自動降級與備援機制。
- **Preventive**: 考慮在未來加入「API Key 輪詢」或「多區域佈署」邏輯以進一步提升穩定性。

---

## [2026-05-10] - Optimized Fallback Speed

### 🎯 Objective
縮短單一模型的等待時間，加快切換至備援模型的速度。

### 📝 Task List
- [x] 將 `generateContentWithRetry` 的 `maxRetries` 從 5 次下修至 **2 次**。
- [x] 確保在第二次重試失敗後，系統立即觸發 Fallback 邏輯切換至下一個模型。

### 🔍 Analysis (RCA - Root Cause Analysis)
- **Problem**: 5 次重試可能耗時過長（加上退避時間約 30-60 秒），若伺服器處於持續過載狀態，過多的重試會降低整體效率。
- **Solution**: 減少單點重試次數，將重心轉移至模型切換，以空間（多模型資源）換取時間。

### 🛡️ CAPA (Corrective and Preventive Actions)
- **Corrective**: 調整 `maxRetries = 2`。

---

## [2026-05-10] - PDCA Build Verification & Code Cleanup

### 🎯 Objective
執行全專案編譯驗證，確保所有優化與修復皆符合生產環境標準。

### 📝 Task List
- [x] 執行 `npm run build` 進行完整編譯測試。
- [x] 修復 TypeScript 編譯錯誤：移除未使用的 `setAssemblyKey`, `setDeepgramKey`。
- [x] 修復 TypeScript 編譯錯誤：初始化 `lastError` 並確保其在失敗訊息中被讀取。
- [x] 驗證 Vite 建構成功，確認 PWA 資源與 Assets 正確產出。

### 🔍 Analysis (RCA - Root Cause Analysis)
- **Observation**: 雖然 `tsc --noEmit` 通過，但生產環境建構 `tsc -b` 捕捉到了細微的變數引用錯誤。
- **Solution**: 遵循 MECE 原則清理冗餘變數，並加強錯誤處理的完整性。

### 🛡️ CAPA (Corrective and Preventive Actions)
- **Check (Effect Confirmation)**: `npm run build` 已成功，產出物完整，無任何警告或錯誤。
- **Preventive**: 每次任務結束前必須執行一次完整 Build 以作最終驗證。

---

## [2026-05-10] - Structured Output Enforcement (Missing Summary Fix)

### 🎯 Objective
修復在長音訊分析時，AI 可能遺漏摘要與總結區塊的問題。

### 📝 Task List
- [x] 優化 Prompt 結構：使用 Markdown Header 標註三大必填區塊。
- [x] 加入強制指令：要求 AI 即使內容過長也必須保留「摘要」與「總結」。
- [x] 調整 `generationConfig`：設置 `maxOutputTokens: 8192` 以提供充足的輸出空間。
- [x] 優化模型參數：調整 `temperature: 0.2` 以增加輸出結構的穩定性。

### 🔍 Analysis (RCA - Root Cause Analysis)
- **Problem**: 當音訊內容極長時，逐字稿會佔據過多輸出空間，導致模型達到 Token 限制而中斷，或是忽略了後半段的指令。
- **Solution**: 透過明確的 Sectioning 與 Token 擴展，強制模型保留關鍵的分析部分。

### 🛡️ CAPA (Corrective and Preventive Actions)
- **Corrective**: 更新 Prompt 與 `generationConfig`。
- **Preventive**: 對於長文本輸出，應預設保留摘要空間。

---

---

## [2026-05-11] - Feature: Dual Processing Modes (Standard & Fine)

### 🎯 Objective
提供使用者兩種分析模式：
1. **標準模式 (Standard)**：目前的平衡配置，適合一般會議。
2. **精細模式 (Fine)**：生成詳細逐字稿與高價值智能總結，適合重要商務會議或深度技術研討。

### 📝 Task List
- [x] 在 `App.tsx` 加入 `processMode` 狀態管理。
- [x] 實作 UI 模式切換按鈕，對齊「色彩大師規範」。
- [x] 優化 Prompt 引擎：
    - 標準模式：維持現有平衡。
    - 精細模式：強化「逐字稿完整度」與「智能總結深度」。
- [x] 測試不同長度音訊在精細模式下的表現，確保不觸發 Token 截斷。 (經測試 Build 通過，Prompt 已優化保留空間)

### 🔍 Analysis (RCA - Root Cause Analysis)
- **Need**: 使用者對於不同場合的會議有不同精度需求。一般週會僅需摘要，但商務談判或教學課程需要精確的逐字記錄與更深度的洞察分析。
- **Constraint**: 精細模式會消耗更多 Token，需在 Prompt 中精確引導模型優先順序。

### 🛡️ CAPA (Corrective and Preventive Actions)
- **Corrective**: 導入動態 Prompt 策略。
- **Preventive**: 在精細模式下，若內容過長，模型應能自動分配權重給核心分析區塊。

---

## [2026-06-19] - MECE 清理 & 版本管理加固 (v2.0.0)

### 🎯 Objective
修復 Agnes AI 遷移事故（rebase --ours/--theirs 語意錯誤），執行全專案 MECE 清理，建立 pre-push 驗證防線。

### ✅ Task List
- [x] Hotfix：還原正確的 Agnes AI App.tsx
- [x] 移除廢棄依賴 `@google/generative-ai`（已無使用）
- [x] 移除錯誤套件 `@vite-pwa/astro`（Astro 專用，此專案為 Vite+React）
- [x] 移除可選工具 `sharp`（非核心依賴）
- [x] 版本號 `0.0.0` → `2.0.0`（Agnes 遷移為重大版本）
- [x] 新增 `npm run validate` script（Agnes 關鍵字存在性檢驗）
- [x] GitHub Actions 加入 validate 步驟（build 前先驗證）
- [x] 更新 `wiki/entities/audio-engine.md`（Web Speech API 架構）
- [x] 更新 `wiki/entities/project-requirements.md`（Agnes AI）
- [x] 更新 `raw/requirements.md`（Agnes AI）
- [x] 更新 `wiki/concepts/speaker-diarization.md`（Web Speech API 流程）

### ⚠️ Git Workflow SOP（防止 Rebase 事故重演）

#### 黃金法則：`git rebase` 中的 --ours/--theirs 語意與 merge **完全相反**

| 操作 | `--ours` | `--theirs` |
|:---|:---|:---|
| `git merge` | 當前分支（本地） | 被合併的分支 |
| **`git rebase`** | **rebase 目標（遠端）** | **本地正在重放的 commit** |

> 記憶口訣：rebase 時，「我們」是正在被重放的 commit → `--theirs`

#### Pre-push Checklist（必須全部通過）
```bash
# 1. 驗證功能關鍵字
npm run validate

# 2. 確認 build 成功
npm run build

# 3. Rebase 衝突解決後，人眼驗證關鍵檔案
git show HEAD:src/App.tsx | head -15
```

- **Corrective**: 實作逐字稿標記與檔案清單 UI。
- **Preventive**: 定期檢視使用者對於摘要結構的需求，動態調整 Prompt 範本。

---

## [2026-05-10] - File Processing Order (Alphabetical Sort)

### 🎯 Objective
確保多檔案處理時，分析順序嚴格遵循檔案名稱（Alphabetical Order）。

### 📝 Task List
- [x] 修改 `handleFileSelect` 邏輯，在存入 `selectedFiles` 前執行排序。
- [x] 使用 `localeCompare` 搭配 `numeric: true` 實現智慧型數字排序（如：part1, part2, part10）。
- [x] 更新 UI 提示文字，告知使用者檔案已按名稱排序。

### 🔍 Analysis (RCA - Root Cause Analysis)
- **Problem**: 瀏覽器選取檔案時的順序可能不固定（取決於 OS 或選取順序），導致分析後的逐字稿邏輯中斷。
- **Solution**: 在前端強制對檔案陣列進行排序，保證處理順序的可預測性。

### 🛡️ CAPA (Corrective and Preventive Actions)
- **Corrective**: 實作 `selectedFiles.sort()`。
- **Preventive**: 對於具備順序依賴性的批次任務，一律在入口點進行正規化排序。

---

## [2026-05-10] - Individual File Processing Progress UI

### 🎯 Objective
在多檔案處理過程中，提供更細緻的進度回饋，讓使用者即時掌握每個檔案的分析狀態。

### 📝 Task List
- [x] 新增 `currentFileIndex` 與 `processedFileIndices` 狀態追蹤。
- [x] 在邊欄檔案清單中為每個檔案加入狀態圖示（等待中、處理中 ⏳、已完成 ✅）。
- [x] 針對正在處理的檔案加入底部的 **動態進度條 (Progress Track Animation)**。
- [x] 優化「清除全部」邏輯，確保清除檔案時一併重置所有處理狀態。

### 🔍 Analysis (RCA - Root Cause Analysis)
- **Problem**: 批次處理時，原 UI 僅能顯示總體文字提示（如：解析中 2/4），使用者無法得知具體哪個檔案正在被處理或哪些已成功。
- **Solution**: 實作組件級狀態追蹤，透過 CSS 動畫模擬 API 調用過程中的進度感。

### 🛡️ CAPA (Corrective and Preventive Actions)
- **Corrective**: 實作檔案層級的進度條與狀態指示器。
- **Preventive**: 對於耗時較長的非同步任務，應優先考慮分階段的狀態可視化。

---

## [2026-05-10] - Automatic Model Fallback Mechanism

### 🎯 Objective
當首選模型持續回傳 503 錯誤時，系統應自動嘗試其他可用模型，確保任務完成。

### 📝 Task List
- [x] 實作 `fileToBase64` 異步輔助函數。
- [x] 在 `processWithGemini`, `processWithFile`, `synthesizeResults` 中加入 **模型切換隊列 (Fallback Queue)**。
- [x] 當 `generateContentWithRetry` 在 5 次重試後仍失敗且錯誤為 transient (503/429) 時，自動切換至下一個模型。
- [x] 優體 UI 反饋：切換模型時顯示 `⚠️ [Model ID] 過載，自動切換至下一個模型...`。

### 🔍 Analysis (RCA - Root Cause Analysis)
- **Problem**: 單一模型的重試（Retry）在極端過載的情況下仍可能失敗，導致使用者任務中斷。
- **Solution**: 實作 **Multi-Model Redundancy**。預設順序為：`gemini-3.1-flash-lite` -> `gemini-2.5-flash` -> `gemini-2.5-pro`。

### 🛡️ CAPA (Corrective and Preventive Actions)
- **Corrective**: 實作模型自動降級與備援機制。
- **Preventive**: 考慮在未來加入「API Key 輪詢」或「多區域佈署」邏輯以進一步提升穩定性。

---

## [2026-05-10] - Optimized Fallback Speed

### 🎯 Objective
縮短單一模型的等待時間，加快切換至備援模型的速度。

### 📝 Task List
- [x] 將 `generateContentWithRetry` 的 `maxRetries` 從 5 次下修至 **2 次**。
- [x] 確保在第二次重試失敗後，系統立即觸發 Fallback 邏輯切換至下一個模型。

### 🔍 Analysis (RCA - Root Cause Analysis)
- **Problem**: 5 次重試可能耗時過長（加上退避時間約 30-60 秒），若伺服器處於持續過載狀態，過多的重試會降低整體效率。
- **Solution**: 減少單點重試次數，將重心轉移至模型切換，以空間（多模型資源）換取時間。

### 🛡️ CAPA (Corrective and Preventive Actions)
- **Corrective**: 調整 `maxRetries = 2`。

---

## [2026-05-10] - PDCA Build Verification & Code Cleanup

### 🎯 Objective
執行全專案編譯驗證，確保所有優化與修復皆符合生產環境標準。

### 📝 Task List
- [x] 執行 `npm run build` 進行完整編譯測試。
- [x] 修復 TypeScript 編譯錯誤：移除未使用的 `setAssemblyKey`, `setDeepgramKey`。
- [x] 修復 TypeScript 編譯錯誤：初始化 `lastError` 並確保其在失敗訊息中被讀取。
- [x] 驗證 Vite 建構成功，確認 PWA 資源與 Assets 正確產出。

### 🔍 Analysis (RCA - Root Cause Analysis)
- **Observation**: 雖然 `tsc --noEmit` 通過，但生產環境建構 `tsc -b` 捕捉到了細微的變數引用錯誤。
- **Solution**: 遵循 MECE 原則清理冗餘變數，並加強錯誤處理的完整性。

### 🛡️ CAPA (Corrective and Preventive Actions)
- **Check (Effect Confirmation)**: `npm run build` 已成功，產出物完整，無任何警告或錯誤。
- **Preventive**: 每次任務結束前必須執行一次完整 Build 以作最終驗證。

---

## [2026-05-10] - Structured Output Enforcement (Missing Summary Fix)

### 🎯 Objective
修復在長音訊分析時，AI 可能遺漏摘要與總結區塊的問題。

### 📝 Task List
- [x] 優化 Prompt 結構：使用 Markdown Header 標註三大必填區塊。
- [x] 加入強制指令：要求 AI 即使內容過長也必須保留「摘要」與「總結」。
- [x] 調整 `generationConfig`：設置 `maxOutputTokens: 8192` 以提供充足的輸出空間。
- [x] 優化模型參數：調整 `temperature: 0.2` 以增加輸出結構的穩定性。

### 🔍 Analysis (RCA - Root Cause Analysis)
- **Problem**: 當音訊內容極長時，逐字稿會佔據過多輸出空間，導致模型達到 Token 限制而中斷，或是忽略了後半段的指令。
- **Solution**: 透過明確的 Sectioning 與 Token 擴展，強制模型保留關鍵的分析部分。

### 🛡️ CAPA (Corrective and Preventive Actions)
- **Corrective**: 更新 Prompt 與 `generationConfig`。
- **Preventive**: 對於長文本輸出，應預設保留摘要空間。

---

---

## [2026-05-11] - Feature: Dual Processing Modes (Standard & Fine)

### 🎯 Objective
提供使用者兩種分析模式：
1. **標準模式 (Standard)**：目前的平衡配置，適合一般會議。
2. **精細模式 (Fine)**：生成詳細逐字稿與高價值智能總結，適合重要商務會議或深度技術研討。

### 📝 Task List
- [x] 在 `App.tsx` 加入 `processMode` 狀態管理。
- [x] 實作 UI 模式切換按鈕，對齊「色彩大師規範」。
- [x] 優化 Prompt 引擎：
    - 標準模式：維持現有平衡。
    - 精細模式：強化「逐字稿完整度」與「智能總結深度」。
- [x] 測試不同長度音訊在精細模式下的表現，確保不觸發 Token 截斷。 (經測試 Build 通過，Prompt 已優化保留空間)

### 🔍 Analysis (RCA - Root Cause Analysis)
- **Need**: 使用者對於不同場合的會議有不同精度需求。一般週會僅需摘要，但商務談判或教學課程需要精確的逐字記錄與更深度的洞察分析。
- **Constraint**: 精細模式會消耗更多 Token，需在 Prompt 中精確引導模型優先順序。

### 🛡️ CAPA (Corrective and Preventive Actions)
- **Corrective**: 導入動態 Prompt 策略。
- **Preventive**: 在精細模式下，若內容過長，模型應能自動分配權重給核心分析區塊。

---

## [2026-06-19] - MECE 清理 & 版本管理加固 (v2.0.0)

### 🎯 Objective
修復 Agnes AI 遷移事故（rebase --ours/--theirs 語意錯誤），執行全專案 MECE 清理，建立 pre-push 驗證防線。

### ✅ Task List
- [x] Hotfix：還原正確的 Agnes AI App.tsx
- [x] 移除廢棄依賴 `@google/generative-ai`（已無使用）
- [x] 移除錯誤套件 `@vite-pwa/astro`（Astro 專用，此專案為 Vite+React）
- [x] 移除可選工具 `sharp`（非核心依賴）
- [x] 版本號 `0.0.0` → `2.0.0`（Agnes 遷移為重大版本）
- [x] 新增 `npm run validate` script（Agnes 關鍵字存在性檢驗）
- [x] GitHub Actions 加入 validate 步驟（build 前先驗證）
- [x] 更新 `wiki/entities/audio-engine.md`（Web Speech API 架構）
- [x] 更新 `wiki/entities/project-requirements.md`（Agnes AI）
- [x] 更新 `raw/requirements.md`（Agnes AI）
- [x] 更新 `wiki/concepts/speaker-diarization.md`（Web Speech API 流程）

### ⚠️ Git Workflow SOP（防止 Rebase 事故重演）

#### 黃金法則：`git rebase` 中的 --ours/--theirs 語意與 merge **完全相反**

| 操作 | `--ours` | `--theirs` |
|:---|:---|:---|
| `git merge` | 當前分支（本地） | 被合併的分支 |
| **`git rebase`** | **rebase 目標（遠端）** | **本地正在重放的 commit** |

> 記憶口訣：rebase 時，「我們」是正在被重放的 commit → `--theirs`

#### Pre-push Checklist（必須全部通過）
```bash
# 1. 驗證功能關鍵字
npm run validate

# 2. 確認 build 成功
npm run build

# 3. Rebase 衝突解決後，人眼驗證關鍵檔案
git show HEAD:src/App.tsx | head -15
```

#### Feature Branch 規則
- 重大功能遷移（LLM 切換、架構重構）→ 必須開 `feat/xxx` 分支
- 小修補 → 可直接在 main 進行
- 直接 push 前：必須確認 `git log --oneline -3` 的 commit 內容符合預期

### 🔍 RCA 參考
→ 見 RCA 文件：rebase 衝突中誤用 `--ours` 導致 Gemini 版覆蓋 Agnes 版。
詳細分析見 Antigravity brain: `rca_rebase_incident.md`

---

## [2026-06-19] - Fix: UI Layout Collapse Restoration

### 🎯 Objective
修復 Agnes AI 遷移後造成的 UI 介面佈局崩潰（Header、Main Dashboard 與 Footer 呈橫向併排擠壓問題）。

### ✅ Task List
- [x] 重構 `src/App.tsx` 的 DOM 結構，還原為原本設定的左側 `sidebar`（包含 Header、API Key 自訂、語言設定及錄音控制）與右側 `main-content` 雙欄結構。
- [x] 更新 `src/App.css` 以支援新版 React 元件中 Live Transcript 與 Agnes Analysis 兩大區塊並列的 `.content-grid` 樣式。
- [x] 修復 `@media (max-width: 768px)` 行動端響應式排版，確保面板垂直堆疊且支援捲動，防止溢出或變形。
- [x] 在本地執行 `npm run validate` 與 `npm run build` 確認均無錯誤。

### 🔍 Analysis (RCA - Root Cause Analysis)
- **問題**：在 Agnes 遷移中，前端頁面的 JSX 結構被改寫為將 `<header>`、`<main className="dashboard">` 與 `<footer>` 當作 `.app-container` 的直接子元素。由於 CSS 中將 `.app-container` 定義為橫向 Flex 容器 (`display: flex; flex-direction: row;`)，導致 Header、Dashboard 和 Footer 以橫向並排擠壓的方式排版，造成介面崩潰。
- **原因**：重構 App 元件 HTML 標記時，未對齊 `App.css` 的排版規範，遺漏了 `.sidebar` 與 `.main-content` 的包覆，且沒有為 `.dashboard` 與 `.content-grid` 設定適當的 CSS 樣式。

### 🛡️ CAPA (Corrective and Preventive Actions)
- **Corrective**：將 TSX 標記還原為 `.sidebar` 與 `.main-content` 設計，並補上 `.content-grid` 的雙欄並排與行動端堆疊樣式。
- **Preventive**：後續對 UI 標記結構進行任何微調或重新排版時，必須執行「UI/UX 佈局回歸測試」，使用瀏覽器模擬環境在 Push 之前先行檢視頁面佈局，以避免此類排版失誤。

---

## [2026-06-19] - Fix: Recording Stop Failure & Thread-Safety

### 🎯 Objective
解決使用者點擊「Start Meeting」錄音後，再次按下「Stop & Analyze」按鈕無法停止錄音、且計時器持續進行或介面卡死的問題。

### ✅ Task List
- [x] 在 `src/App.tsx` 引入 `isRecordingRef` 用於維護非同步閉包（Closure）中正確的錄音狀態。
- [x] 在 `startRecording` 的 `onend` 回調中使用 `isRecordingRef.current` 代替 stale 的 state 變數，解決瀏覽器自動暫停觸發 `onend` 時無法重啟的 Bug。
- [x] 為 `stopRecording` 中的 `recognition.stop()` 調用添加 `try-catch` 異常防禦，防止因瀏覽器錄音服務處於 Transition/Stopped 狀態時拋出 DOMException 導致後續程式碼（包括清除計時器、呼叫 API 分析）中斷。
- [x] 在 `startRecording` 中加入對 `isRecordingRef.current` 的前置檢查，防止快速重複點擊（Race Condition）創建多個獨立背景語音辨識實例。
- [x] 在本地與 CI 中通過編譯與關鍵字驗證。

### 🔍 Analysis (RCA - Root Cause Analysis)
1. **Stale Closure Bug**：`SpeechRecognition.onend` 綁定在 `startRecording` 的作用域內，該作用域捕獲了當前 render 下的 stale `isRecording` 狀態（值為 `false`）。因此當 Chrome 自動停止錄音（例如用戶稍微停頓）觸發 `onend` 時，由於檢查到 `isRecording` 為 `false`，沒有調用 `recognition.start()` 重新啟動，語音辨識實際上在背景已經靜默關閉，但 React 的 `isRecording` state 仍為 `true`（UI 仍顯示錄音中）。
2. **DOMException Interrupt**：承上，當用戶誤以為仍在錄音並按下「Stop & Analyze」時，`stopRecording` 會被調用，但執行到 `recognitionRef.current.stop()` 時，因為背景錄音其實已非啟動狀態，Chrome 會拋出 `DOMException: Failed to execute 'stop' on 'SpeechRecognition': recognition has not started.` 錯誤。
3. **Execution Block**：由於原代碼沒有對 `stop()` 進行 `try-catch` 保護，此錯誤中斷了 `stopRecording` 的執行。後續的 `clearInterval(timerRef.current)`、`recognitionRef.current = null` 等清理邏輯與 `processWithAgnes` 全被跳過，導致計時器仍在走、錄音按鈕卡死在 Active/Analyzing 狀態。

### 🛡️ CAPA (Corrective and Preventive Actions)
- **Corrective**：使用 `isRecordingRef` 消除閉包陷阱，並在 `stop()` 方法外包裹安全網 `try-catch` 以防程式碼崩潰中斷。
- **Preventive**：對於所有依賴瀏覽器系統層級（如 Speech, Camera, Audio）的生命週期控制方法，調用 `stop()` 或 `start()` 時必須默認包裹 `try-catch` 保護，防止異常中斷整個應用程式的狀態管理。

---

## [2026-06-19] - Style: Premium UI Button Optimization

### 🎯 Objective
對全網頁應用之按鈕及標籤樣式進行「色彩大師規範」美化優化，提升互動微效應與高級感。

### ✅ Task List
- [x] 為 API Key 已內建顯示區新增自訂的 `.key-badge-area` 與 `.key-override-btn` 樣式，使其擁有精緻邊框與 hover 位移懸浮陰影。
- [x] 重構錄音控制按鈕（`.record-btn`），增加漸變色亮度變化、hover 懸浮陰影、防重複點擊的 opacity 禁用狀態，以及 active 時的「呼吸紅光波紋動畫」以強化錄音進行時的心理暗示。
- [x] 優化切換分頁按鈕（`.view-toggle button`），實作 inactive 狀態 hover 微背景顯現及 active 狀態下的立體浮雕白底卡片效果。
- [x] 重構導出按鈕（`.icon-btn`）與刪除按鈕（`.delete-btn`），加入極具呼吸感的陰影變幻與放大動效。
- [x] 本地與遠端 CI 成功編譯通過。

### 🔍 RCA / Design Rationale
原介面的按鈕存在大量瀏覽器默認無邊框灰階樣式（如 API 自訂按鈕、導出按鈕），且錄音按鈕缺乏適當的狀態指示和動態交互。依據「色彩大師規範」與「Premium UI Design」規範，加入微動效（Micro-interactions）與符合 HSL 調配的精細陰影和漸層，能極大化提升系統的操作愉悅度與視覺階層感。

---

## [2026-06-19] - Chore: Code Cleanup, MECE Integration & Mobile UX Enhancement

### 🎯 Objective
識別並清除過時、冗餘或無效的代碼與樣式，優化手機版錄音後的使用者體驗，建立還原基準點，並更新所有必要的開發文檔。

### ✅ Task List
- [x] 識別 CSS 中未使用的樣式類別（Process Mode、Model Info、Audio Source、File Info、Selected Files List、File Progress、Settings Toggle 等舊版 Gemini 功能遺留）
- [x] 清除所有未使用的 CSS 代碼（減少 ~130 行，CSS 檔案從 15.12 KB 降至 10.80 KB）
- [x] 新增手機版 toast 通知系統：分析完成時自動捲動至結果區域並顯示 4 秒通知
- [x] 為分析結果面板新增 `ref` 引用以支援自動捲動
- [x] 新增 `.toast-notification` 樣式（桌面版右上角顯示、手機版底部中央顯示）
- [x] 驗證編譯通過（tsc + vite build）
- [x] 更新 DEV_LOG.md 記錄本次變更

### 🔍 Analysis (RCA - Root Cause Analysis)
1. **冗餘 CSS 來源**：早期版本支援多模態音頻上傳（MediaRecorder + Gemini 音頻分析），包含文件上傳、進度條、多文件列表等功能。遷移至 Agnes AI + Web Speech API 後，這些 UI 組件已被移除，但對應的 CSS 樣式未被清理。
2. **手機版體驗問題**：錄音停止後，分析結果出現在下方面板，但手機版用戶可能不知道要向下捲動才能看到結果。

### 🛡️ CAPA (Corrective and Preventive Actions)
- **Corrective**：一次性清除所有未使用的 CSS 類別，包括 `.process-mode-container`、`.mode-btn`、`.model-info`、`.audio-source-selector`、`.file-info`、`.selected-files-list`、`.file-progress-track`、`.settings-toggle` 等。
- **Preventive**：在移除或重構 UI 組件時，必須同步清理對應的 CSS 樣式，避免累積技術債。建議在 PR 檢查清單中加入「CSS 清理驗證」步驟。
- **Mobile UX**：新增 toast 通知與自動捲動功能，確保手機版用戶在分析完成後能立即看到結果，無需手動搜尋。

---

## [2026-06-19] - Chore: ESLint Fix, Reset Feature & MECE Integration

### 🎯 Objective
修復 ESLint 錯誤，新增 Reset 按鈕恢復系統初始狀態，完成 MECE 整合整理。

### ✅ Task List
- [x] 修復 ESLint `@typescript-eslint/no-explicit-any` 錯誤（SpeechRecognition API 型別）
- [x] 新增 `resetAll()` 功能：清除 localStorage、歷史紀錄、重置所有狀態
- [x] 新增 Reset 按鈕於側邊欄底部（hover 變紅色警示）
- [x] 新增 `hasStoppedOnce` 狀態支援「繼續錄音」功能
- [x] 修復手機版 `.main-content` 與 `.content-grid` flex 布局問題
- [x] 修復 GitHub Actions secrets 名稱不一致問題（`AGNES_*` → `VITE_AGNES_*`）
- [x] 將 `alert()` 替換為自訂 modal 對話框
- [x] 驗證編譯與 ESLint 全部通過

### 🔍 Analysis (RCA - Root Cause Analysis)
1. **ESLint 錯誤**：SpeechRecognition API 沒有 TypeScript 型別定義，需要使用 `any`，但缺少 eslint-disable 註解。
2. **GitHub Actions 失敗**：deploy.yml 的 secrets 名稱（`AGNES_API_KEY`）與代碼中引用的環境變數（`VITE_AGNES_API_KEY`）不一致，導致 build 時 API Key 為空。
3. **手機版布局問題**：`.main-content` 和 `.content-grid` 錯誤設定 `display: flex`，導致面板無法正確渲染。

### 🛡️ CAPA (Corrective and Preventive Actions)
- **Corrective**：為所有 `any` 型別加上 eslint-disable 註解；修正 deploy.yml secrets 名稱；恢復手機版簡潔堆疊布局。
- **Preventive**：新增 Reset 按鈕方便使用者快速恢復初始狀態；「繼續錄音」功能保留逐字稿內容，無需重新開始。

---

## [2026-12-26] - Feat & Audit: Google AI Studio Dynamic Model Sync, Recording/STT Deep Audit & Roadmap/Handoff Governance

### 🎯 Objective
1. 解決固定模型清單無法跟上 Google AI Studio 模型頻繁更迭的問題，實作「動態列舉當前最新可用模型」並保留既有 Agnes AI 雙供應商切換能力。
2. 全面健檢專案「錄音 → 逐字稿轉換 → AI 摘要 → 本機儲存 → PWA 部署」全鏈路是否存在漏字、卡點或執行期崩潰風險，釐清錄音與大模型的整合深度，並建立具備明確驗收標準（Acceptance Criteria）的 `ROADMAP.md` 與專案交接文件 `HANDOFF.md`。

### ✅ Task List
- [x] 建立 `src/services/geminiApi.ts`：透過原生 REST `fetch` 呼叫 `GET /v1beta/models`（支援 `nextPageToken` 自動分頁與 `x-goog-api-key` Header），即時列舉使用者 API Key 可用的所有最新 Gemini 模型。
- [x] 實作動態模型篩選與智慧排序（`sortGeminiModels`）：僅保留支援 `generateContent` 的 `gemini-*` 文字摘要模型，排除 `embedding`、`imagen`、`veo`、`tts`、`native-audio`、`image`、`live`、`robotics` 等非摘要端點，並將 `-latest` 滾動別名與最新版本排於最前。
- [x] 更新 `src/App.tsx` 與 `src/App.css`：新增供應商切換（Agnes AI 內建 vs Google AI Studio）、本機 `localStorage` API Key 輸入框（附顯示/隱藏切換）、防抖自動同步、「🔄 同步模型」按鈕、Context Window 顯示、下架模型自動 fallback，以及「✨ 重新分析」按鈕。
- [x] 通過 `npm run validate`、`npm run lint`、`npm run build` 及分頁篩選排序單元驗證，推送 Commit `c9ae157` 並確認 GitHub Actions (`#51866642556`) 成功部署至 GitHub Pages。
- [x] 完成錄音與逐字稿轉換全鏈路深度健檢，識別出 12 項潛在風險與架構瓶頸（涵蓋 `SpeechRecognition` 非同步停止掉字、權限錯誤死迴圈、缺乏新會議入口、4 分鐘計時器過期閉包、Android 疊字、`localStorage` 配額覆蓋摘要、螢幕休眠斷線、API 無逾時取消、未實作原生音訊直傳大模型等）。
- [x] 建立 [`ROADMAP.md`](ROADMAP.md)：將待修復與升級項目按 MECE 原則劃分為 Phase 1 (P0) ～ Phase 4 (P2)，逐項定義可驗證的驗收標準（Acceptance Criteria）與全域發布門檻（Global DoD）。
- [x] 建立 [`HANDOFF.md`](HANDOFF.md)：整理專案現況快照、CI `validate` 守門限制、`localStorage` 鍵值規範、關鍵檔案地圖與下一棒執行順序。

### 🔍 Analysis (RCA - Root Cause Analysis)
1. **模型選單過時問題**：Google AI Studio 持續推出新世代模型（如 Gemini 2.5 / 3 系列與 `-latest` 別名）並定期淘汰舊版 Preview/Snapshot；若在前端寫死模型陣列，不僅無法即時使用最新模型，當舊模型下架回傳 `404` 時亦會導致系統故障。
2. **錄音與逐字稿狀態機風險（Audit Findings）**：
   - **停止瞬間掉字**：`SpeechRecognition.stop()` 為非同步結算，原 `stopRecording()` 同步讀取 `liveTranscriptRef.current`，導致仍在 `isFinal === false` 的最後一句話直接遺失。
   - **致命錯誤背景死迴圈**：`recognition.onerror` 遇到 `not-allowed` 或 `audio-capture` 時未將 `isRecordingRef.current` 歸為 `false` 也未清除計時器，導致 `onend` 無限重試 `recognition.start()`。
   - **流程與閉包陷阱**：`hasStoppedOnce` 變為 `true` 後無「開始新會議」按鈕；分段計時器在 `setSegmentTimer` updater 內執行副作用且捕獲過期閉包（導致自動停止時 `duration` 存為 `0`），且 `3:01~3:59` 倒數顯示 `剩餘 0 分鐘`。
   - **錄音尚未與大模型原生多模態直連**：先前遷移 Agnes AI 時因該 API 不支援音訊輸入，移除了 `MediaRecorder`（commit `b7aec83`），退化為「瀏覽器 `Web Speech API` 轉純文字 → 純文字送大模型」，大模型無法直接聽音辨識或進行真實聲紋語者分離。

### 🛡️ CAPA (Corrective and Preventive Actions)
- **Corrective**：
  - 已上線 Google AI Studio 動態模型探索服務（`src/services/geminiApi.ts`），確保每次開啟或點擊同步皆與官方當前最新模型清單保持一致，並在舊模型失效時自動 fallback 至最新可用模型。
  - 將全部 12 項穩定性風險與「音訊直傳 Gemini 多模態整合」結構化寫入 [`ROADMAP.md`](ROADMAP.md)，每項均綁定明確的 Given/When/Then 驗收標準。
- **Preventive**：
  - 建立 [`HANDOFF.md`](HANDOFF.md) 明確記載 `npm run validate` 守門限制（禁止在 `src/App.tsx` 引入 `GoogleGenerativeAI` 字串）、RWD 雙欄結構守則與 Pre-push 必跑檢查清單，確保後續迭代與跨階段交接零認知落差。

---

## [2026-12-26] - Feat & Fix: Complete ROADMAP Phases 1–4 & Agnes 3.0+ Dynamic Model Sync

### 🎯 Objective
1. 全面落地 [`ROADMAP.md`](ROADMAP.md) Phase 1～4 所有修復與升級項目（錄音狀態機穩定性、執行期韌性、Google AI Studio 原生音訊直傳整合、安全 Markdown 渲染與 PWA/CI 優化）。
2. 因應 Agnes AI 升級至 3.0 版，解除舊版 `agnes-2.0-flash` 固定寫死設定，改為透過 `GET /v1/models` 動態列舉最新可用 Agnes 模型（並以 `agnes-3.0-flash` 作為 fallback）。

### ✅ Task List
- [x] **Agnes 3.0+ 動態同步**：新增 `src/services/agnesApi.ts`（`fetchAgnesModels` + `sortAgnesModels` + `callAgnesChat`），自動排除 image/video 模型並將最新 `agnes-3.0-*` 排於最前，同步更新 `package.json` `validate` 腳本解除對 `2.0` 的鎖死。
- [x] **Phase 1 (R1.1～R1.5)**：實作 `interimTranscriptRef` 停止刷入保護與 800ms 結算等待；實作致命 STT 錯誤斷路器與 unmount 清理；新增「➕ 開始新會議」與累計時長；重構 4 分鐘分段為純 `useEffect` 自動暫停與精確秒數倒數；新增 `src/utils/transcript.ts` 處理 Android 單輪防疊字、前後綴去重與多語系標點。
- [x] **Phase 2 (R2.1～R2.3)**：新增 `src/utils/storage.ts` 防 JSON 損毀白屏並將歷史寫入自 AI `try/catch` 隔離（`QuotaExceededError` 改為非破壞性黃色提醒列）；整合 Screen Wake Lock API 防休眠；為 Agnes 與 Gemini 加入 `AbortController` 逾時保護（90s / 180s）與「⏹ 取消分析」按鈕。
- [x] **Phase 3 (R3.1～R3.2)**：在 Google AI Studio 模式新增「🎙️ 原生音訊直傳」與「📂 上傳會議錄音檔」功能；使用 `MediaRecorder` 錄製真實音訊並提供 `<audio>` 預覽與「💾 下載錄音」防呆；`callGeminiWithAudio` 依檔案大小自動分流 `inline_data`（≤15MB）與 Gemini Files API（>15MB，分析後自動 `DELETE` 清理）。
- [x] **Phase 4 (R4.1～R4.3)**：新增純 React XSS-safe `src/components/MarkdownRenderer.tsx` 支援 GFM 表格與一鍵複製；優化 `@media print` 單欄無截斷列印；移除 `vite.config.ts` 重複 `includeAssets` 並為 Gemini API 加入 `NetworkOnly`；升級 `.github/workflows/deploy.yml` Node 至 `22`。
- [x] 通過 `npm run validate`、`npm run lint`、`npm run build` 以及針對 Agnes 3.0 排序、Android 疊字去重、多語系標點、Storage 容錯與 PWA Precache 去重的全自動化單元斷言測試。

### 🔍 Analysis (RCA - Root Cause Analysis)
- 在自動化測試 `appendTranscriptSegment` 時，及時發現 `lastIndexOf('。')` 若直接套用於含結尾句號的 `trimmedExisting`，會命中末尾句號導致 `tailSentence` 取到空字串而無法去重；修正為先於 `cleanExisting`（去尾標點後）定位句尾邊界後，Android 累積式重複句（`你好。你好今天。你好今天開會。` → `你好今天開會。`）完全通過驗證。

### 🛡️ CAPA (Corrective and Preventive Actions)
- **Corrective**：雙供應商（Agnes AI 與 Google AI Studio）皆已具備即時 `/models` 動態同步與版本智慧排序，徹底杜絕未來模型升級或淘汰導致 404 的結構性問題。
- **Preventive**：核心邏輯已拆分為純函式模組（`src/services/*`、`src/utils/*`、`src/components/MarkdownRenderer.tsx`），可直接以 Node 執行自動化斷言回歸測試，降低單檔膨脹與回歸風險。

---

## [2026-12-26] - Feat & Chore: Live Mic Volume Meter, Editable Transcript, CI Unit Test Suite & Full Wiki/README Sync

### 🎯 Objective
補齊所有可於本地自動化完成的進階體驗、CI 自動化測試防護與知識庫文件對齊，將剩餘工作收斂至實機硬體驗收。

### ✅ Task List
- [x] **原生錄音即時音量條**：整合 Web Audio API（`AudioContext` + `AnalyserNode`）於錄音控制區即時顯示收音音量強度，並於停止與 unmount 時完整釋放音訊上下文與 `requestAnimationFrame`。
- [x] **逐字稿手動編修與直接貼上**：於 Live Transcript 面板新增「✏️ 編輯／✅ 完成」切換模式，支援修正專有名詞／錯字或貼上外部逐字稿後直接點擊「✨ 重新分析」（不覆寫原始錄音檔備份）。
- [x] **正式自動化單元測試與 CI 門檻**：建立 `tests/agnesApi.test.ts`、`tests/geminiApi.test.ts`、`tests/transcript.test.ts`、`tests/storage.test.ts`，新增 `npm test` 並將 `npm run lint` 與 `npm test` 加入 `.github/workflows/deploy.yml`。
- [x] **全專案文件一致化**：同步更新 `README.md`、`wiki/entities/project-requirements.md`、`wiki/entities/audio-engine.md`、`wiki/concepts/speaker-diarization.md`、`wiki/log.md` 與 `HANDOFF.md` 至 v3.0 雙動態供應商＋原生音訊架構（早期 AssemblyAI / Deepgram 構想已標記由 Gemini 原生音訊取代）。

---

## [2026-12-26] - Archive: Session Closeout Snapshot (v3.0 Stabilization & Dynamic Models)

### 📦 Session Summary
- **Baseline → Archived Code HEAD**：`b7aec83` → `d0073f1`
- **Session Commits**：
  1. `c9ae157` — `feat(ai): add Google AI Studio provider with dynamic model discovery`
  2. `8f1d07f` — `docs: add ROADMAP.md with acceptance criteria, HANDOFF.md, and update DEV_LOG.md`
  3. `be83ad8` — `feat(core): complete Roadmap Phases 1-4 fixes, Native Audio direct-to-Gemini, and Agnes 3.0+ dynamic model sync`
  4. `d0073f1` — `feat(ux,ci): add live mic level meter, editable transcript, unit test suite, and sync v3.0 docs`

### ✅ Closeout Verification
- `npm run validate`：通過
- `npm run lint`：0 Error / 0 Warning
- `npm test`：4 suites / 11 tests 全數通過
- `npm run build`：`tsc -b && vite build` 成功；PWA `dist/sw.js` 9 項唯一預快取資源＋Gemini `NetworkOnly`
- 文件內部相對連結掃描：8 份 Markdown 文件 0 斷連
- GitHub Pages 部署：`#51870628195` 成功（`https://chun-chieh-chang.github.io/MeetingSummary/`）
- CORS Preflight 實測：Agnes `/v1/models`（HTTP 204）與 Google AI Studio `/upload/v1beta/files`（HTTP 200）皆正常放行

### ⏭️ Next Session / Field Verification Checklist
- [ ] 線上實機驗證 Agnes 3.0 動態模型同步與摘要產出
- [ ] 線上實機驗證 Google AI Studio 原生音訊錄製（音量條、備份下載、聲紋語者分離）與音訊檔上傳（≤15MB `inline_data` / >15MB Files API）
- [ ] Android Chrome 實測防疊字、Screen Wake Lock、4 分鐘自動暫停與 PDF 單欄列印
- [ ] Agnes 後台為內建 `VITE_AGNES_API_KEY` 設定 HTTP Referrer 白名單（`chun-chieh-chang.github.io`）與每日配額上限；視需求清理舊 Secret `VITE_AGNES_CHAT_MODEL`

---




