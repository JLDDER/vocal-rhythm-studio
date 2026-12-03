# 拍子練習室（Vocal Rhythm Studio v2.0）

專為學唱歌設計的拍子、細分拍、吸氣點、進唱時機與內心穩拍練習工具。採用零外部依賴原生 ES Modules 與獨立設計系統，支援 **iPhone Safari「加入主畫面」離線練習**。

線上使用：<https://jldder.github.io/vocal-rhythm-studio/>

## v2.0 核心功能

- **5 種伴奏樂器插件（ADSR 起音校準＋P-Center 聽覺重心對齊）**：
  - **純節拍木魚**（基準 `-2ms`）、**鼓組**（加槌頭打擊瞬態 `-5ms`）、**抒情鋼琴**（敲槌瞬態 `-8ms`）、**民謠吉他**（負軌道預推 `-16ms` 對齊掃弦聽覺重心）、**2·4 反拍純節拍器**（`-2ms`）。
- **6 種練習與測驗模式**：
  - **每拍跟打（`1·2·3·4`）**：連續鎖拍＋即時顯示間隔穩定度（`Jitter ±ms`）。
  - **8+8 續拍測驗（無延遲評測）**：先同步跟打 8 拍、停聲後自打 8 拍，量測完全不受手機喇叭或藍牙延遲影響的 **Jitter（±ms）** 與 **速度漂移（%）**。
  - **4 種流行歌常見進唱時機**：正拍進（`1`）、後半拍進（`1&`）、空一拍進（`2`）、弱起搶拍（`4&`）。預設**每一小節皆計分**，並提供「預備小節（空拍再進）」開關（所見即所得動態隱藏非計分小節標籤）。
- **5 秒個人硬體延遲自動校準**：跟打 100 BPM 木魚 8 下，以中位數演算法自動解出耳機／藍牙／個人提前量零點並一鍵套用。
- **行動端零延遲音訊與穩定度優化**：
  - 以 **0ms `WaveShaperNode` 軟限幅** 取代傳統具 6ms 前瞻延遲的 `DynamicsCompressorNode`，並配置獨立可中斷 `playbackBus`。
  - 修正 HTML5 備援模式排程時間，搭配 `event.timeStamp` 扣除主執行緒事件排隊延遲、0ms 觸控板狀態閃光回饋、Network-First Service Worker 與 iOS 靜音開關通道解鎖。

## 模組化架構與擴充點

- `src/core/clock.js`：通用多拍號 Lookahead 排程引擎（140ms 前瞻＋120ms 啟動緩衝，支援 2/4 小節與多拍號擴充）。
- `src/core/evaluator.js`：純函式相位判定、延遲免疫間隔統計（Jitter / Tempo Drift）與抗離群值中位數校準求解器。
- `src/core/calibration.js` / `src/core/continuation.js`：5 秒延遲校準與 8+8 續拍測驗純邏輯控制器。
- `src/input/triggerBus.js`：硬體 `event.timeStamp` 補償輸入匯流排（預留 V2 **麥克風發聲偵測 `MicOnsetTrigger`** 介面）。
- `src/audio/instruments/`：可插拔樂器插件系統（各樂器獨立定義 `adsr` 與 `preRollSec`）。

## 本地測試

```bash
npm test
python3 -m http.server 8787
```
