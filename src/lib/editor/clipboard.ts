import type { Canvas, FabricObject } from 'fabric';
import { commitActiveCanvas, getActiveCanvas } from '@/lib/canvas/canvasRegistry';
import { createImageElement, createTextElement, readImageFile, textFrame } from '@/lib/canvas/elements';
import { deleteSelectedObject, getFabric } from '@/lib/canvas/fabricManager';
import { identifyObject, renewObjectId } from '@/lib/canvas/objectModel';
import { useEditorStore, type ClipboardObject } from '@/store/editorStore';
import { useUIStore } from '@/store/uiStore';

const objectType = 'application/x-cosmicpdf-selection';

function insert(canvas: Canvas, active: FabricObject, objects: FabricObject[]) {
  canvas.discardActiveObject();
  useEditorStore.setState({ activeTool: 'select', pendingPlacement: null });
  canvas.add(...objects);
  active.setCoords();
  canvas.setActiveObject(active);
  canvas.requestRenderAll();
  commitActiveCanvas(canvas);
}

export function copyCanvasObjects(data?: DataTransfer | null, cut = false) {
  const canvas = getActiveCanvas();
  const selected = canvas?.getActiveObjects();
  if (!canvas || !selected?.length || useEditorStore.getState().selectionBusy) return false;
  const ids = new Set(selected.map((object) => identifyObject(object)));
  const objects = (canvas.toObject().objects as ClipboardObject[]).filter((object) => ids.has(object.editorId));
  if (!objects.length) return false;
  const token = crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
  useEditorStore.setState({ objectClipboard: { token, objects } });
  if (data) {
    const text = objects.filter((object) => typeof object.text === 'string').map((object) => object.text).join('\n');
    if (text) data.setData('text/plain', text);
    data.setData(objectType, token);
  }
  if (cut) {
    deleteSelectedObject(canvas);
    commitActiveCanvas(canvas);
  }
  return true;
}

export async function pasteCanvasObjects(inPlace = false) {
  const canvas = getActiveCanvas();
  const { objectClipboard, selectionBusy } = useEditorStore.getState();
  const ui = useUIStore.getState();
  if (!canvas || !objectClipboard || selectionBusy || ui.organizerOpen || ui.viewMode !== 'edit') return false;
  const { util, ActiveSelection } = await getFabric();
  const objects = await util.enlivenObjects<FabricObject>(objectClipboard.objects);
  if (canvas !== getActiveCanvas() || useEditorStore.getState().selectionBusy || useUIStore.getState().viewMode !== 'edit') {
    objects.forEach((object) => object.dispose());
    return false;
  }
  objects.forEach(renewObjectId);
  const active = objects.length === 1 ? objects[0] : new ActiveSelection(objects, { canvas });
  if (!inPlace) {
    const { left, top, width, height } = active.getBoundingRect();
    active.set({ left: active.left + Math.max(-left, Math.min(16, canvas.getWidth() - left - width)),
      top: active.top + Math.max(-top, Math.min(16, canvas.getHeight() - top - height)) });
  }
  insert(canvas, active, objects);
  return true;
}

export function pasteFromClipboard(data: DataTransfer | null, canvas: Canvas, center: { x: number; y: number }) {
  if (!data) return;
  const token = data.getData(objectType);
  if (token && token === useEditorStore.getState().objectClipboard?.token) return pasteCanvasObjects();

  const image = [...data.files].find((file) => /^image\/(png|jpeg|webp|gif|bmp)$/i.test(file.type));
  const text = data.getData('text/plain').replace(/\r\n?/g, '\n');
  if (!image && !text.trim()) return;
  return (async () => {
    if (image && image.size > 20 * 1024 * 1024) throw new Error('Choose a clipboard image smaller than 20 MB.');
    if (!image && text.length > 50_000) throw new Error('Paste up to 50,000 characters at a time.');
    const { textOptions } = useEditorStore.getState();
    let object: FabricObject;
    if (image) {
      const placed = await createImageElement(await readImageFile(image), center.x, center.y,
        Math.min(300, canvas.getWidth() * 0.8), canvas.getHeight() * 0.8);
      placed.set({ originX: 'center', originY: 'center' });
      object = placed;
    } else {
      const { Textbox } = await getFabric();
      const width = Math.min(360, canvas.getWidth() * 0.8);
      const frame = textFrame(center.x - width / 2, center.y, canvas.getWidth(), canvas.getHeight(), width, textOptions.fontSize);
      object = createTextElement(Textbox, text, frame.left, frame.top, textOptions, frame.width);
    }
    if (getActiveCanvas() !== canvas || useEditorStore.getState().selectionBusy || useUIStore.getState().viewMode !== 'edit') {
      object.dispose();
      return false;
    }
    const bounds = object.getBoundingRect();
    object.set({ left: object.left - Math.min(0, bounds.left) - Math.max(0, bounds.left + bounds.width - canvas.getWidth()),
      top: object.top - Math.min(0, bounds.top) - Math.max(0, bounds.top + bounds.height - canvas.getHeight()) });
    identifyObject(object, image ? 'Image' : 'Text');
    insert(canvas, object, [object]);
    return true;
  })();
}
