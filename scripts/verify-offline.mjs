import { chromium } from 'playwright-core';
import { preview } from 'vite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const chrome =
  process.env.CHROME_PATH ||
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function main() {
  const server = await preview({
    root,
    preview: { port: 4175, strictPort: true, host: '127.0.0.1' },
  });
  const baseUrl = server.resolvedUrls?.local?.[0] || 'http://127.0.0.1:4175/DelhiMetroRoute/';
  console.log('Preview:', baseUrl);

  const browser = await chromium.launch({ executablePath: chrome, headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();

  const pageErrors = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));
  page.on('console', (msg) => {
    if (msg.type() === 'error' || msg.type() === 'warning') {
      console.log(`[${msg.type()}] ${msg.text()}`);
    }
  });

  try {
    await page.goto(baseUrl, { waitUntil: 'networkidle', timeout: 60000 });
    await page.waitForSelector('.result-card');

    // Wait for the service worker to be active, then reload so it controls the page.
    await page.waitForFunction(async () => {
      const reg = await navigator.serviceWorker.getRegistration();
      return !!reg?.active;
    }, null, { timeout: 30000 });
    await page.waitForTimeout(1000);
    if (!(await page.evaluate(() => !!navigator.serviceWorker.controller))) {
      await page.reload({ waitUntil: 'networkidle', timeout: 60000 });
      await page.waitForSelector('.result-card');
    }
    await page.waitForFunction(() => navigator.serviceWorker?.controller != null, null, {
      timeout: 30000,
    });
    // Give workbox a moment to finish precache.
    await page.waitForTimeout(1500);

    const title = await page.textContent('.hero-title');
    console.log('Title:', title?.trim().slice(0, 40));

    // Verify the default comparison rendered.
    const cards = await page.locator('.result-card').count();
    assert(cards === 3, `Expected 3 result cards, got ${cards}`);
    const cheapestFare = await page.textContent('.result-card--cheapest .result-stat.is-key .result-stat-value');
    console.log('Cheapest fare:', cheapestFare?.trim());
    assert(cheapestFare?.includes('₹'), 'Cheapest fare missing');

    // Sanity check route interaction while online.
    await page.getByLabel('From station').fill('Rajiv Chowk');
    await page.getByRole('option', { name: /Rajiv Chowk/i }).first().click();
    await page.getByLabel('To station').fill('Dwarka Sector 21');
    await page.getByRole('option', { name: /Dwarka Sector 21/i }).first().click();
    await page.waitForTimeout(300);
    const activeTitle = await page.textContent('.detail-title');
    console.log('Detail title:', activeTitle?.trim());
    assert(activeTitle?.includes('Cheapest'), 'Expected cheapest detail after selection');

    // Go offline and reload.
    await context.setOffline(true);
    const requests = [];
    page.on('request', (req) => requests.push({ url: req.url(), failure: req.failure()?.errorText }));

    const response = await page.reload({ waitUntil: 'load', timeout: 60000 });
    console.log('Offline reload status:', response?.status());
    await page.waitForSelector('.result-card', { timeout: 30000 });

    // Ensure no external/network requests happened (all should be served from SW/cache or be none).
    const httpRequests = requests.filter((r) => r.url.startsWith('http'));
    const failed = httpRequests.filter((r) => r.failure && !/ERR_ABORTED/i.test(r.failure));
    console.log('Requests during offline reload:', httpRequests.length);
    for (const r of httpRequests.slice(0, 20)) console.log('  -', r.url, r.failure || 'ok');
    // When offline, the only requests should be the document/navigation served by SW.
    // Playwright may still record the navigation request; it should not fail due to network.
    assert(failed.length === 0, `Unexpected failed requests while offline: ${JSON.stringify(failed)}`);

    // Verify the app actually works offline: change route and see results.
    await page.getByLabel('From station').fill('Noida Sector 51');
    await page.getByRole('option', { name: /Noida Sector 51/i }).first().click();
    await page.getByLabel('To station').fill('Rajiv Chowk');
    await page.getByRole('option', { name: /Rajiv Chowk/i }).first().click();
    await page.waitForTimeout(300);

    const fares = await page.locator('.result-card .result-stat-value').allTextContents();
    console.log('Offline fares/time/changes values:', fares.slice(0, 9).map((s) => s.trim()));
    assert(fares.some((t) => t.includes('₹')), 'No fare shown offline');
    const detailFare = await page.textContent('.detail-fare-value');
    console.log('Offline detail fare:', detailFare?.trim());
    assert(detailFare?.includes('₹'), 'No detail fare offline');

    // Switch to fastest tab.
    await page.getByRole('tab', { name: /Fastest/i }).click();
    await page.waitForTimeout(200);
    const selected = await page.getAttribute('.result-card--fastest', 'aria-selected');
    assert(selected === 'true', 'Fastest tab not selected');

    const pageErrorsFatal = pageErrors.filter((e) => !/service worker/i.test(e) && !/workbox/i.test(e));
    assert(pageErrorsFatal.length === 0, `Page errors: ${pageErrorsFatal.join(' | ')}`);

    console.log('OFFLINE VERIFICATION PASSED');
  } finally {
    await context.close();
    await browser.close();
    await server.httpServer.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
