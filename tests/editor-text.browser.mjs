// Run against a running editor: node --test tests/editor-text.browser.mjs
// Set PLAYWRIGHT_MODULE for an external installation, CHROMIUM_PATH for a local
// Chromium executable, or EDITOR_URL to override the application URL.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { PDFDocument } from 'pdf-lib';

const resolve = createRequire(import.meta.url).resolve;
const playwright = await import(pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE || 'playwright')).href);
const { chromium } = playwright.default ?? playwright;

const origin = process.env.EDITOR_URL || 'http://127.0.0.1:3000';

for (const width of [375, 720, 1440]) {
  test(`one gesture activates text at ${width}px`, { timeout: 60_000 }, async () => {
    const mobile = width < 768;
    const browser = await chromium.launch({
      executablePath: process.env.CHROMIUM_PATH,
    });
    try {
      const page = await browser.newPage({
        viewport: { width, height: 800 },
        isMobile: mobile,
        hasTouch: mobile,
      });
      const pdf = await PDFDocument.create();
      pdf.addPage([595, 842]);
      await page.goto(origin);
      await page.locator('input[type=file]').first().setInputFiles({
        name: 'Text regression.pdf', mimeType: 'application/pdf',
        buffer: Buffer.from(await pdf.save()),
      });
      const canvas = page.locator('canvas.upper-canvas');
      await canvas.waitFor();
      const image = () => page.locator('canvas.lower-canvas').evaluate((el) => el.toDataURL());
      const blank = await image();
      await page.getByRole('button', { name: 'Text', exact: true }).click();
      const box = await canvas.boundingBox();
      const x = box.x + box.width * 0.76;
      const y = box.y + box.height * 0.8;
      if (mobile) await page.touchscreen.tap(x, y);
      else await page.mouse.click(x, y);

      const textarea = page.locator('textarea[data-fabric]');
      await page.waitForFunction(() => document.activeElement?.matches('textarea[data-fabric]'));
      assert.equal(await textarea.count(), 1);
      assert.equal(await textarea.evaluate((el) => el.selectionEnd - el.selectionStart), 'Type here...'.length);
      assert.ok(await image() !== blank, 'the first gesture paints the text');
      await page.keyboard.insertText('Ready on the first gesture');
      assert.equal(await textarea.inputValue(), 'Ready on the first gesture');

      const measurements = () => page.evaluate(() => {
        const input = document.activeElement;
        const workspace = document.querySelector('.editor-workspace');
        const view = document.querySelector('[data-editor-viewport]');
        const footer = document.querySelector('footer[aria-label="Document view"]');
        return {
          shellHeight: workspace.clientHeight,
          footerBottom: footer.getBoundingClientRect().bottom,
          documentWidth: document.documentElement.scrollWidth,
          pageWidth: document.querySelector('canvas.upper-canvas').getBoundingClientRect().width,
          scrollTop: view.scrollTop,
          visualScale: window.visualViewport.scale,
          font: getComputedStyle(input).fontSize,
        };
      });
      const closed = await measurements();
      assert.equal(closed.documentWidth, width);
      assert.equal(closed.font, '16px');
      if (mobile) {
        // Model Chrome's visual-only contraction while keeping layout dimensions.
        await page.evaluate(() => {
          Object.defineProperty(visualViewport, 'height', { configurable: true, value: 420 });
          visualViewport.dispatchEvent(new Event('resize'));
        });
        await page.waitForFunction(() =>
          document.querySelector('[data-editor-viewport]').scrollTop > 0);
        const open = await measurements();
        assert.equal(open.shellHeight, 420);
        assert.ok(open.footerBottom <= 420);
        assert.equal(open.documentWidth, width);
        assert.equal(open.pageWidth, closed.pageWidth);
        assert.equal(open.visualScale, closed.visualScale);
        assert.ok(open.scrollTop > closed.scrollTop);
        assert.equal(await textarea.inputValue(), 'Ready on the first gesture');
        await page.evaluate(() => {
          Reflect.deleteProperty(visualViewport, 'height');
          visualViewport.dispatchEvent(new Event('resize'));
        });
        assert.equal((await measurements()).shellHeight, closed.shellHeight);
      }

      await page.keyboard.press('Escape');
      await textarea.waitFor({ state: 'detached' });
      await page.keyboard.press('Control+z');
      await canvas.waitFor();
      assert.ok(await image() === blank, 'one undo removes exactly the inserted text');
      await page.keyboard.press('Control+Shift+z');
      await canvas.waitFor();
      assert.ok(await image() !== blank, 'redo restores the text');
    } finally {
      await browser.close();
    }
  });
}
