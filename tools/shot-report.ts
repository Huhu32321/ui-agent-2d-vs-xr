/** Screenshot a page at a given viewport: npx tsx tools/shot-report.ts <url> <out.png> [width] [height] [fullPage] */
import { getBrowser, closeBrowser } from "../src/harness.ts";
const [url, out, w = "1400", hh = "900", full] = process.argv.slice(2);
const b = await getBrowser();
const p = await b.newPage({ viewport: { width: Number(w), height: Number(hh) } });
const errs: string[] = [];
p.on("pageerror", (e) => errs.push(e.message));
p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
await p.goto(url);
await p.waitForTimeout(1500);
await p.screenshot({ path: out, fullPage: !!full });
console.log("errors:", JSON.stringify(errs), "scrollWidth:", await p.evaluate(() => document.documentElement.scrollWidth));
await closeBrowser();
