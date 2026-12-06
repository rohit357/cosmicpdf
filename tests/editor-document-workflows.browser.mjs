// Run against a running app: node --test tests/editor-document-workflows.browser.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { PDFDict, PDFDocument, PDFName, PDFString, StandardFonts, degrees } from 'pdf-lib';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

const resolve = createRequire(import.meta.url).resolve;
const playwright = await import(pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE || 'playwright')).href);
const { chromium } = playwright.default ?? playwright;
const origin = process.env.EDITOR_URL || 'http://127.0.0.1:3000';
const standardFontDataUrl = join(dirname(resolve('pdfjs-dist/package.json')), 'standard_fonts').replaceAll('\\', '/') + '/';

async function fixture() {
  const pdf = await PDFDocument.create();
  const first = pdf.addPage([400, 300]);
  const second = pdf.addPage([500, 360]);
  second.setCropBox(30, 25, 380, 290);
  second.setRotation(degrees(90));
  first.drawText('Review phrase one', { x: 44, y: 180 });
  first.drawText('αβγδ', { x: 44, y: 135, font: await pdf.embedFont(StandardFonts.Symbol) });
  second.drawText('Review phrase two', { x: 60, y: 140, rotate: degrees(25) });
  const ctx = pdf.context;
  first.node.addAnnot(ctx.register(ctx.obj({
    Type: PDFName.of('Annot'), Subtype: PDFName.of('Link'), Rect: [40, 170, 300, 202],
    A: { S: PDFName.of('URI'), URI: PDFString.of('https://example.com') },
  })));
  const form = pdf.getForm();
  form.createTextField('Full name').addToPage(first, { x: 40, y: 90, width: 150, height: 20 });
  form.createCheckBox('Approved').addToPage(first, { x: 215, y: 90 });
  const choice = form.createDropdown('Region');
  choice.setOptions(['North', 'South']);
  choice.addToPage(first, { x: 40, y: 55, width: 150, height: 20 });
  return pdf.save();
}

async function readPDF(bytes, inspect) {
  const task = getDocument({ data: new Uint8Array(bytes), standardFontDataUrl, isEvalSupported: false });
  try { return await inspect(await task.promise); }
  finally { await task.destroy(); }
}

function renderedPixels(bytes, page) {
  const ppm = execFileSync(process.env.PDFTOPPM, ['-cropbox', '-r', '72', '-f', String(page),
    '-l', String(page), '-singlefile', '-'], { input: bytes, maxBuffer: 5 * 1024 * 1024 });
  const header = /^P6\s+(\d+)\s+(\d+)\s+255\n/.exec(ppm.subarray(0, 60).toString('ascii'));
  assert.ok(header);
  return { width: Number(header[1]), height: Number(header[2]), pixels: ppm.subarray(header[0].length) };
}

function countPixels(pixels, match) {
  let count = 0;
  for (let index = 0; index < pixels.length; index += 3) {
    if (match(pixels[index], pixels[index + 1], pixels[index + 2])) count++;
  }
  return count;
}

test('find, review and fill workflows produce inspectable source and native copies', { timeout: 120_000 }, async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
    const button = (name) => page.getByRole('button', { name, exact: true });
    const workflow = async (name) => {
      await button('File').click();
      await page.getByRole('menuitem', { name, exact: true }).click();
      return page.getByRole('dialog', { name });
    };
    const close = (dialog) => dialog.getByRole('button', { name: 'Close', exact: true }).click();
    const download = async (locator) => {
      const [file] = await Promise.all([page.waitForEvent('download'), locator.click()]);
      return readFile(await file.path());
    };
    await page.goto(origin);
    await page.locator('input[type=file]').first().setInputFiles({
      name: 'Review fixture.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await fixture()),
    });
    await page.locator('canvas.upper-canvas').waitFor();

    const find = await workflow('Find in PDF');
    await find.getByLabel('Find text').fill('ΑΒΓΔ');
    await find.getByText('αβγδ', { exact: true }).waitFor();
    await find.getByLabel('Find text').fill('Ｒｅｖｉｅｗ phrase');
    await find.getByText('Review phrase two', { exact: true }).waitFor();
    await find.getByRole('button', { name: 'Highlight run' }).click();
    await find.getByRole('button', { name: 'Go to page 2' }).click();
    await find.getByRole('button', { name: 'Underline run' }).click();
    await close(find);

    const review = await workflow('Review notes');
    await review.getByLabel('New note').fill('Confirm the second page.');
    await review.getByRole('button', { name: 'Add note on page 2' }).click();
    await review.getByRole('button', { name: 'Resolve' }).click();
    await review.getByText('Resolved · Page 2', { exact: true }).waitFor();
    await close(review);

    await button('Export PDF').click();
    await page.getByLabel('Output format').selectOption('source');
    const visual = await download(button('Download source copy'));
    await readPDF(visual, async (document) => {
      const first = await document.getPage(1);
      const second = await document.getPage(2);
      assert.ok((await first.getTextContent()).items.some((item) => item.str === 'Review phrase one'));
      assert.ok((await second.getTextContent()).items.some((item) => item.str === 'Review phrase two'));
      assert.equal(second.rotate, 90);
      assert.deepEqual(second.view, [30, 25, 410, 315]);
      assert.ok((await first.getAnnotations()).some((annotation) => annotation.subtype === 'Link'));
      assert.equal((await second.getAnnotations()).length, 0);
    });

    await button('Export PDF').click();
    await page.getByLabel('Output format').selectOption('native');
    const native = await download(button('Download source copy'));
    if (process.env.PDFTOPPM) {
      for (const bytes of [visual, native]) {
        const first = renderedPixels(bytes, 1);
        const second = renderedPixels(bytes, 2);
        assert.deepEqual([second.width, second.height], [290, 380]);
        assert.ok(countPixels(first.pixels, (r, g, b) => r > 220 && g > 180 && r - b > 45) > 100);
        assert.ok(countPixels(second.pixels, (r, g, b) => b > r + 30 && b > g + 15) > 10);
      }
    }
    const parsed = await PDFDocument.load(native);
    const second = parsed.getPage(1);
    for (const ref of second.node.Annots().asArray()) {
      assert.equal(parsed.context.lookup(ref, PDFDict).get(PDFName.of('P')), second.ref);
    }
    await readPDF(native, async (document) => {
      const first = await (await document.getPage(1)).getAnnotations();
      const second = await (await document.getPage(2)).getAnnotations();
      assert.ok(first.some((annotation) => annotation.subtype === 'Highlight' && annotation.hasAppearance));
      assert.ok(second.some((annotation) => annotation.subtype === 'Underline' && annotation.hasAppearance));
      const quad = second.find((annotation) => annotation.subtype === 'Underline').quadPoints;
      assert.equal(quad.length, 8);
      for (let index = 0; index < quad.length; index += 2) {
        assert.ok(quad[index] >= 30 && quad[index] <= 410);
        assert.ok(quad[index + 1] >= 25 && quad[index + 1] <= 315);
      }
      assert.ok(second.some((annotation) => annotation.subtype === 'Text' && /Resolved: Confirm/.test(
        annotation.contentsObj?.str ?? annotation.contents ?? '')));
    });

    const form = await workflow('Fill form');
    await form.getByLabel('Full name').fill('東京');
    await form.getByRole('button', { name: 'Download filled copy' }).click();
    await form.getByRole('alert').filter({ hasText: 'could not display a field value' }).waitFor();
    await form.getByLabel('Full name').fill('Jordan Example');
    await form.getByLabel('Approved').check();
    await form.getByLabel('Region').selectOption('South');
    const filled = await download(form.getByRole('button', { name: 'Download filled copy' }));
    const result = (await PDFDocument.load(filled)).getForm();
    assert.equal(result.getTextField('Full name').getText(), 'Jordan Example');
    assert.ok(result.getCheckBox('Approved').isChecked());
    assert.deepEqual(result.getDropdown('Region').getSelected(), ['South']);
    await readPDF(filled, async (document) => {
      const widgets = (await (await document.getPage(1)).getAnnotations()).filter((item) => item.subtype === 'Widget');
      assert.ok(widgets.some((widget) => widget.fieldName === 'Full name' && widget.fieldValue === 'Jordan Example' && widget.hasAppearance));
    });
    if (process.env.PDFTOPPM) {
      const blank = renderedPixels(visual, 1);
      const completed = renderedPixels(filled, 1);
      let changed = 0;
      for (let y = 192; y < 208; y++) {
        for (let x = 43; x < 187; x++) {
          const offset = (y * completed.width + x) * 3;
          if (blank.pixels[offset] - completed.pixels[offset] > 60) changed++;
        }
      }
      assert.ok(changed > 20, 'an independent renderer draws text inside the filled widget');
    }
    await close(form);
    const decoration = await workflow('Headers, footers and watermark');
    await decoration.getByLabel('From page').fill('2');
    await decoration.getByLabel('Header').fill('Reviewer copy');
    await decoration.getByLabel('Footer').fill('Internal');
    await decoration.getByLabel('Watermark').fill('DRAFT');
    await decoration.getByLabel('Add page numbers').check();
    await decoration.getByRole('button', { name: 'Apply page overlays' }).click();
    await decoration.waitFor({ state: 'hidden' });
    await button('Objects').click();
    await page.getByRole('button', { name: /Reviewer copy/ }).waitFor();
    await button('Undo').click();
    await page.getByRole('button', { name: /Reviewer copy/ }).waitFor({ state: 'hidden' });
  } finally {
    await browser.close();
  }
});

test('search cancellation and windowed reading on a 100-page document', { timeout: 120_000 }, async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const pdf = await PDFDocument.create();
    for (let index = 0; index < 100; index++) {
      const sheet = pdf.addPage([240, 340]);
      if (index !== 50) sheet.drawText(`Index run ${index + 1}`, { x: 12, y: 300 });
    }
    await page.goto(origin);
    await page.locator('input[type=file]').first().setInputFiles({
      name: 'Long reading.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await pdf.save()),
    });
    await page.locator('canvas.upper-canvas').waitFor();
    await page.keyboard.press('Control+f');
    const find = page.getByRole('dialog', { name: 'Find in PDF' });
    await find.getByRole('button', { name: 'Cancel indexing' }).click();
    await find.getByText(/Indexing canceled/).waitFor();
    await find.getByRole('button', { name: 'Close', exact: true }).click();
    const next = page.getByRole('button', { name: 'Next page', exact: true });
    await page.waitForFunction(() => Number(document.querySelector('[aria-label="Go to page"]')?.max) === 100);
    assert.ok(await next.isEnabled());
    await page.getByRole('button', { name: 'Switch to reading view' }).click();
    const reading = page.locator('[data-reading-scrollport]');
    await reading.getByAltText('Page 1', { exact: true }).waitFor();
    assert.ok(await reading.locator('img').count() < 10);
    const go = page.getByLabel('Go to page');
    await go.fill('99');
    await go.press('Enter');
    await reading.getByAltText('Page 99', { exact: true }).waitFor();
    assert.ok(await reading.locator('img').count() < 10);
    assert.equal(await reading.getByAltText('Page 1', { exact: true }).count(), 0);
  } finally {
    await browser.close();
  }
});

test('image-only pages report no text and signature fields prevent source export', { timeout: 60_000 }, async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.goto(origin);
    const png = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d');
      context.fillStyle = 'white';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.fillStyle = 'black';
      context.fillText('Pixels alone', 20, 35);
      return canvas.toDataURL();
    });
    const pdf = await PDFDocument.create();
    pdf.addPage([300, 150]).drawImage(await pdf.embedPng(png), { x: 0, y: 0, width: 300, height: 150 });
    const context = pdf.context;
    const signature = context.register(context.obj({ FT: PDFName.of('Sig'), T: PDFString.of('Signature') }));
    pdf.catalog.set(PDFName.of('AcroForm'), context.obj({ Fields: [signature] }));
    await page.locator('input[type=file]').first().setInputFiles({
      name: 'Image scan.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await pdf.save()),
    });
    await page.locator('canvas.upper-canvas').waitFor();
    await page.keyboard.press('Control+f');
    const find = page.getByRole('dialog', { name: 'Find in PDF' });
    await find.getByLabel('Find text').fill('Pixels alone');
    await find.getByText('No matching text runs.', { exact: true }).waitFor();
    await find.getByRole('button', { name: 'Close', exact: true }).click();
    await page.getByRole('button', { name: 'Export PDF', exact: true }).click();
    await page.getByText('This PDF contains a digital signature or a signature field.', { exact: true }).waitFor();
    assert.equal(await page.getByLabel('Output format').count(), 0);
    assert.ok(await page.getByRole('button', { name: 'Download flattened copy' }).isEnabled());
  } finally {
    await browser.close();
  }
});

test('XFA preflight blocks interactive copies at 375px while flattened export stays available', { timeout: 60_000 }, async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const page = await browser.newPage({ viewport: { width: 375, height: 760 }, isMobile: true, hasTouch: true });
    const pdf = await PDFDocument.create();
    pdf.addPage([300, 400]);
    const { context, catalog } = pdf;
    const packet = context.register(context.flateStream('<xdp:xdp xmlns:xdp="http://ns.adobe.com/xdp/"/>'));
    catalog.set(PDFName.of('AcroForm'), context.obj({ Fields: [], XFA: packet }));
    await page.goto(origin);
    await page.locator('input[type=file]').first().setInputFiles({
      name: 'XFA fixture.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await pdf.save({ updateFieldAppearances: false })),
    });
    await page.locator('canvas.upper-canvas').waitFor();
    await page.getByRole('button', { name: 'File', exact: true }).tap();
    await page.getByRole('menuitem', { name: 'Fill form', exact: true }).tap();
    const form = page.getByRole('dialog', { name: 'Fill form' });
    await form.getByRole('status').filter({ hasText: 'XFA documents are outside the supported source export format.' }).waitFor();
    assert.equal(await form.getByRole('button', { name: 'Download filled copy' }).count(), 0);
    await form.getByRole('button', { name: 'Close', exact: true }).tap();
    await page.getByRole('button', { name: 'Export PDF', exact: true }).tap();
    await page.getByText('XFA documents are outside the supported source export format.', { exact: true }).waitFor();
    assert.ok(await page.getByRole('button', { name: 'Download flattened copy' }).isEnabled());
  } finally {
    await browser.close();
  }
});
