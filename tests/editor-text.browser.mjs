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
      assert.equal(await textarea.inputValue(), '', 'the first gesture focuses an empty text box');
      await page.keyboard.insertText('Ready on the first gesture');
      assert.equal(await textarea.inputValue(), 'Ready on the first gesture');
      assert.ok(await image() !== blank, 'typing paints the text without a second gesture');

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

test('draw, resize, and copy a wrapping text box across pages', { timeout: 75_000 }, async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    const pdf = await PDFDocument.create();
    pdf.addPage([600, 700]);
    pdf.addPage([600, 700]);
    await page.goto(origin);
    await page.locator('input[type=file]').first().setInputFiles({
      name: 'Text boxes.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await pdf.save()),
    });
    const button = (name) => page.getByRole('button', { name, exact: true });
    const upper = page.locator('canvas.upper-canvas');
    await upper.waitFor();
    let box = await upper.boundingBox();
    const area = { x: box.x + box.width * 0.15, y: box.y + box.height * 0.2 };
    const textarea = page.locator('textarea[data-fabric]');
    await button('Text').click();
    await page.mouse.click(area.x, area.y);
    await textarea.waitFor();
    await page.keyboard.press('Escape');
    assert.ok(await button('Undo').isDisabled(), 'an empty draft does not create a history step');

    await button('Text').click();
    await page.mouse.move(area.x, area.y);
    await page.mouse.down();
    await page.mouse.move(area.x + box.width * 0.18, area.y + 21, { steps: 8 });
    await page.mouse.up();
    await textarea.waitFor();
    const paragraph = 'A wrapping box keeps the font size when the sides move. This paragraph crosses several lines.';
    await page.keyboard.insertText(paragraph);
    await page.keyboard.press('Escape');
    await textarea.waitFor({ state: 'detached' });

    const properties = () => page.locator('[data-selection-properties]').click();
    await properties();
    const width = page.getByLabel('Wrap width (pt)', { exact: true });
    assert.ok(Math.abs(Number(await width.inputValue()) - 108) < 3);
    const initialFont = await page.getByLabel('Font size (pt)', { exact: true }).inputValue();
    await width.fill('180');
    await width.press('Enter');
    assert.equal(await page.getByLabel('Font size (pt)', { exact: true }).inputValue(), initialFont);
    const originX = await page.getByLabel('X (pt)', { exact: true }).inputValue();
    await button('Edit selected text').click();
    assert.equal(await textarea.inputValue(), paragraph);
    await page.evaluate(() => navigator.clipboard.writeText(' pasted in place'));
    await page.keyboard.press('End');
    await page.keyboard.press('Control+v');
    assert.match(await textarea.inputValue(), /pasted in place/);
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Control+i');
    await page.keyboard.press('Escape');
    const clipboardType = await page.evaluate(() => {
      const documentPane = document.getElementById('editor-document');
      documentPane.focus();
      const data = new DataTransfer();
      documentPane.dispatchEvent(new ClipboardEvent('copy', { bubbles: true, cancelable: true, clipboardData: data }));
      return data.getData('application/x-cosmicpdf-selection');
    });
    assert.ok(clipboardType);
    await button('Next page').click();
    await upper.waitFor();
    await button('File').click();
    await page.getByRole('menuitem', { name: 'Paste objects in place' }).click();
    await button('Edit selected text').waitFor();
    if (!await width.isVisible()) await properties();
    assert.equal(await width.inputValue(), '180');
    assert.equal(await page.getByLabel('X (pt)', { exact: true }).inputValue(), originX);
    await button('Undo').click();
    await button('Edit selected text').waitFor({ state: 'hidden' });
    await button('Redo').click();
    await upper.waitFor();
    await page.evaluate(() => {
      const pane = document.getElementById('editor-document');
      const data = new DataTransfer();
      data.setData('text/plain', 'External text\nSecond line');
      pane.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data }));
    });
    await button('Edit selected text').click();
    assert.equal(await textarea.inputValue(), 'External text\nSecond line');
    await page.keyboard.press('Escape');
    await page.evaluate(async () => {
      const image = document.createElement('canvas');
      image.width = 100;
      image.height = 60;
      image.getContext('2d').fillRect(0, 0, 100, 60);
      const blob = await new Promise((resolve) => image.toBlob(resolve));
      const data = new DataTransfer();
      data.items.add(new File([blob], 'Copied image.png', { type: 'image/png' }));
      document.getElementById('editor-document').dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data }));
    });
    const rotate = button('Rotate right 90°');
    if (!await page.getByLabel('Rotation (° clockwise)', { exact: true }).isVisible()) await properties();
    await rotate.click();
    assert.equal(await page.getByLabel('Rotation (° clockwise)', { exact: true }).inputValue(), '90');
    await button('Flip horizontally').click();
    const replacement = await page.evaluate(() => {
      const image = document.createElement('canvas');
      image.width = image.height = 72;
      const context = image.getContext('2d');
      context.fillStyle = '#175be5';
      context.fillRect(0, 0, 72, 72);
      return image.toDataURL().split(',')[1];
    });
    await page.locator('input[accept^="image/png"]').setInputFiles({
      name: 'Replacement.png', mimeType: 'image/png', buffer: Buffer.from(replacement, 'base64'),
    });
    const imageWidth = page.getByLabel('Width (pt)', { exact: true });
    const imageHeight = page.getByLabel('Height (pt)', { exact: true });
    await page.waitForFunction(() => {
      const fields = [...document.querySelectorAll('label')];
      const field = (name) => fields.find((label) => label.textContent.trim() === name);
      const input = (name) => document.getElementById(field(name)?.htmlFor);
      const width = input('Width (pt)')?.value;
      return width && width === input('Height (pt)')?.value;
    });
    assert.equal(await imageWidth.inputValue(), await imageHeight.inputValue());
    assert.equal(await page.getByLabel('Rotation (° clockwise)', { exact: true }).inputValue(), '90');
    await button('Undo').click();
    await upper.waitFor();
    box = await upper.boundingBox();
    assert.ok(box.width > 0);
  } finally {
    await browser.close();
  }
});

test('Shift draws a square at page scale and markup can stay selected', { timeout: 60_000 }, async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const pdf = await PDFDocument.create();
    pdf.addPage([500, 500]);
    await page.goto(origin);
    await page.locator('input[type=file]').first().setInputFiles({
      name: 'Markup.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await pdf.save()),
    });
    const button = (name) => page.getByRole('button', { name, exact: true });
    const upper = page.locator('canvas.upper-canvas');
    await upper.waitFor();
    await button('Mark up').click();
    await page.getByRole('menuitem', { name: 'Rectangle', exact: true }).click();
    const drag = async (x, y, dx, dy) => {
      const box = await upper.boundingBox();
      await page.mouse.move(box.x + x, box.y + y);
      await page.mouse.down();
      await page.mouse.move(box.x + x + dx, box.y + y + dy, { steps: 6 });
      await page.mouse.up();
    };
    await page.keyboard.down('Shift');
    await drag(70, 70, 110, 40);
    await page.keyboard.up('Shift');
    await page.locator('[data-selection-properties]').click();
    assert.equal(await page.getByLabel('Width (pt)', { exact: true }).inputValue(), await page.getByLabel('Height (pt)', { exact: true }).inputValue());
    await button('Mark up').click();
    await page.getByRole('menuitem', { name: 'Cover area', exact: true }).click();
    const repeat = page.getByRole('checkbox', { name: 'Keep markup tool active' });
    const toolOptions = button('Tool options');
    await toolOptions.waitFor();
    if (await toolOptions.getAttribute('aria-pressed') !== 'true') await toolOptions.click();
    await repeat.check();
    await drag(85, 200, 115, 45);
    await drag(240, 240, 105, 36);
    await button('Objects').click();
    await page.getByRole('button', { name: /Cover area 3/ }).waitFor();
    await button('Undo').click();
    await page.getByRole('button', { name: /Cover area 3/ }).waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: /Cover area 2/ }).waitFor();
  } finally {
    await browser.close();
  }
});
