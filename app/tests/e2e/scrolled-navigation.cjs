// Run against a local reader preview with Playwright and Chromium available:
// node app/tests/e2e/scrolled-navigation.cjs http://127.0.0.1:5180
const { chromium } = require('playwright');
const { resolve } = require('node:path');
const assert = require('node:assert/strict');

async function check(browser) {
  const page = await browser.newPage({ viewport: { width: 1000, height: 760 }, hasTouch: true });
  await page.goto(process.argv[2] ?? 'http://127.0.0.1:5180');
  await page.locator('input[type=file]').setInputFiles(resolve(__dirname, '../fixtures/sample.epub'));
  await page.locator('.book-card').first().click();
  await page.waitForFunction(() => document.querySelector('button[aria-label="Next chapter"]')?.disabled === false);

  const go = (index, anchor = 0) => page.evaluate(async ({ index, anchor }) => {
    await document.querySelector('foliate-view').renderer.goTo({ index, anchor });
  }, { index, anchor });
  const expectSection = (index, edge) => page.waitForFunction(({ index, edge }) => {
    const r = document.querySelector('foliate-view').renderer;
    return r.getContents()[0]?.index === index && (!edge || r[edge]);
  }, { index, edge }, { timeout: 3000 });
  const start = () => page.evaluate(() => document.querySelector('foliate-view').renderer.start);

  // Title and contents are one screen each. The cover is outside the linear reading order.
  await go(1);
  await page.keyboard.press('PageUp');
  await page.keyboard.press('PageDown');
  await page.keyboard.press('PageDown');
  await expectSection(3, 'atSectionStart');
  await page.keyboard.press('PageUp');
  await page.keyboard.press('PageUp');
  await expectSection(1);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowRight');
  await expectSection(3);

  // Focus the chapter document. Verify line and page movement, then cross both edges.
  await page.mouse.click(480, 250);
  await page.keyboard.press('ArrowDown');
  assert.equal(Math.round(await start()), 80);
  await page.keyboard.press('PageDown');
  assert.ok((await start()) > 160);
  await page.keyboard.press('PageUp');
  assert.equal(Math.round(await start()), 80);
  await go(3, 1);
  await page.keyboard.press('PageDown');
  await expectSection(4, 'atSectionStart');
  await page.keyboard.press('ArrowUp');
  await expectSection(3, 'atSectionEnd');
  await page.keyboard.press('ArrowLeft');
  await expectSection(2, 'atSectionStart');

  // Wheel momentum reaching an edge stays there. A fresh burst crosses it once.
  await go(3, 0.5);
  await page.mouse.move(480, 250);
  await page.mouse.wheel(0, 10000);
  await expectSection(3, 'atSectionEnd');
  await page.mouse.wheel(0, 120);
  await page.waitForTimeout(300);
  await expectSection(3, 'atSectionEnd');
  await page.mouse.wheel(0, 120);
  await expectSection(4, 'atSectionStart');
  await page.mouse.wheel(0, 120);
  await page.waitForTimeout(300);
  await expectSection(4, 'atSectionStart');
  await page.mouse.wheel(0, -120);
  await expectSection(3, 'atSectionEnd');

  // Exercise real touch input on the compact layout, including the blank area of a short page.
  await page.setViewportSize({ width: 390, height: 790 });
  const cdp = await page.context().newCDPSession(page);
  const swipe = async (from, to) => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 190, y: from }] });
    for (let step = 1; step <= 5; step++)
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 190, y: from + (to - from) * step / 5 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  await go(1);
  await swipe(480, 320);
  await expectSection(2);
  await go(3, 1);
  await swipe(480, 320);
  await expectSection(4, 'atSectionStart');
  await swipe(320, 480);
  await expectSection(3, 'atSectionEnd');
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE });
  try {
    await check(browser);
    console.log('Scrolled keyboard, wheel and touch navigation passed.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
