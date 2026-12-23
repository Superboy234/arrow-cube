// 發行說明：下載方式加上最新一版的更新紀錄。
import { LOG, VERSION as V } from '../src/changelog.ts';
console.log(`## 下載

| 檔案 | 裝置 | 怎麼用 |
|---|---|---|
| \`arrow-cube-v${V}-offline.html\` | Windows、macOS、Linux、Android | 下載後用瀏覽器打開，不用連網 |
| \`arrow-cube-v${V}-ios-unsigned.ipa\` | iPhone、iPad（iOS 15 以上） | 沒有簽章，要用 AltStore 或 Sideloadly 以自己的 Apple 帳號安裝 |

**iPhone 最簡單的方式不用下載：** 用 Safari 打開 [線上版](https://superboy234.github.io/arrow-cube/)，按分享、加入主畫面，從主畫面連網開過一次之後就能離線玩。

免費的 Apple 帳號簽的 App 七天到期，要重新簽。離線版不會自動更新，進度也跟線上版分開存。

## 這一版

${LOG[0].zh.map(x => `- ${x}`).join('\n')}

<details><summary>English</summary>

Open the HTML file in any desktop or Android browser; no network needed. The IPA is unsigned: install it with AltStore or Sideloadly. On iPhone the easiest way is to open the [web version](https://superboy234.github.io/arrow-cube/) in Safari and add it to your Home Screen.

${LOG[0].en.map(x => `- ${x}`).join('\n')}

</details>`);
