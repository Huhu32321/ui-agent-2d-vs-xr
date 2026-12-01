/**
 * Screenshot a page, optionally after pressing keys, and print its controls list.
 *   npx tsx tools/shot.ts <url> <out.png> [ArrowLeft,ArrowLeft,...]
 */
import { getBrowser, closeBrowser } from "../src/harness.ts";
const [url, out, keys] = process.argv.slice(2);
const b = await getBrowser();
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
await p.goto(url);
await p.waitForFunction(() => (window as any).__ui?.ready);
for (const k of keys ? keys.split(",") : []) await p.keyboard.press(k);
await p.waitForTimeout(300);
await p.screenshot({ path: out });
const list = await p.evaluate(() => (window as any).__ui.controls());
console.log(list.filter((c: any) => !c.id.startsWith("day-") || c.visibility !== "visible").map((c: any) => `${c.id}:${c.visibility}${c.where ? " " + c.where : ""}${c.by ? " by " + c.by : ""}`).join("  "));
await closeBrowser();
