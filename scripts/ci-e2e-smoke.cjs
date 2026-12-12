const { chromium } = require('playwright');

const BASE_URL = (process.env.BASE_URL || 'http://127.0.0.1:13000').replace(/\/+$/, '');

async function main() {
  const healthRes = await fetch(`${BASE_URL}/api/v1/health`);
  if (!healthRes.ok) {
    throw new Error(`Health check failed with HTTP ${healthRes.status}`);
  }
  const healthJson = await healthRes.json();
  console.log('Health endpoint OK:', JSON.stringify(healthJson));

  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();

    const pageErrors = [];
    const serverErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('response', (res) => {
      if (res.status() >= 500) {
        serverErrors.push(`${res.status()} ${res.url()}`);
      }
    });

    const docRes = await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
    if (!docRes || docRes.status() !== 200) {
      throw new Error(`Unexpected root document status: ${docRes ? docRes.status() : 'null'}`);
    }

    const rootLen = await page.evaluate(() => {
      const el = document.querySelector('#root');
      return el ? el.innerHTML.trim().length : 0;
    });
    if (rootLen === 0) {
      throw new Error('Root mount #root is missing or empty after render');
    }

    if (pageErrors.length > 0) {
      throw new Error(`Uncaught pageerror(s): ${pageErrors.join(' | ')}`);
    }
    if (serverErrors.length > 0) {
      throw new Error(`HTTP 5xx response(s): ${serverErrors.join(' | ')}`);
    }

    console.log(`Playwright E2E smoke passed (#root HTML length=${rootLen})`);
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error('E2E smoke failed:', err);
  process.exit(1);
});
