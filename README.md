# 自然科互動教材

國小自然科的 3D 互動教材，以 GitHub Pages 發布，平板或電腦的瀏覽器即可開啟。

| 教材 | 網址 |
|---|---|
| 奧斯特的電生磁實驗（電流的磁效應） | https://nio203taiwan.github.io/science-sims/oersted/ |
| 奧斯特發現電流磁效應｜影片觀看檢測（電磁作用 課前自學） | https://nio203taiwan.github.io/science-sims/oersted-story/ |
| 電生磁闖關實驗室（電磁作用 活動 2-1 闖關版） | https://nio203taiwan.github.io/science-sims/oersted-quest/ |
| 看不見的隱形軌道：法拉第與磁力線的祕密（電磁作用 互動翻頁繪本） | https://nio203taiwan.github.io/science-sims/faraday-story/ |
| 直流慣性馬達（電磁作用 延伸實作） | https://nio203taiwan.github.io/science-sims/inertia-motor/ |
| 仿生偵探與翻牌挑戰（動物大解密 3-2） | https://nio203taiwan.github.io/science-sims/biomimicry/ |
| 動物二分法闖關實驗室（動物大解密 二分法複習版） | https://nio203taiwan.github.io/science-sims/dichotomy-quest/ |

每份教材是一個資料夾，裡面的 `index.html` 就是完整教材（需連網載入 three.js）。

仿生偵探的學生紀錄會寫入老師的 Google 試算表（透過 Apps Script 網頁應用程式），後端程式在 `biomimicry/apps-script/Code.gs`。

電生磁闖關實驗室的紀錄寫入另一份 Google 試算表，後端程式在 `oersted-quest/apps-script/Code.gs`；部署後把網頁應用程式網址填進 `oersted-quest/index.html` 的 `GAS_URL`。

奧斯特影片觀看檢測的作答歷程寫入另一份 Google 試算表，後端程式在 `oersted-story/apps-script/Code.gs`；部署後把網頁應用程式網址填進 `oersted-story/index.html` 的 `GAS_URL`。還沒填網址時，網頁是「預覽模式」，紀錄只存在學生自己的裝置。

動物二分法闖關實驗室的紀錄寫入另一份 Google 試算表，後端程式在 `dichotomy-quest/apps-script/Code.gs`；部署後把網頁應用程式網址填進 `dichotomy-quest/index.html` 的 `GAS_URL`。還沒填網址時是「預覽模式」，紀錄只存在學生自己的裝置。

## 馬公國小公播頻道第四台（科學影片系統）

學生上傳頁：https://nio203taiwan.github.io/science-sims/science-tv/upload/

影片會直接傳進老師雲端硬碟的「科學youtuber」資料夾，資料寫入另一份 Google 試算表的「影片」工作表。後端程式在 `science-tv/apps-script/Code.gs`；部署後把網頁應用程式網址填進 `science-tv/upload/index.html` 的 `GAS_URL`。

上傳完成後，學生可以和 AI 小助教（Google Gemini）對話，檢查影片品質。品質標準在試算表的「品質標準」分頁，老師隨時增修，下一次對話就生效；對話紀錄在「AI對話」分頁。Gemini 金鑰放在 Apps Script 的「專案設定 → 指令碼屬性」，名稱 `GEMINI_API_KEY`（可另設 `GEMINI_MODEL` 換模型），不要寫進程式碼。
