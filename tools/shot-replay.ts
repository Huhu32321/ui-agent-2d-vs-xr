/** README figure: replay section for one task. npx tsx tools/shot-replay.ts <full.png> <docs/replay.png> (needs vite preview on 5178) */
import { getBrowser, closeBrowser } from "../src/harness.ts";
const b = await getBrowser();
const p = await b.newPage({ viewport: { width: 1300, height: 900 } });
const errs: string[] = [];
p.on("pageerror", (e) => errs.push(e.message));
await p.goto("http://localhost:5178/?case=e04&run=1&obs=screenshot");
await p.waitForTimeout(1500);
await p.screenshot({ path: process.argv[2], fullPage: true });
// move both players to an informative step
await p.evaluate(`(() => { const s = document.querySelectorAll(".player input[type=range]"); s[0].value = "9"; s[0].dispatchEvent(new Event("input")); s[1].value = "12"; s[1].dispatchEvent(new Event("input")); })()`);
await p.waitForTimeout(800);
const el = await p.$("#replay");
await el!.screenshot({ path: process.argv[3] });
console.log("errors", JSON.stringify(errs));
await closeBrowser();
