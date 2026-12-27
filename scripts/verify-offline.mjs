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
    await page.waitForSelector('.route-option');

    await page.waitForFunction(async () => {
      const reg = await navigator.serviceWorker.getRegistration();
      return !!reg?.active;
    }, null, { timeout: 30000 });
    await page.waitForTimeout(1000);
    if (!(await page.evaluate(() => !!navigator.serviceWorker.controller))) {
      await page.reload({ waitUntil: 'networkidle', timeout: 60000 });
      await page.waitForSelector('.route-option');
    }
    await page.waitForFunction(() => navigator.serviceWorker?.controller != null, null, { timeout: 30000 });
    await page.waitForTimeout(1500);

    const cards = await page.locator('.route-option').count();
    assert(cards === 3, `Expected 3 route options, got ${cards}`);

    const summaryFare = await page.textContent('.summary-value');
    console.log('Summary fare:', summaryFare?.trim());
    assert(summaryFare?.includes('₹'), 'Fare missing');

    // Change route while online.
    await page.getByLabel('From station').fill('Rajiv Chowk');
    await page.getByRole('option', { name: /Rajiv Chowk/i }).first().click();
    await page.getByLabel('To station').fill('Dwarka Sector 21');
    await page.getByRole('option', { name: /Dwarka Sector 21/i }).first().click();
    await page.waitForTimeout(300);

    // Go offline and reload.
    await context.setOffline(true);
    const requests = [];
    page.on('request', (req) => requests.push({ url: req.url(), failure: req.failure()?.errorText }));

    const response = await page.reload({ waitUntil: 'load', timeout: 60000 });
    console.log('Offline reload status:', response?.status());
    await page.waitForSelector('.route-option', { timeout: 30000 });

    const httpRequests = requests.filter((r) => r.url.startsWith('http'));
    const failed = httpRequests.filter((r) => r.failure && !/ERR_ABORTED/i.test(r.failure));
    console.log('Requests during offline reload:', httpRequests.length);
    for (const r of httpRequests.slice(0, 20)) console.log('  -', r.url, r.failure || 'ok');
    assert(failed.length === 0, `Unexpected failed requests while offline: ${JSON.stringify(failed)}`);

    // Verify route planning works offline.
    await page.getByLabel('From station').fill('Noida Sector 51');
    await page.getByRole('option', { name: /Noida Sector 51/i }).first().click();
    await page.getByLabel('To station').fill('Rajiv Chowk');
    await page.getByRole('option', { name: /Rajiv Chowk/i }).first().click();
    await page.waitForTimeout(300);

    const fares = await page.locator('.summary-value').first().textContent();
    console.log('Offline summary fare:', fares?.trim());
    assert(fares?.includes('₹'), 'No fare shown offline');

    await page.getByRole('tab', { name: /Fastest/i }).click();
    await page.waitForTimeout(200);
    const selected = await page.getAttribute('.route-option:has-text("Fastest")', 'aria-selected');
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
