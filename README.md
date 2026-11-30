# 自然科互動教材

國小自然科的 3D 互動教材，以 GitHub Pages 發布，平板或電腦的瀏覽器即可開啟。

| 教材 | 網址 |
|---|---|
| 奧斯特的電生磁實驗（電流的磁效應） | https://nio203taiwan.github.io/science-sims/oersted/ |
| 電生磁闖關實驗室（電磁作用 活動 2-1 闖關版） | https://nio203taiwan.github.io/science-sims/oersted-quest/ |
| 直流慣性馬達（電磁作用 延伸實作） | https://nio203taiwan.github.io/science-sims/inertia-motor/ |
| 仿生偵探與翻牌挑戰（動物大解密 3-2） | https://nio203taiwan.github.io/science-sims/biomimicry/ |

每份教材是一個資料夾，裡面的 `index.html` 就是完整教材（需連網載入 three.js）。

仿生偵探的學生紀錄會寫入老師的 Google 試算表（透過 Apps Script 網頁應用程式），後端程式在 `biomimicry/apps-script/Code.gs`。

電生磁闖關實驗室的紀錄寫入另一份 Google 試算表，後端程式在 `oersted-quest/apps-script/Code.gs`；部署後把網頁應用程式網址填進 `oersted-quest/index.html` 的 `GAS_URL`。
