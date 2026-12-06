import { getActiveCanvas, commitActiveCanvas } from '@/lib/canvas/canvasRegistry';
import { getFabric } from '@/lib/canvas/fabricManager';
import { identifyObject } from '@/lib/canvas/objectModel';
import { getReviewData, type ReviewData } from '@/lib/pdf/nativeReview';
import type { TextRun } from '@/lib/pdf/textIndex';
import type { WorkingPage } from '@/types';

function placeObject(canvas: NonNullable<ReturnType<typeof getActiveCanvas>>, object: import('fabric').FabricObject, data: ReviewData) {
  Object.assign(object, { editorReview: data });
  identifyObject(object, data.kind === 'Highlight' ? 'Area highlight' : 'Shape');
  canvas.add(object);
  canvas.setActiveObject(object);
  canvas.requestRenderAll();
  commitActiveCanvas(canvas);
}

export async function markTextRun(run: TextRun, page: WorkingPage, original: WorkingPage, kind: 'Highlight' | 'Underline') {
  const canvas = getActiveCanvas();
  if (!canvas || !run.canMark) return false;
  const { Rect, Group } = await getFabric();
  if (getActiveCanvas() !== canvas) return false;

  const turns = page.workingTurns ?? 0;
  const { centerX: x, centerY: y, width, height } = run;
  const point = turns === 1 ? [original.height - y, x]
    : turns === 2 ? [original.width - x, original.height - y]
    : turns === 3 ? [y, original.width - x] : [x, y];
  const position = {
    left: point[0], top: point[1], originX: 'center' as const, originY: 'center' as const,
    angle: run.angle + turns * 90, strokeWidth: 0,
  };
  const object = kind === 'Highlight'
    ? new Rect({ ...position, width, height, fill: '#FBBF24', opacity: 0.36 })
    : new Group([
      new Rect({ width, height, originX: 'center', originY: 'center', fill: 'transparent', strokeWidth: 0 }),
      new Rect({ width, height: 2, left: 0, top: height / 2 - 1, originX: 'center', originY: 'center', fill: '#15599B', strokeWidth: 0 }),
    ], position);
  placeObject(canvas, object, { kind, text: run.text });
  return true;
}

export async function addReviewNote(text: string) {
  const canvas = getActiveCanvas();
  if (!canvas) return false;
  const { Rect } = await getFabric();
  if (getActiveCanvas() !== canvas) return false;
  const center = canvas.getVpCenter();
  const element = canvas.lowerCanvasEl.getBoundingClientRect();
  const scrollport = canvas.lowerCanvasEl.closest('[data-editor-viewport]')?.getBoundingClientRect();
  if (scrollport && element.width && element.height) {
    const x = (Math.max(element.left, scrollport.left) + Math.min(element.right, scrollport.right)) / 2;
    const y = (Math.max(element.top, scrollport.top) + Math.min(element.bottom, scrollport.bottom)) / 2;
    center.setXY((x - element.left) * canvas.getWidth() / element.width, (y - element.top) * canvas.getHeight() / element.height);
  }
  const marker = new Rect({
    left: center.x, top: center.y, width: 26, height: 26,
    strokeWidth: 0, fill: '#2B61AB', rx: 4, ry: 4, originX: 'center', originY: 'center',
  });
  placeObject(canvas, marker, { kind: 'Text', text, resolved: false });
  return true;
}

export function setNoteResolved(id: string, resolved: boolean) {
  const canvas = getActiveCanvas();
  const object = canvas?.getObjects().find((object) => identifyObject(object) === id);
  const data = getReviewData(object);
  if (!canvas || !object || data?.kind !== 'Text') return false;
  Object.assign(object, { editorReview: { ...data, resolved } });
  object.set('opacity', resolved ? 0.45 : 1);
  canvas.requestRenderAll();
  commitActiveCanvas(canvas);
  return true;
}
