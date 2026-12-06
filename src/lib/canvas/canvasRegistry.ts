import type { Canvas as FabricCanvas, FabricImage, IText } from 'fabric';
import { useEditorStore } from '@/store/editorStore';
import { useHistoryStore } from '@/store/historyStore';
import { releaseUnusedPageAssets, usePdfStore } from '@/store/pdfStore';
import { describeObject, editObject, identifyObject, type ObjectEdit } from './objectModel';
import { DEFAULT_RENDER_SCALE } from '@/lib/pdf/renderer';
import { getFabric } from './fabricManager';
import { readImageFile } from './elements';

import type { WorkingPage } from '@/types';

let active: { canvas: FabricCanvas; sessionId: number; page: WorkingPage } | undefined;

export function setActiveCanvas(canvas: FabricCanvas) {
  const { sessionId, pages } = usePdfStore.getState();
  const page = pages[useEditorStore.getState().currentPageIndex];
  if (page) {
    active = { canvas, sessionId, page };
    useEditorStore.setState({ canvasPageId: page.id });
  }
}

export function clearActiveCanvas(canvas: FabricCanvas) {
  if (active?.canvas === canvas) {
    active = undefined;
    useEditorStore.setState({ canvasPageId: null });
  }
}

export function getActiveCanvas() {
  const { sessionId, pages } = usePdfStore.getState();
  if (active?.sessionId === sessionId && active.page === pages[useEditorStore.getState().currentPageIndex]) return active.canvas;
  return null;
}

export function finishCanvasTextEditing() {
  const object = getActiveCanvas()?.getActiveObject() as IText | undefined;
  if (object?.isEditing) object.exitEditing();
}

export function editSelectedText() {
  const canvas = getActiveCanvas();
  const object = canvas?.getActiveObject() as IText | undefined;
  if (!object?.isType('IText', 'Text', 'Textbox') || typeof object.enterEditing !== 'function') return;
  object.enterEditing();
  canvas?.renderAll();
}

export function syncCanvasObjects(canvas: FabricCanvas) {
  if (canvas !== getActiveCanvas()) return;
  const selection = canvas.getActiveObject();
  useEditorStore.setState({
    objects: canvas.getObjects().map(describeObject),
    selectedIds: canvas.getActiveObjects().map((object) => identifyObject(object)),
    selectionBounds: selection?.getBoundingRect() ?? null,
  });
}

export function commitCanvasEdit(canvas: FabricCanvas, sessionId: number, pageIndex: number) {
  const document = usePdfStore.getState();
  if (document.sessionId !== sessionId || useEditorStore.getState().currentPageIndex !== pageIndex ||
      canvas !== getActiveCanvas()) return;

  syncCanvasObjects(canvas);
  const pageId = document.pages[pageIndex].id;
  const before = document.canvasStates[pageId];
  const after = canvas.size() > 0 ? JSON.stringify({ objects: canvas.toObject().objects }) : undefined;
  if (before === after) return;

  document.updateCanvasState(pageId, after);
  useHistoryStore.getState().recordEdit({ kind: 'overlay', pageId, before, after });
  releaseUnusedPageAssets();
}

export function commitActiveCanvas(canvas: FabricCanvas) {
  if (active?.canvas === canvas) commitCanvasEdit(canvas, active.sessionId, useEditorStore.getState().currentPageIndex);
}

export function editSelection(edit: ObjectEdit) {
  const canvas = getActiveCanvas();
  if (!canvas) return;
  finishCanvasTextEditing();
  canvas.getActiveObjects().forEach((object) => editObject(object, edit));
  const selection = canvas.getActiveObject();
  selection?.set('dirty', true);
  selection?.setCoords();
  canvas.requestRenderAll();
  commitActiveCanvas(canvas);
}

export function selectObject(id: string) {
  const canvas = getActiveCanvas();
  const object = canvas?.getObjects().find((item) => identifyObject(item) === id);
  if (!canvas || !object) return;
  finishCanvasTextEditing();
  canvas.setActiveObject(object);
  canvas.requestRenderAll();
}

export function nudgeSelection(canvas: FabricCanvas, dx: number, dy: number) {
  const selection = canvas.getActiveObject();
  if (!selection) return;
  const center = selection.getCenterPoint();
  selection.setXY(center.setXY(center.x + dx * DEFAULT_RENDER_SCALE, center.y + dy * DEFAULT_RENDER_SCALE), 'center', 'center');
  selection.setCoords();
  canvas.requestRenderAll();
  commitActiveCanvas(canvas);
}

export function stackSelection(direction: 'front' | 'back' | 'forward' | 'backward') {
  const canvas = getActiveCanvas();
  if (!canvas) return;
  const selected = new Set(canvas.getActiveObjects());
  const ordered = canvas.getObjects().filter((object) => selected.has(object));
  if (direction === 'front') ordered.forEach((object) => canvas.bringObjectToFront(object));
  else if (direction === 'back') ordered.reverse().forEach((object) => canvas.sendObjectToBack(object));
  else {
    const forward = direction === 'forward';
    if (forward) ordered.reverse();
    ordered.forEach((object) => {
      const stack = canvas.getObjects();
      const neighbor = stack[stack.indexOf(object) + (forward ? 1 : -1)];
      if (!neighbor || selected.has(neighbor)) return;
      if (forward) canvas.bringObjectForward(object);
      else canvas.sendObjectBackwards(object);
    });
  }
  canvas.requestRenderAll();
  commitActiveCanvas(canvas);
}

export function transformSelectedImage(transform: 'flip-x' | 'flip-y' | 'clockwise' | 'counterclockwise') {
  const canvas = getActiveCanvas();
  const image = canvas?.getActiveObject();
  if (!canvas || !image?.isType('Image')) return;
  if (transform === 'flip-x') image.set('flipX', !image.flipX);
  else if (transform === 'flip-y') image.set('flipY', !image.flipY);
  else {
    const center = image.getCenterPoint();
    image.set('angle', (image.angle + (transform === 'clockwise' ? 90 : 270)) % 360);
    image.setXY(center, 'center', 'center');
  }
  image.setCoords();
  canvas.requestRenderAll();
  commitActiveCanvas(canvas);
}

export async function replaceSelectedImage(file: File) {
  const canvas = getActiveCanvas();
  const image = canvas?.getActiveObject() as FabricImage | undefined;
  if (!canvas || !image?.isType('Image') || describeObject(image, 0).kind !== 'Image') return;
  if (!/^image\/(png|jpeg|webp|gif|bmp)$/i.test(file.type)) throw new Error('Choose a PNG, JPEG, WebP, GIF or BMP image.');
  if (file.size > 100 * 1024 * 1024) throw new Error('Choose an image smaller than 100 MB.');
  const { util } = await getFabric();
  const replacement = await util.loadImage(await readImageFile(file));
  if (canvas !== getActiveCanvas() || canvas.getActiveObject() !== image) return;
  const center = image.getCenterPoint();
  const { aspectLocked } = describeObject(image, 0);
  const xScale = image.width * image.scaleX / replacement.naturalWidth;
  const yScale = image.height * image.scaleY / replacement.naturalHeight;
  image.setElement(replacement);
  const fit = Math.min(xScale, yScale);
  image.set({ cropX: 0, cropY: 0, scaleX: aspectLocked ? fit : xScale, scaleY: aspectLocked ? fit : yScale, dirty: true });
  image.setXY(center, 'center', 'center');
  image.setCoords();
  canvas.requestRenderAll();
  commitActiveCanvas(canvas);
}

export async function alignSelection(edge: 'left' | 'right' | 'top' | 'bottom' | 'horizontal center' | 'vertical center') {
  const canvas = getActiveCanvas();
  const selection = canvas?.getActiveObject();
  const objects = canvas?.getActiveObjects();
  if (!canvas || !selection || !objects || objects.length < 2) return;
  const { ActiveSelection } = await getFabric();
  if (canvas !== getActiveCanvas() || selection !== canvas.getActiveObject()) return;
  const bounds = selection.getBoundingRect();
  canvas.discardActiveObject();
  objects.forEach((object) => {
    const rect = object.getBoundingRect();
    const center = object.getCenterPoint();
    const dx = edge === 'left' ? bounds.left - rect.left : edge === 'right'
      ? bounds.left + bounds.width - rect.left - rect.width : edge === 'horizontal center'
        ? bounds.left + bounds.width / 2 - rect.left - rect.width / 2 : 0;
    const dy = edge === 'top' ? bounds.top - rect.top : edge === 'bottom'
      ? bounds.top + bounds.height - rect.top - rect.height : edge === 'vertical center'
        ? bounds.top + bounds.height / 2 - rect.top - rect.height / 2 : 0;
    object.setXY(center.setXY(center.x + dx, center.y + dy), 'center', 'center');
    object.setCoords();
  });
  canvas.setActiveObject(new ActiveSelection(objects, { canvas }));
  canvas.requestRenderAll();
  commitActiveCanvas(canvas);
}
