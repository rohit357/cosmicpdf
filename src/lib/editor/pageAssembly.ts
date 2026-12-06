import { getFabric } from '@/lib/canvas/fabricManager';
import { createWorkingPage, releaseUnusedPageAssets, revokePageURLs, usePdfStore } from '@/store/pdfStore';
import { useHistoryStore } from '@/store/historyStore';
import { renderPDFProgressive } from '@/lib/pdf/renderer';
import type { PageRevision, WorkingPage } from '@/types';

export function capturePageRevision(activeIndex: number): PageRevision | null {
  const { pages, canvasStates, sourcePageCount, sourcePages } = usePdfStore.getState();
  if (!sourcePageCount || sourcePages.length !== sourcePageCount || !pages[activeIndex]) return null;
  return { pages, canvasStates, activePageId: pages[activeIndex].id };
}

export function commitPageRevision(sessionId: number, before: PageRevision, after: PageRevision) {
  const current = usePdfStore.getState();
  if (current.sessionId !== sessionId || current.pages !== before.pages || current.canvasStates !== before.canvasStates) return false;
  current.applyPageRevision(after);
  useHistoryStore.getState().recordEdit({ kind: 'assembly', before, after });
  releaseUnusedPageAssets();
  return true;
}

export function movePages(revision: PageRevision, ids: ReadonlySet<string>, target: string, after: boolean) {
  if (ids.has(target)) return revision;
  const moving = revision.pages.filter((page) => ids.has(page.id));
  const pages = revision.pages.filter((page) => !ids.has(page.id));
  const destination = pages.findIndex((page) => page.id === target);
  if (destination < 0 || !moving.length) return revision;
  pages.splice(destination + Number(after), 0, ...moving);
  if (pages.every((page, index) => page === revision.pages[index])) return revision;
  return { ...revision, pages };
}

export function deleteWorkingPages(revision: PageRevision, ids: ReadonlySet<string>) {
  const pages = revision.pages.filter((page) => !ids.has(page.id));
  if (pages.length === revision.pages.length || pages.length === 0) return revision;
  const canvasStates = { ...revision.canvasStates };
  for (const id of ids) delete canvasStates[id];
  const activeIndex = revision.pages.findIndex((page) => page.id === revision.activePageId);
  const activePageId = ids.has(revision.activePageId)
    ? pages[Math.min(activeIndex, pages.length - 1)].id : revision.activePageId;
  return { pages, canvasStates, activePageId };
}

export function insertWorkingPages(revision: PageRevision, inserted: WorkingPage[], afterId: string) {
  const index = revision.pages.findIndex((page) => page.id === afterId);
  if (index < 0 || !inserted.length) return revision;
  const pages = [...revision.pages];
  pages.splice(index + 1, 0, ...inserted);
  return { ...revision, pages };
}

function pngURL(canvas: HTMLCanvasElement): Promise<string> {
  return new Promise((resolve, reject) => canvas.toBlob((blob) => {
    if (blob) resolve(URL.createObjectURL(blob));
    else reject(new Error('Could not create the page preview.'));
  }, 'image/png'));
}

async function rotateImage(url: string, clockwise: boolean) {
  const image = new Image();
  image.src = url;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalHeight;
  canvas.height = image.naturalWidth;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not prepare a rotated page.');
  context.translate(clockwise ? canvas.width : 0, clockwise ? 0 : canvas.height);
  context.rotate(clockwise ? Math.PI / 2 : -Math.PI / 2);
  context.drawImage(image, 0, 0);
  return pngURL(canvas);
}

async function rotateOverlays(page: WorkingPage, json: string, clockwise: boolean) {
  const { StaticCanvas, Point } = await getFabric();
  const canvas = new StaticCanvas(undefined, { renderOnAddRemove: false });
  try {
    await canvas.loadFromJSON(json);
    for (const object of canvas.getObjects()) {
      const { x, y } = object.getCenterPoint();
      object.set('angle', (object.angle + (clockwise ? 90 : 270) + 360) % 360);
      object.setXY(clockwise ? new Point(page.height - y, x) : new Point(y, page.width - x), 'center', 'center');
    }
    return JSON.stringify({ objects: canvas.toObject().objects });
  } finally {
    await canvas.dispose();
  }
}

export async function rotateWorkingPages(
  revision: PageRevision,
  ids: ReadonlySet<string>,
  clockwise: boolean,
  signal: AbortSignal,
  created: WorkingPage[],
): Promise<PageRevision> {
  const pages: WorkingPage[] = [];
  const canvasStates = { ...revision.canvasStates };
  for (const page of revision.pages) {
    signal.throwIfAborted();
    if (!ids.has(page.id)) {
      pages.push(page);
      continue;
    }
    const json = canvasStates[page.id];
    if (json) canvasStates[page.id] = await rotateOverlays(page, json, clockwise);
    const imageDataUrl = await rotateImage(page.imageDataUrl, clockwise);
    try {
      signal.throwIfAborted();
      const thumbnailDataUrl = await rotateImage(page.thumbnailDataUrl, clockwise);
      const rotated = { ...page, workingTurns: ((page.workingTurns ?? 0) + (clockwise ? 1 : 3)) % 4,
        width: page.height, height: page.width, imageDataUrl, thumbnailDataUrl };
      created.push(rotated);
      pages.push(rotated);
    } catch (error) {
      URL.revokeObjectURL(imageDataUrl);
      throw error;
    }
  }
  return { ...revision, pages, canvasStates };
}

export async function createBlankPage(reference: WorkingPage) {
  const canvas = document.createElement('canvas');
  canvas.width = reference.width;
  canvas.height = reference.height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not prepare a blank page.');
  context.fillStyle = 'white';
  context.fillRect(0, 0, canvas.width, canvas.height);
  const imageDataUrl = await pngURL(canvas);
  const thumbnail = document.createElement('canvas');
  thumbnail.width = 1;
  thumbnail.height = 1;
  const thumbnailContext = thumbnail.getContext('2d');
  if (!thumbnailContext) {
    URL.revokeObjectURL(imageDataUrl);
    throw new Error('Could not prepare a blank page preview.');
  }
  thumbnailContext.fillStyle = 'white';
  thumbnailContext.fillRect(0, 0, 1, 1);
  return createWorkingPage({
    pageIndex: 0,
    width: reference.width,
    height: reference.height,
    imageDataUrl,
    thumbnailDataUrl: thumbnail.toDataURL('image/png'),
  });
}

export async function importWorkingPages(file: File, signal: AbortSignal, created: WorkingPage[]) {
  if ((file.type && file.type !== 'application/pdf') || file.size > 100 * 1024 * 1024) {
    throw new Error('Choose a PDF file up to 100 MB.');
  }
  await renderPDFProgressive(await file.arrayBuffer(), {
    signal,
    onPage: (page) => { created.push(createWorkingPage(page)); },
  });
}

export function discardCreatedPages(pages: WorkingPage[]) {
  revokePageURLs(pages);
}
