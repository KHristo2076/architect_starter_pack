import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";

const base = process.env.BASE_URL || "http://127.0.0.1:7100";
const out = "test-results/devops";
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ headless: true });
const errors = [];
const failed = [];
function watch(page) {
  page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
  page.on("pageerror", error => errors.push(error.message));
  page.on("response", response => { if (response.status() >= 400) failed.push(`${response.status()} ${response.url()}`); });
}
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
watch(page);

await page.goto(`${base}/#home`);
await page.waitForSelector('.course-card[data-cover="devops"] .btn.primary');
const card = await page.locator('.course-card[data-cover="devops"]').innerText();
if (!card.includes("18 блоков") || !card.includes("90 уроков")) throw new Error(`Wrong DevOps card: ${card}`);
await page.screenshot({ path: `${out}/home-desktop.png`, fullPage: true });
await page.locator('.course-card[data-cover="devops"] .btn.primary').click();
await page.waitForSelector(".devops-overview");
const blockCount = await page.locator(".devops-block").count();
if (blockCount !== 18) throw new Error(`Expected 18 blocks, got ${blockCount}`);
await page.screenshot({ path: `${out}/program-desktop.png`, fullPage: true });

// The core choice loop and durable result.
await page.goto(`${base}/#devops-lesson/devops-d01/practice`);
await page.waitForSelector('input[name="choice"]');
await page.locator('input[name="choice"][value="3"]').check();
await page.locator("#check").click();
await page.waitForSelector(".feedback.good");
await page.reload();
await page.waitForSelector(".feedback.good");

// Evidence-based lab self assessment and durable result.
await page.goto(`${base}/#devops-lesson/devops-d02/practice`);
await page.waitForSelector("#lab-evidence");
await page.locator("[data-lab-check]").evaluateAll(items => items.forEach(item => { item.checked = true; item.dispatchEvent(new Event("change", { bubbles: true })); }));
await page.locator("#lab-evidence").fill("commit abc123: запущены sleep и локальный HTTP server; сохранены PID, PPid, состояние и дескрипторы. SIGTERM завершил учебный процесс, порт после завершения закрыт. Секреты в протоколе отсутствуют.");
await page.locator("#lab-reflection").fill("Сначала обратился к завершённому PID и получил ошибку. Повторный запуск с новым PID показал, что идентификатор нельзя сохранять как постоянную ссылку.");
await page.locator("#check").click();
await page.waitForSelector(".feedback.good");
await page.screenshot({ path: `${out}/lab-desktop.png`, fullPage: true });

// Render every lesson and both learning tabs; fetch every unique downloadable asset.
const course = await (await fetch(`${base}/api/devops/course`)).json();
const lessons = course.blocks.flatMap(block => block.lessons);
for (const lesson of lessons) {
  for (const tab of ["theory", "practice"]) {
    await page.goto(`${base}/#devops-lesson/${lesson.id}/${tab}`);
    await page.waitForSelector(".lesson-box", { timeout: 10000 });
  }
}
const assets = [...new Set(lessons.map(lesson => lesson.attachment?.url).filter(Boolean))];
for (const asset of assets) {
  const response = await fetch(`${base}${asset}`);
  if (!response.ok) throw new Error(`Asset failed: ${response.status()} ${asset}`);
}

// Existing Java and AI routes remain reachable; main sidebar actions work.
await page.goto(`${base}/#program`);
await page.waitForSelector(".course-stage");
await page.goto(`${base}/#ai`);
await page.waitForSelector(".ai-roadmap-group");
for (const view of ["home", "program", "devops", "practice", "books"]) {
  await page.goto(`${base}/#${view}`);
  await page.waitForSelector("main h1");
}

// Dark theme and capstone reading.
await page.goto(`${base}/#devops-lesson/devops-d90/practice`);
await page.waitForSelector("a[download][href='/assets/devops-capstone.md']");
await page.locator("#theme-toggle").click();
const theme = await page.locator("html").getAttribute("data-theme");
if (theme !== "dark") throw new Error(`Expected dark theme, got ${theme}`);
await page.screenshot({ path: `${out}/capstone-dark.png`, fullPage: true });

// Cold mobile load avoids catching a desktop-to-mobile sidebar transition.
const mobile = await browser.newPage({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 1 });
watch(mobile);
await mobile.goto(`${base}/#devops`);
await mobile.waitForSelector(".devops-overview");
const widths = await mobile.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
if (widths.scroll > widths.client) throw new Error(`Horizontal overflow: ${JSON.stringify(widths)}`);
const sidebar = await mobile.locator("#sidebar").boundingBox();
if (sidebar && sidebar.x + sidebar.width > 0) throw new Error(`Mobile sidebar unexpectedly covers content: ${JSON.stringify(sidebar)}`);
await mobile.screenshot({ path: `${out}/program-mobile.png`, fullPage: true });

const performance = await page.evaluate(() => {
  const resources = performance.getEntriesByType("resource");
  return { requests: resources.length, transferBytes: resources.reduce((sum, item) => sum + (item.transferSize || 0), 0) };
});
console.log(JSON.stringify({ blocks: blockCount, lessons: lessons.length, labs: lessons.filter(l => l.kind === "lab").length,
  assets: assets.length, errors, failed, widths, performance }, null, 2));
await browser.close();
if (errors.length || failed.length) process.exitCode = 1;
