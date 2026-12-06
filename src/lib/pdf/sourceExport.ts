import { degrees, PDFDict, PDFDocument, PDFName } from 'pdf-lib';
import { DEFAULT_RENDER_SCALE } from './renderer';
import { compositePage } from '@/lib/canvas/composite';
import type { WorkingPage } from '@/types';

export type SourcePlacement = {
  x: number;
  y: number;
  rotation: number;
  width: number;
  height: number;
};

export async function loadSourceDocument(bytes: Uint8Array, pages: readonly WorkingPage[]) {
  const document = await PDFDocument.load(bytes, { updateMetadata: false });
  if (document.getPageCount() !== pages.length) throw new Error('The working page sequence differs from the original.');
  const entries = document.context.enumerateIndirectObjects();
  const signatures = document.catalog.has(PDFName.of('Perms')) || entries.some(([, object]) =>
    object instanceof PDFDict && (object.has(PDFName.of('ByteRange')) || object.get(PDFName.of('FT')) === PDFName.of('Sig')));
  if (signatures) throw new Error('This PDF contains a digital signature or a signature field.');
  const form = document.catalog.lookupMaybe(PDFName.of('AcroForm'), PDFDict);
  if (form?.has(PDFName.of('XFA'))) throw new Error('XFA documents are outside the supported source export format.');

  const placements = document.getPages().map((page, index): SourcePlacement => {
    const crop = page.getCropBox();
    const media = page.getMediaBox();
    const rotation = ((page.getRotation().angle % 360) + 360) % 360;
    if (crop.x < media.x || crop.y < media.y || crop.x + crop.width > media.x + media.width ||
        crop.y + crop.height > media.y + media.height || rotation % 90 !== 0) {
      throw new Error('The PDF has an unsupported page box or rotation.');
    }
    const sideways = rotation === 90 || rotation === 270;
    const width = sideways ? crop.height : crop.width;
    const height = sideways ? crop.width : crop.height;
    const rendered = pages[index];
    const unit = page.node.get(PDFName.of('UserUnit'));
    if ((unit && unit.toString() !== '1') || Math.abs(rendered.width / DEFAULT_RENDER_SCALE - width) > 0.01 ||
        Math.abs(rendered.height / DEFAULT_RENDER_SCALE - height) > 0.01) {
      throw new Error('The PDF uses unsupported page units or dimensions.');
    }
    return {
      x: crop.x + (rotation === 90 || rotation === 180 ? crop.width : 0),
      y: crop.y + (rotation === 180 || rotation === 270 ? crop.height : 0),
      rotation, width, height,
    };
  });
  return { document, placements };
}

export async function exportSourcePDF(
  bytes: Uint8Array,
  pages: readonly WorkingPage[],
  states: Readonly<Record<string, string>>,
  signal: AbortSignal,
  options: { native?: boolean; fields?: Readonly<Record<string, string | boolean>> } = {},
) {
  const { document, placements } = await loadSourceDocument(bytes, pages);

  if (options.fields && Object.keys(options.fields).length) {
    const { fillDocumentFields } = await import('./formFields');
    fillDocumentFields(document, options.fields);
  }

  for (const [index, page] of pages.entries()) {
    signal.throwIfAborted();
    const json = states[page.id];
    if (!json) continue;
    const placement = placements[index];
    const output = document.getPage(index);
    let overlay = json;
    if (options.native) {
      const { writeReviewAnnotations } = await import('./nativeReview');
      overlay = await writeReviewAnnotations(document, output, placement, json);
    }
    if (!overlay) continue;
    const url = await compositePage(page, overlay, { transparent: true });
    try {
      const response = await fetch(url, { signal });
      if (!response.ok) throw new Error('Could not read the transparent page overlay.');
      const image = await document.embedPng(await response.arrayBuffer());
      output.drawImage(image, { ...placement, rotate: degrees(placement.rotation) });
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  signal.throwIfAborted();
  return document.save({ updateFieldAppearances: false });
}
