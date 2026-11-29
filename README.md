# 拍子練習室（Vocal Rhythm Studio）

專為學唱歌設計的拍子、細分拍、吸氣點與進唱時機練習工具。採用零外部依賴原生 ES Modules 與獨立設計系統，支援 **iPhone Safari「加入主畫面」離線練習**。

## 核心功能

- **四種伴奏插件（由易到難）**：鼓組（入門）、抒情鋼琴（進階）、民謠切分刷扣吉他（實戰）、2·4 反拍純節拍器（高階）。
- **四種流行歌常見進唱時機**：正拍進（`1`）、後半拍進（`1&`）、空一拍進（`2`）、弱起搶拍（`4&`），標註專屬吸氣點與進唱點。
- **和弦進行切換**：2 小節快速循環（`C – Fmaj7`）與 4 小節流行萬用進行（`C – G – Am – F`）。
- **行動端音訊與延遲優化**：
  - 內建 iOS `audioSession.type = 'playback'` 與背景無聲 WAV 通道解鎖，繞過 iPhone 實體靜音開關限制。
  - `MasterGain → DynamicsCompressor` 防止多音和弦破音。
  - 觸控板採 `pointerdown` 瞬間判定（消除鬆手延遲），搭配中心歸零偏移量表、最近 5 次落點分布與智慧藍牙延遲補償建議。
  - 支援靜音考驗、鋼琴／吉他／反拍專用「細分輔助導引」、螢幕常亮（Wake Lock）與切回背景自動保護。

## 模組化架構與擴充點

- `src/core/clock.js`：通用多拍號 Lookahead 排程引擎（預留 3/4、6/8 與多小節擴充）。
- `src/core/evaluator.js`：輸入來源無關的純函式時間判定與智慧校正模組。
- `src/input/triggerBus.js`：可插拔輸入事件匯流排（已接入觸控與空白鍵，預留 V2 **麥克風發聲偵測 `MicOnsetTrigger`** 標準介面）。
- `src/audio/instruments/registry.js`：樂器插件註冊表，新增樂器只需實作 `playStep` / `playFallback` 並呼叫 `registerInstrument`。
- `src/presets/`：資料驅動的訓練菜單與和弦進行，未來新增特定歌曲進點練習譜無須修改核心引擎。

## 本地測試

```bash
npm test
python3 -m http.server 8787
```
