#!/usr/bin/env node
// 转场竞态回归检查:在 playground 中制造"转场途中再操作"的场景,检查场景内部状态。
//   pnpm --filter @geodive/three transition-check
// 覆盖:下钻后立即回地球、回地球途中切板块样式、下钻途中切样式、悬停补间中 resize、层级转场中 resize。
// 失败时退出码为 1。
import { launch, servePlayground, sleep } from "./lib.mjs";
const server = await servePlayground();
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
await page.goto(server.url);
await page.waitForFunction(() => window.ready === true, null, { timeout: 20000 });
const idle = () => page.evaluate(() => window.__geo.host.scene.whenIdle({ timeoutMs: 15000 }));
let fail = 0;

// 1. 下钻后约 300ms 立即回地球:转场期间平面层级的点位 / 叠加图层不应重新出现
await page.evaluate(() => window.__geo.engine.drill.drillTo("CHN")); await idle();
await page.evaluate(() => window.__geo.engine.drill.drillTo("330000"));
await sleep(300);
await page.evaluate(() => window.__geo.engine.drill.drillTo(null));
let leaked = 0;
for (let i = 0; i < 60; i++) {
  const r = await page.evaluate(() => { const sc = window.__geo.host.scene; return { busy: sc.busy, mode: sc.mode, shown: !!sc.view && (sc.view.points.visible || sc.view.overlayGroup.visible) }; });
  if (r.busy && r.shown) leaked++;
  if (!r.busy && r.mode === "globe") break;
  await sleep(50);
}
await idle();
console.log(`[1] 回地球途中平面点位/叠加可见的采样数: ${leaked}`); if (leaked) fail++;

// 2. 回地球转场中切换板块样式(flat 变化会触发重建):结束后不应残留平面层级
await page.evaluate(() => window.__geo.engine.drill.drillTo("CHN")); await idle();
await page.evaluate(() => window.__geo.engine.drill.drillTo(null));
await sleep(200);
await page.evaluate(() => window.__geo.host.scene.setPlateStyle("outline"));
await idle(); await sleep(300);
const levels = await page.evaluate(() => { const sc = window.__geo.host.scene; return { mode: sc.mode, view: !!sc.view, levels: sc.mapRoot.children.length }; });
console.log(`[2] 回地球后`, levels); if (levels.levels !== 0 || levels.view) fail++;

// 2b. 下钻到平面途中切样式:结束后应用上
await page.evaluate(() => window.__geo.host.scene.setPlateStyle("solid"));
await page.evaluate(() => window.__geo.engine.drill.drillTo("CHN"));
await sleep(300);
await page.evaluate(() => window.__geo.host.scene.setPlateStyle("outline"));
await idle(); await sleep(300);
const st = await page.evaluate(() => window.__geo.host.scene.view?.plateStyle.mode);
console.log(`[2b] 进入平面后样式: ${st}`); if (st !== "outline") fail++;

// 3. 悬停补间进行中 resize:镜头应重新适配
await page.evaluate(() => window.__geo.host.scene.setPlateStyle(undefined)); await idle();
const fit = async () => page.evaluate(() => { const sc = window.__geo.host.scene; const p = sc.planePose(sc.view); return sc.camera.position.distanceTo(p.position); });
await page.evaluate(() => { const sc = window.__geo.host.scene; const id = [...sc.view.plates.keys()][0]; sc.setHighlight(id); });
await page.setViewportSize({ width: 800, height: 800 });
await sleep(800); await idle();
const off = await fit();
console.log(`[3] resize 后镜头与适配位姿偏差: ${off.toFixed(4)}`); if (off > 1e-3) fail++;

// 3b. 层级转场中 resize:结束后应重新适配
await page.evaluate(() => window.__geo.engine.drill.drillTo("330000"));
await sleep(200);
await page.setViewportSize({ width: 1280, height: 700 });
await idle(); await sleep(1500); await idle();
const off2 = await fit();
console.log(`[3b] 转场中 resize 后偏差: ${off2.toFixed(4)}`); if (off2 > 1e-3) fail++;

await browser.close(); await server.close();
console.log(fail ? `✗ ${fail} 项失败` : "✓ 全部通过"); process.exit(fail ? 1 : 0);
