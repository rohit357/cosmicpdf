// Run against a running editor: node --test tests/editor-page-assembly.browser.mjs
// EDITOR_URL, PLAYWRIGHT_MODULE and CHROMIUM_PATH are optional overrides.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { inflateSync } from 'node:zlib';
import { PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';

const resolve = createRequire(import.meta.url).resolve;
const playwright = await import(pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE || 'playwright')).href);
const { chromium } = playwright.default ?? playwright;
const origin = process.env.EDITOR_URL || 'http://127.0.0.1:3000';

const sizes = [[360, 460], [400, 300], [280, 350]];

async function fixture(name, sizes) {
  const doc = await PDFDocument.create();
  sizes.forEach((size, index) => {
    doc.addPage(size).drawText(`Source page ${index + 1}`, { x: 12, y: size[1] - 20, size: 12 });
  });
  return { name, mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) };
}

async function open(page) {
  await page.goto(origin);
  await page.locator('input[type=file]').first().setInputFiles(await fixture('Assembly.pdf', sizes));
  await page.locator('canvas.upper-canvas').waitFor();
  await page.waitForFunction(() => document.querySelector('[aria-label="of 3 pages"]'));
}

async function download(page, button) {
  const [file] = await Promise.all([page.waitForEvent('download'), button.click()]);
  return PDFDocument.load(await readFile(await file.path()));
}

const dimensions = (doc) => doc.getPages().map((page) => [page.getWidth(), page.getHeight()]);

function imageColor(doc, index, x, y) {
  const images = doc.getPage(index).node.Resources().lookup(PDFName.of('XObject'));
  const image = images.lookup(images.keys()[0], PDFRawStream);
  const width = image.dict.lookup(PDFName.of('Width')).asNumber();
  const height = image.dict.lookup(PDFName.of('Height')).asNumber();
  const offset = (Math.floor(y * height) * width + Math.floor(x * width)) * 3;
  return Array.from(inflateSync(image.getContents()).subarray(offset, offset + 3));
}

test('a marked page follows rotation, reorder, extraction, deletion and history', { timeout: 90_000 }, async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
    const button = (name) => page.getByRole('button', { name, exact: true });
    const menu = (name) => page.getByRole('menuitem', { name, exact: true });
    const canvas = page.locator('canvas.upper-canvas');
    await open(page);
    await button('Next page').click();
    await canvas.waitFor();
    await button('Area highlight').click();
    const box = await canvas.boundingBox();
    await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.25);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.4, { steps: 5 });
    await page.mouse.up();

    await button('Pages').click();
    await button('Organize pages').click();
    assert.equal(await button('Select page 2').getAttribute('aria-pressed'), 'true');
    await button('Rotate clockwise').click();
    await button('Move before').click();
    assert.equal(await button('Select page 1').getAttribute('aria-pressed'), 'true');
    const extracted = await download(page, button('Extract flattened copy'));
    assert.deepEqual(dimensions(extracted), [[300, 400]]);
    const [red, green, blue] = imageColor(extracted, 0, 0.67, 0.3);
    assert.ok(red > green && green > blue && blue < 230, 'the highlight rotates with its page');
    assert.deepEqual(imageColor(extracted, 0, 0.3, 0.3), [255, 255, 255]);

    await button('Done').click();
    assert.equal(await page.getByLabel('Go to page').inputValue(), '1');
    assert.equal(await canvas.getAttribute('width'), '600');
    await button('Export PDF').click();
    const assembled = await download(page, button('Download flattened copy'));
    assert.deepEqual(dimensions(assembled), [[300, 400], sizes[0], sizes[2]]);
    assert.deepEqual(imageColor(assembled, 0, 0.67, 0.3), [red, green, blue]);

    await button('Undo').click();
    await canvas.waitFor();
    assert.equal(await page.getByLabel('Go to page').inputValue(), '2');
    assert.equal(await canvas.getAttribute('width'), '600');
    await button('Undo').click();
    await canvas.waitFor();
    assert.equal(await canvas.getAttribute('width'), '800');
    await button('Export PDF').click();
    const restored = await download(page, button('Download flattened copy'));
    assert.deepEqual(dimensions(restored), sizes);
    assert.ok(imageColor(restored, 1, 0.3, 0.32)
      .every((channel, index) => Math.abs(channel - [red, green, blue][index]) <= 2));

    await button('Redo').click();
    await button('Redo').click();
    await button('Organize pages').click();
    await button('Delete selected').click();
    await button('Select page 2').waitFor();
    assert.equal(await button('Select page 3').count(), 0);
    await button('Undo').click();
    assert.equal(await button('Select page 3').count(), 1);
    await button('Select all').click();
    assert.ok(await button('Delete selected').isDisabled());
    await button('Clear page selection').click();
    await button('Select page 1').click();
    await button('Select page 3').click({ modifiers: ['Shift'] });
    assert.ok(await button('Delete selected').isDisabled());
    await button('Clear page selection').click();
    await button('Select page 1').click();
    await button('Insert blank').click();
    await button('Select page 4').waitFor();
    await page.getByLabel('PDF to insert').setInputFiles({
      name: 'Broken.pdf', mimeType: 'application/pdf', buffer: Buffer.from('invalid PDF'),
    });
    await page.getByRole('region', { name: 'Organize pages' }).getByRole('alert').waitFor();
    assert.equal(await button('Select page 5').count(), 0);
    await button('Insert PDF').click({ trial: true });
    await page.getByLabel('PDF to insert').setInputFiles(await fixture('Import.pdf', [[302, 408]]));
    await button('Select page 5').waitFor();
    await button('Done').click();

    await button('File').click();
    await menu('Rotate').click();
    const originalCopy = await download(page, button('Apply Rotation'));
    assert.deepEqual(dimensions(originalCopy), sizes, 'original-file utility ignores working page changes');
    await button('Export PDF').click();
    const withInsertions = await download(page, button('Download flattened copy'));
    assert.deepEqual(dimensions(withInsertions), [[300, 400], [302, 408], [300, 400], sizes[0], sizes[2]]);

    await button('Organize pages').click();
    await button('Clear page selection').click();
    await button('Select page 4').click();
    await button('Select page 5').click({ modifiers: ['Shift'] });
    await button('Select page 4').dragTo(button('Select page 1'));
    assert.equal(await button('Select page 1').getAttribute('aria-pressed'), 'true');
    assert.equal(await button('Select page 2').getAttribute('aria-pressed'), 'true');
    await button('Done').click();
    await button('Export PDF').click();
    const dragged = await download(page, button('Download flattened copy'));
    assert.deepEqual(dimensions(dragged), [sizes[0], sizes[2], [300, 400], [302, 408], [300, 400]]);
  } finally {
    await browser.close();
  }
});

test('page assembly is reachable on a 375px touch viewport', { timeout: 60_000 }, async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const page = await browser.newPage({ viewport: { width: 375, height: 700 }, isMobile: true, hasTouch: true });
    const button = (name) => page.getByRole('button', { name, exact: true });
    await open(page);
    await button('Pages').tap();
    await button('Organize pages').tap();
    await button('Rotate clockwise').tap();
    await button('Done').tap();
    const canvas = page.locator('canvas.upper-canvas');
    await canvas.waitFor();
    assert.equal(await canvas.getAttribute('width'), '920');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 375);
    await page.locator('input[type=file][accept="application/pdf"]').first()
      .setInputFiles(await fixture('Replacement.pdf', [[300, 400]]));
    await page.getByRole('dialog', { name: 'Open another PDF?' }).waitFor();
    await button('Keep editing').tap();
    assert.equal(await canvas.getAttribute('width'), '920');
  } finally {
    await browser.close();
  }
});
