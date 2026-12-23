// 機器忙的時候遊戲時間走得比較慢（一格最多算 50 毫秒）。
// 讓 waitForTimeout 連遊戲自己的時鐘也等到，測試才不會因為電腦在忙而誤判。
module.exports = p => {
  const nap = p.waitForTimeout.bind(p), now = () => p.evaluate(() => window.game?.stage.clock ?? null).catch(() => null);
  p.waitForTimeout = async ms => {
    const t = await now(); await nap(ms); if (t === null) return;
    for (let k = 0; k < 300; k++) { const c = await now(); if (c === null || c < t || c >= t + ms / 1050) return; await nap(50); }
  };
  return p;
};
