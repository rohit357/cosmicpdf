'use client';

import { useEffect, useLayoutEffect, useRef, useState, useCallback } from 'react';
import { useEditorStore } from '@/store/editorStore';
import { usePdfStore } from '@/store/pdfStore';
import { clearActiveCanvas, commitCanvasEdit, finishCanvasTextEditing, getActiveCanvas, nudgeSelection, setActiveCanvas, syncCanvasObjects } from '@/lib/canvas/canvasRegistry';
import { describeObject, identifyObject } from '@/lib/canvas/objectModel';
import { useToastStore } from '@/components/ui/ToastProvider';
import { useUIStore } from '@/store/uiStore';
import { createHighlight, createImageElement, createRedactBox, createShape, createTextElement, textFrame } from '@/lib/canvas/elements';
import type { ShapeOptions } from '@/types';
import { deleteSelectedObject, eraseObjectAt } from '@/lib/canvas/fabricManager';
import type { Canvas as FabricCanvas, IText, Textbox } from 'fabric';
import { copyCanvasObjects, pasteFromClipboard } from '@/lib/editor/clipboard';

interface CanvasEditorProps {
  canvasRef: React.MutableRefObject<FabricCanvas | null>;
  restoreIds: React.RefObject<readonly string[]>;
}

// Tools that use interactive drag-to-draw
const DRAG_DRAW_TOOLS = ['rectangle', 'circle', 'ellipse', 'line', 'arrow', 'highlight', 'redact'];
// Tools that place on single click
const CLICK_PLACE_TOOLS = ['text', 'redact'];

type DragState = {
  id: number;
  origin: { x: number; y: number };
  latest: { x: number; y: number };
  shape?: import('fabric').FabricObject;
  constrain: boolean;
  finished: boolean;
};

export default function CanvasEditor({ canvasRef, restoreIds }: CanvasEditorProps) {
  const canvasElRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const textInputHost = useRef<HTMLDivElement>(null);
  const textConstructor = useRef<typeof Textbox | null>(null);
  const textDraft = useRef<Textbox | null>(null);
  const textGesture = useRef<{ id: number; origin: { x: number; y: number }; canceled: boolean } | null>(null);
  const textFrameToPlace = useRef<{ left: number; top: number; width: number } | null>(null);
  const [textPreview, setTextPreview] = useState<{ left: number; top: number; width: number } | null>(null);
  const pageFrameRef = useRef<HTMLDivElement>(null);
  const centerRef = useRef({ x: 0.5, y: 0.5 });
  const panPointer = useRef<{ id: number; x: number; y: number } | null>(null);
  const [isReady, setIsReady] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);

  // Drag-to-draw state
  const dragRef = useRef<DragState | null>(null);
  const [placementPoint, setPlacementPoint] = useState<{ x: number; y: number } | null>(null);
  const placingRef = useRef(false);
  const inkPointer = useRef<number | null>(null);

  const placingClick = useRef(false);

  // Pinch-zoom state: active touch pointers on the scroll container and the
  // pinch baseline (finger distance + zoom) captured when the 2nd finger lands.
  const pinchPointers = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchBaseline = useRef<{ distance: number; zoom: number; x: number; y: number } | null>(null);

  // Double-tap detection (touch): last tap time + position.
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null);

  const currentPageIndex = useEditorStore((s) => s.currentPageIndex);
  const activeTool = useEditorStore((s) => s.activeTool);
  const zoom = useEditorStore((s) => s.zoom);
  const setZoom = useEditorStore((s) => s.setZoom);
  const fitMode = useEditorStore((s) => s.fitMode);
  const setActiveTool = useEditorStore((s) => s.setActiveTool);
  const pending = useEditorStore((s) => s.pendingPlacement);
  const addToast = useToastStore((s) => s.addToast);
  const drawingOptions = useEditorStore((s) => s.drawingOptions);
  const textOptions = useEditorStore((s) => s.textOptions);
  const shapeOptions = useEditorStore((s) => s.shapeOptions);
  const highlightOptions = useEditorStore((s) => s.highlightOptions);

  const pages = usePdfStore((s) => s.pages);
  const sessionId = usePdfStore((s) => s.sessionId);

  const currentPage = pages[currentPageIndex];

  const rememberCenter = useCallback(() => {
    const viewport = containerRef.current;
    const frame = pageFrameRef.current;
    if (!viewport || !frame?.offsetWidth || !frame.offsetHeight) return;
    centerRef.current = {
      x: (viewport.scrollLeft + viewport.clientWidth / 2 - frame.offsetLeft) / frame.offsetWidth,
      y: (viewport.scrollTop + viewport.clientHeight / 2 - frame.offsetTop) / frame.offsetHeight,
    };
  }, []);

  useLayoutEffect(() => {
    const viewport = containerRef.current;
    const frame = pageFrameRef.current;
    if (!viewport || !frame || !currentPage) return;

    const fitOrCenter = () => {
      if (!viewport.clientWidth || !viewport.clientHeight) return;
      const text = getActiveCanvas()?.getActiveObject() as IText | undefined;
      if (viewport.closest('[data-editor-keyboard]') && text?.isEditing) {
        // Keep document zoom while the keyboard reduces the visible area.
        const bounds = text.getBoundingRect();
        const top = frame.offsetTop + bounds.top * zoom;
        const bottom = top + bounds.height * zoom;
        if (bottom > viewport.scrollTop + viewport.clientHeight - 8) {
          viewport.scrollTop = Math.max(0, Math.min(top, bottom - viewport.clientHeight + 8));
        } else if (top < viewport.scrollTop) {
          viewport.scrollTop = Math.max(0, top - 8);
        }
        return;
      }
      if (fitMode) {
        const margin = parseFloat(getComputedStyle(viewport).getPropertyValue('--editor-page-margin')) || 0;
        const widthScale = (viewport.clientWidth - 2 * margin) / currentPage.width;
        const heightScale = (viewport.clientHeight - 2 * margin) / currentPage.height;
        const target = fitMode === 'page' ? Math.min(widthScale, heightScale) : widthScale;
        const nextZoom = Math.min(3, Math.max(0.01, target));
        if (nextZoom !== useEditorStore.getState().zoom) useEditorStore.setState({ zoom: nextZoom });
        return;
      }

      const center = centerRef.current;
      viewport.scrollLeft = frame.offsetLeft + frame.offsetWidth * center.x - viewport.clientWidth / 2;
      viewport.scrollTop = frame.offsetTop + frame.offsetHeight * center.y - viewport.clientHeight / 2;
    };

    fitOrCenter();
    const observer = new ResizeObserver(fitOrCenter);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [currentPage, fitMode, zoom]);

  // Helper: get canvas-local coordinates from a pointer/mouse event.
  // Divides by zoom because the page wrapper is CSS-scaled; clientX/Y are in
  // screen space, fabric objects live in unscaled canvas space.
  const getCanvasCoords = useCallback(
    (e: { clientX: number; clientY: number }) => {
      const rect = canvasElRef.current!.parentElement!.getBoundingClientRect();
      return {
        x: (e.clientX - rect.left) / zoom,
        y: (e.clientY - rect.top) / zoom,
      };
    },
    [zoom]
  );

  const saveState = useCallback(() => {
    if (canvasRef.current) commitCanvasEdit(canvasRef.current, sessionId, currentPageIndex);
  }, [canvasRef, sessionId, currentPageIndex]);

  const isCurrentCanvas = useCallback((canvas: FabricCanvas) =>
    getActiveCanvas() === canvas && usePdfStore.getState().sessionId === sessionId &&
    useEditorStore.getState().currentPageIndex === currentPageIndex,
  [sessionId, currentPageIndex]);

  // Helper: switch to select mode (pro behavior)
  const switchToSelect = useCallback(() => {
    setActiveTool('select');
    if (!canvasRef.current) return;
    const canvas = canvasRef.current;
    canvas.selection = true;
    canvas.forEachObject((obj) => {
      obj.selectable = true;
      obj.evented = true;
    });
  }, [setActiveTool, canvasRef]);

  // The route keys this host by page and history restore, so an async load
  // always owns its own element and cannot overwrite a newer page.
  useEffect(() => {
    if (!currentPage) return;

    let mounted = true;
    let canvas: FabricCanvas | undefined;
    useEditorStore.setState({ objects: [], selectedIds: [], selectionBounds: null, selectionBusy: false });

    const init = async () => {
      const { getFabric, initCanvas, setCanvasBackground, loadCanvasJSON } = await import('@/lib/canvas/fabricManager');
      if (!mounted || !canvasElRef.current) return;

      canvas = await initCanvas(canvasElRef.current, currentPage.width, currentPage.height);
      if (!mounted) {
        await canvas.dispose();
        return;
      }

      const savedState = usePdfStore.getState().canvasStates[currentPage.id];
      if (savedState) await loadCanvasJSON(canvas, savedState);
      if (!mounted) return;
      await setCanvasBackground(canvas, currentPage.imageDataUrl, currentPage.width, currentPage.height);
      if (!mounted) return;

      const { IText: TextClass, Textbox: BoxClass } = await getFabric();
      if (!mounted) return;
      textConstructor.current = BoxClass;
      canvasRef.current = canvas;
      setActiveCanvas(canvas);
      const readyCanvas = canvas;
      const attachTextInput = (object: import('fabric').FabricObject) => {
        if (object instanceof TextClass) object.hiddenTextareaContainer = textInputHost.current;
      };
      readyCanvas.getObjects().forEach(attachTextInput);
      readyCanvas.on('object:added', ({ target }) => attachTextInput(target));
      const syncSelection = () => syncCanvasObjects(readyCanvas);
      readyCanvas.on('selection:created', syncSelection);
      readyCanvas.on('mouse:down', () => {
        if (document.activeElement instanceof HTMLButtonElement) {
          document.getElementById('editor-document')?.focus({ preventScroll: true });
        }
      });
      readyCanvas.on('selection:updated', syncSelection);
      readyCanvas.on('selection:cleared', syncSelection);
      readyCanvas.on('before:transform', ({ transform }) => {
        useEditorStore.setState({ selectionBusy: true });
        readyCanvas.uniformScaling = describeObject(transform.target, 0).aspectLocked ?? true;
      });
      readyCanvas.on('mouse:up', () => {
        readyCanvas.uniformScaling = true;
        if (useEditorStore.getState().selectionBusy && !(readyCanvas.getActiveObject() as { isEditing?: boolean } | undefined)?.isEditing) {
          useEditorStore.setState({ selectionBusy: false });
        }
      });
      readyCanvas.on('object:modified', saveState);
      readyCanvas.on('path:created', ({ path }) => {
        identifyObject(path, 'Ink');
        saveState();
      });
      readyCanvas.on('text:editing:entered', () => useEditorStore.setState({ selectionBusy: true }));
      readyCanvas.on('text:editing:exited', ({ target }) => {
        useEditorStore.setState({ selectionBusy: false });
        if (target === textDraft.current) {
          textDraft.current = null;
          if (!target.text.trim()) readyCanvas.remove(target);
        }
        saveState();
      });
      const ids = restoreIds.current;
      restoreIds.current = [];
      const restore = readyCanvas.getObjects().filter((object) => ids.includes(identifyObject(object)));
      if (restore.length > 1) {
        const { ActiveSelection } = await getFabric();
        if (!mounted) return;
        readyCanvas.setActiveObject(new ActiveSelection(restore, { canvas: readyCanvas }));
      } else if (restore.length === 1) {
        readyCanvas.setActiveObject(restore[0]);
      }
      syncSelection();
      readyCanvas.renderAll();
      setIsReady(true);
    };

    void init().catch((error) => {
      if (mounted) {
        console.error('Could not initialize page canvas:', error);
        setLoadFailed(true);
      }
    });

    return () => {
      mounted = false;
      if (canvas && canvasRef.current === canvas) canvasRef.current = null;
      if (canvas) clearActiveCanvas(canvas);
      if (canvas) void canvas.dispose();
    };
  }, [currentPage, currentPageIndex, canvasRef, saveState, restoreIds]);

  // Handle tool changes (freehand drawing/eraser mode)
  useEffect(() => {
    if (!canvasRef.current) return;

    const canvas = canvasRef.current;

    const handleToolChange = async () => {
      const { enableDrawingMode, disableDrawingMode } = await import(
        '@/lib/canvas/fabricManager'
      );

      if (!isCurrentCanvas(canvas) || useEditorStore.getState().activeTool !== activeTool) return;

      if (activeTool === 'pen') {
        await enableDrawingMode(
          canvas,
          drawingOptions.color,
          drawingOptions.width,
          drawingOptions.brushType,
          drawingOptions.opacity
        );
      } else {
        disableDrawingMode(canvas);
      }

      // For drag-draw tools, click-place tools, and eraser, disable fabric selection
      // so clicks don't accidentally select existing objects while placing new ones
      if (
        DRAG_DRAW_TOOLS.includes(activeTool) ||
        CLICK_PLACE_TOOLS.includes(activeTool) ||
        activeTool === 'eraser' || activeTool === 'pen'
      ) {
        // Drop any existing selection: its handles disappear with
        // selectable=false, but fabric would still report an active object —
        // leaving the mobile selection bar acting on something invisible.
        canvas.discardActiveObject();
        canvas.selection = false;
        canvas.forEachObject((obj) => {
          obj.selectable = false;
          obj.evented = false;
        });
      } else if (activeTool === 'select') {
        canvas.selection = true;
        canvas.forEachObject((obj) => {
          obj.selectable = true;
          obj.evented = true;
        });
      }
    };

    handleToolChange();
  }, [activeTool, drawingOptions, isReady, canvasRef, isCurrentCanvas]);

  // =============================================
  // CLICK-TO-PLACE handler (text, highlight, redact)
  // Pro behavior: place ONE object → auto-switch to select
  // =============================================
  const handleClickPlace = useCallback(
    async (event: { clientX: number; clientY: number }, frame?: { left: number; top: number; width: number }) => {
      if (!canvasRef.current) return;

      // Prevent double-placing — one-shot per tool activation
      if (placingClick.current || useEditorStore.getState().activeTool !== activeTool) return;

      const canvas = canvasRef.current;
      const { x, y } = getCanvasCoords(event);

      let placedObj: import('fabric').FabricObject | null = null;

      switch (activeTool) {
        case 'text': {
          // Create and focus synchronously in the completed click or Enter event.
          const TextClass = textConstructor.current;
          if (!TextClass) return;
          const box = frame ?? textFrame(x, y, canvas.getWidth(), canvas.getHeight(), undefined, textOptions.fontSize);
          const textEl = createTextElement(TextClass, '', box.left, box.top, textOptions, box.width);
          if (!isCurrentCanvas(canvas)) return;
          identifyObject(textEl, 'Text');
          textDraft.current = textEl;
          canvas.add(textEl);

          // Switch to select first so the object becomes selectable/editable
          switchToSelect();

          // Now make the text editable
          canvas.setActiveObject(textEl);
          textEl.enterEditing();
          canvas.renderAll();
          return; // Commit the insertion when inline editing ends.
        }

        case 'redact': {
          placingClick.current = true;
          try {
            const redact = await createRedactBox(x, y);
            if (!isCurrentCanvas(canvas) || useEditorStore.getState().activeTool !== activeTool) return;
            identifyObject(redact, 'Cover area');
            canvas.add(redact);
            placedObj = redact;
          } finally {
            placingClick.current = false;
          }
          break;
        }

        default:
          break;
      }

      if (placedObj) {
        canvas.renderAll();
        saveState();

        // Switch to select and make placed object active
        switchToSelect();
        canvas.setActiveObject(placedObj);
        canvas.renderAll();
      }
    },
    [activeTool, textOptions, getCanvasCoords, saveState, canvasRef, switchToSelect, isCurrentCanvas]
  );

  // =============================================
  // DRAG-TO-DRAW handlers (rectangle, circle, ellipse, line, arrow)
  // =============================================
  const updateDrag = useCallback(() => {
    const drag = dragRef.current;
    const canvas = canvasRef.current;
    const shape = drag?.shape;
    if (!drag || !shape || !canvas || !isCurrentCanvas(canvas)) return;

    const { origin, latest } = drag;
    let dx = latest.x - origin.x;
    let dy = latest.y - origin.y;
    if (drag.finished && activeTool !== 'highlight' && activeTool !== 'redact' && Math.hypot(dx, dy) * zoom < 3) {
      dragRef.current = null;
      canvas.remove(shape);
      return;
    }
    if (drag.constrain && (activeTool === 'line' || activeTool === 'arrow')) {
      const step = Math.PI / 12;
      const angle = Math.round(Math.atan2(dy, dx) / step) * step;
      const length = Math.hypot(dx, dy);
      dx = Math.cos(angle) * length;
      dy = Math.sin(angle) * length;
    } else if (activeTool === 'circle' || (drag.constrain && (activeTool === 'rectangle' || activeTool === 'ellipse'))) {
      const size = Math.max(Math.abs(dx), Math.abs(dy));
      dx = (dx < 0 ? -1 : 1) * size;
      dy = (dy < 0 ? -1 : 1) * size;
    }
    const w = Math.abs(dx);
    const h = Math.abs(dy);
    const left = origin.x + Math.min(0, dx);
    const top = origin.y + Math.min(0, dy);
    if (activeTool === 'line' || activeTool === 'arrow') {
      const length = Math.max(1, Math.hypot(dx, dy));
      shape.set({ originX: 'center', originY: 'center', left: origin.x + dx / 2,
        top: origin.y + dy / 2, angle: Math.atan2(dy, dx) * 180 / Math.PI, scaleX: length / shape.width });
    } else if (activeTool === 'circle') {
      shape.set({ originX: 'left', originY: 'top', left, top, radius: Math.max(1, w, h) / 2 });
    } else if (activeTool === 'ellipse') {
      shape.set({ originX: 'left', originY: 'top', left, top, rx: Math.max(1, w) / 2, ry: Math.max(1, h) / 2 });
    } else {
      const tapHighlight = (activeTool === 'highlight' || activeTool === 'redact') && drag.finished && w < 3 && h < 3;
      shape.set({ originX: 'left', originY: 'top', left, top,
        width: tapHighlight ? 200 : Math.max(1, w), height: tapHighlight ? 30 : Math.max(1, h) });
    }
    shape.setCoords();
    if (drag.finished) {
      dragRef.current = null;
      if (!useEditorStore.getState().keepMarkupTool) {
        switchToSelect();
        canvas.setActiveObject(shape);
      }
      saveState();
    }
    canvas.requestRenderAll();
  }, [activeTool, canvasRef, isCurrentCanvas, saveState, switchToSelect, zoom]);

  const handleDragStart = useCallback(async (event: React.PointerEvent) => {
    const canvas = canvasRef.current;
    if (!canvas || dragRef.current) return;
    const origin = getCanvasCoords(event);
    const drag: DragState = {
      id: event.pointerId, origin, latest: origin, constrain: event.shiftKey, finished: false,
    };
    dragRef.current = drag;
    const directional = activeTool === 'line' || activeTool === 'arrow';
    const shape = activeTool === 'highlight'
      ? await createHighlight(origin.x, origin.y, 1, 1, highlightOptions.color, highlightOptions.opacity)
      : activeTool === 'redact' ? await createRedactBox(origin.x, origin.y, 1, 1)
        : await createShape(activeTool as ShapeOptions['type'], origin.x, origin.y, shapeOptions,
          directional ? 180 : 1, directional ? 0 : 1);
    if (dragRef.current !== drag || !isCurrentCanvas(canvas)) return;
    const kind = activeTool === 'highlight' ? 'Area highlight' : activeTool === 'redact' ? 'Cover area'
      : activeTool === 'arrow' ? 'Arrow' : activeTool === 'line' ? 'Line' : 'Shape';
    identifyObject(shape, kind);
    shape.set({ selectable: false, evented: false });
    canvas.add(shape);
    drag.shape = shape;
    updateDrag();
  }, [canvasRef, activeTool, getCanvasCoords, highlightOptions, shapeOptions, isCurrentCanvas, updateDrag]);

  const cancelDrag = useCallback(() => {
    const shape = dragRef.current?.shape;
    dragRef.current = null;
    if (shape) canvasRef.current?.remove(shape);
    if (textGesture.current) textGesture.current.canceled = true;
    textFrameToPlace.current = null;
    setTextPreview(null);
  }, [canvasRef]);

  useEffect(() => cancelDrag, [activeTool, cancelDrag]);

  const placeAsset = useCallback(async (point: { x: number; y: number }) => {
    const canvas = canvasRef.current;
    const placement = useEditorStore.getState().pendingPlacement;
    if (!canvas || !placement || placingRef.current) return;
    placingRef.current = true;
    try {
      const image = await createImageElement(placement.dataUrl, point.x, point.y,
        Math.min(placement.kind === 'Signature' ? 200 : 300, canvas.getWidth() * 0.8), canvas.getHeight() * 0.8);
      if (!isCurrentCanvas(canvas) || useEditorStore.getState().pendingPlacement !== placement) return;
      image.set({ originX: 'center', originY: 'center', opacity: placement.opacity });
      identifyObject(image, placement.kind);
      canvas.add(image);
      canvas.setActiveObject(image);
      canvas.requestRenderAll();
      useEditorStore.setState({ pendingPlacement: null });
      saveState();
    } catch {
      addToast({ type: 'error', message: 'Couldn’t place this image. Try another file.' });
      if (useEditorStore.getState().pendingPlacement === placement) useEditorStore.setState({ pendingPlacement: null });
    } finally {
      placingRef.current = false;
    }
  }, [canvasRef, isCurrentCanvas, saveState, addToast]);

  // =============================================
  // ERASER handler
  // =============================================
  const handleEraser = useCallback((e: React.PointerEvent) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const { x, y } = getCanvasCoords(e);
    eraseObjectAt(canvas, x, y);
  }, [getCanvasCoords, canvasRef]);

  const drawInk = useCallback((event: React.PointerEvent, phase: 'start' | 'move' | 'end') => {
    const canvas = canvasRef.current;
    const brush = canvas?.freeDrawingBrush;
    if (!canvas || !brush) return;
    const pointer = canvas.getScenePoint(event.nativeEvent);
    const data = { e: event.nativeEvent, pointer };
    if (phase === 'start') {
      if (pinchPointers.current.size > 1 || event.button !== 0) return;
      inkPointer.current = event.pointerId;
      brush.onMouseDown(pointer, data);
    } else if (inkPointer.current === event.pointerId) {
      if (phase === 'move') brush.onMouseMove(pointer, data);
      else {
        inkPointer.current = null;
        brush.onMouseUp(data);
      }
    }
  }, [canvasRef]);

  const cancelInk = useCallback(() => {
    if (inkPointer.current === null) return;
    inkPointer.current = null;
    const canvas = canvasRef.current;
    if (canvas) canvas.clearContext(canvas.contextTop);
  }, [canvasRef]);

  useEffect(() => cancelInk, [activeTool, cancelInk]);

  // =============================================
  // Unified pointer handlers (mouse, touch, pen)
  // =============================================
  const handlePointerDown = useCallback(
    (e: React.PointerEvent) => {
      // Only react to the primary pointer; multi-touch (pinch) is handled by
      // the container and must not start a draw/place operation.
      if (!e.isPrimary || e.button !== 0) return;
      // Capture so we keep receiving move/up even if the finger leaves the overlay.
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } catch {
        // ignore capture errors (unsupported / already released)
      }
      if (activeTool === 'text') {
        textGesture.current = { id: e.pointerId, origin: getCanvasCoords(e), canceled: false };
      } else if (activeTool === 'pen') {
        drawInk(e, 'start');
      } else if (DRAG_DRAW_TOOLS.includes(activeTool)) {
        handleDragStart(e);
      } else if (activeTool === 'eraser') {
        handleEraser(e);
      }
    },
    [activeTool, drawInk, getCanvasCoords, handleDragStart, handleEraser]
  );

  const previewTextBox = useCallback((event: React.PointerEvent) => {
    const gesture = textGesture.current;
    const canvas = canvasRef.current;
    if (!gesture || gesture.id !== event.pointerId || gesture.canceled || !canvas) return null;
    const end = getCanvasCoords(event);
    const start = gesture.origin;
    if (Math.abs(end.x - start.x) * zoom < 8) return null;
    return textFrame(Math.min(start.x, end.x), Math.min(start.y, end.y), canvas.getWidth(), canvas.getHeight(),
      Math.max(24, Math.abs(end.x - start.x)), textOptions.fontSize);
  }, [canvasRef, getCanvasCoords, textOptions.fontSize, zoom]);

  const handlePointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (activeTool === 'pen') drawInk(e, 'move');
      if (activeTool === 'text' && textGesture.current?.id === e.pointerId) setTextPreview(previewTextBox(e));
      const drag = dragRef.current;
      if (drag?.id === e.pointerId && !drag.finished) {
        drag.latest = getCanvasCoords(e);
        drag.constrain = e.shiftKey;
        updateDrag();
      } else if (activeTool === 'eraser' && e.isPrimary && e.buttons !== 0) {
        // Drag-to-erase: keep erasing while the pointer is pressed and moving.
        handleEraser(e);
      }
    },
    [activeTool, drawInk, getCanvasCoords, updateDrag, handleEraser, previewTextBox]
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent) => {
      try {
        (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      const drag = dragRef.current;
      if (activeTool === 'text' && textGesture.current?.id === e.pointerId) {
        textFrameToPlace.current = previewTextBox(e);
        setTextPreview(null);
      }
      if (drag?.id === e.pointerId) {
        drag.latest = getCanvasCoords(e);
        drag.constrain = e.shiftKey;
        drag.finished = true;
        updateDrag();
      }
      if (activeTool === 'pen') drawInk(e, 'end');
      if (activeTool === 'eraser' && e.isPrimary) saveState();
    },
    [activeTool, drawInk, getCanvasCoords, updateDrag, saveState, previewTextBox]
  );

  // Handle keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return;
      const focus = event.target instanceof HTMLElement ? event.target : null;
      if (focus?.closest('[role=dialog], [role=menu]')) return;
      const canvas = canvasRef.current;
      if (!canvas || useUIStore.getState().viewMode === 'scroll' || useUIStore.getState().organizerOpen) return;
      const selected = canvas.getActiveObject() as (import('fabric').FabricObject & { isEditing?: boolean }) | undefined;
      if (event.key === 'Escape' && selected?.isEditing) {
        finishCanvasTextEditing();
        return;
      }
      if (selected?.isEditing && (event.ctrlKey || event.metaKey) && !event.altKey) {
        const text = selected as IText;
        const { selectionStart: start, selectionEnd: end } = text;
        const key = event.key.toLowerCase();
        if (key === 'enter') {
          event.preventDefault();
          finishCanvasTextEditing();
        } else if (start < end && (key === 'b' || key === 'i' || key === 'u')) {
          event.preventDefault();
          const styles = text.getSelectionStyles(start, end, true);
          if (key === 'b') text.setSelectionStyles({ fontWeight: styles.every((style) => style.fontWeight === 'bold' || Number(style.fontWeight) >= 600) ? 'normal' : 'bold' });
          if (key === 'i') text.setSelectionStyles({ fontStyle: styles.every((style) => style.fontStyle === 'italic') ? 'normal' : 'italic' });
          if (key === 'u') text.setSelectionStyles({ underline: !styles.every((style) => style.underline) });
          text.initDimensions();
          text.setCoords();
          canvas.requestRenderAll();
        }
        return;
      }
      if (focus?.closest('input, textarea, select, [contenteditable], button, a')) return;
      if (event.key === 'Escape') {
        cancelDrag();
        cancelInk();
        if (useEditorStore.getState().pendingPlacement) useEditorStore.setState({ pendingPlacement: null });
        else if (selected) { canvas.discardActiveObject(); canvas.requestRenderAll(); }
        else switchToSelect();
        return;
      }
      if (selected?.isEditing || event.altKey || event.ctrlKey || event.metaKey) return;
      const pendingAsset = useEditorStore.getState().pendingPlacement;
      if (event.key === 'Enter' && (pendingAsset || CLICK_PLACE_TOOLS.includes(activeTool))) {
        const viewport = containerRef.current?.getBoundingClientRect();
        const page = canvasElRef.current?.getBoundingClientRect();
        if (!viewport || !page || !page.width) return;
        event.preventDefault();
        const clientX = (Math.max(viewport.left, page.left) + Math.min(viewport.right, page.right)) / 2;
        const clientY = (Math.max(viewport.top, page.top) + Math.min(viewport.bottom, page.bottom)) / 2;
        if (pendingAsset) void placeAsset(getCanvasCoords({ clientX, clientY }));
        else void handleClickPlace({ clientX, clientY });
      }
      if (!selected) return;
      if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault();
        deleteSelectedObject(canvas);
        saveState();
      }
      const step = event.shiftKey ? 10 : 1;
      const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0;
      const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0;
      if (dx || dy) {
        event.preventDefault();
        nudgeSelection(canvas, dx, dy);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeTool, canvasRef, saveState, switchToSelect, placeAsset, handleClickPlace, getCanvasCoords, cancelDrag, cancelInk]);

  useEffect(() => {
    const handleClipboard = (event: ClipboardEvent) => {
      const canvas = getActiveCanvas();
      const element = event.target instanceof HTMLElement ? event.target : null;
      const ui = useUIStore.getState();
      if (event.defaultPrevented || !canvas || canvas !== canvasRef.current || ui.organizerOpen ||
        ui.viewMode !== 'edit' || ui.activeSheet || useEditorStore.getState().selectionBusy ||
        element?.closest('input, textarea, select, [contenteditable], [role=dialog], [role=menu]')) return;
      if (event.type !== 'paste') {
        if (window.getSelection()?.toString()) return;
        if (copyCanvasObjects(event.clipboardData, event.type === 'cut')) event.preventDefault();
        return;
      }
      const scrollport = containerRef.current?.getBoundingClientRect();
      const page = canvas.lowerCanvasEl.getBoundingClientRect();
      if (!scrollport || !page.width || !page.height) return;
      const clientX = (Math.max(scrollport.left, page.left) + Math.min(scrollport.right, page.right)) / 2;
      const clientY = (Math.max(scrollport.top, page.top) + Math.min(scrollport.bottom, page.bottom)) / 2;
      const pasted = pasteFromClipboard(event.clipboardData, canvas, getCanvasCoords({ clientX, clientY }));
      if (!pasted) return;
      event.preventDefault();
      void pasted.catch((error) => addToast({ type: 'error', message: error instanceof Error ? error.message : 'Could not paste.' }));
    };
    const types = ['copy', 'cut', 'paste'] as const;
    types.forEach((type) => window.addEventListener(type, handleClipboard));
    return () => types.forEach((type) => window.removeEventListener(type, handleClipboard));
  }, [addToast, canvasRef, getCanvasCoords]);

  const startPan = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'touch' || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    panPointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
  };

  const movePan = (event: React.PointerEvent<HTMLDivElement>) => {
    const pointer = panPointer.current;
    const viewport = containerRef.current;
    if (!viewport || pointer?.id !== event.pointerId) return;
    viewport.scrollLeft += pointer.x - event.clientX;
    viewport.scrollTop += pointer.y - event.clientY;
    panPointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
  };

  // Determine cursor based on active tool
  const getCursor = () => {
    if (DRAG_DRAW_TOOLS.includes(activeTool)) return 'crosshair';
    if (CLICK_PLACE_TOOLS.includes(activeTool)) return 'crosshair';
    if (activeTool === 'eraser' || activeTool === 'pen') return 'crosshair';
    return 'default';
  };

  // Should we show an overlay to intercept events above the fabric canvas?
  const needsOverlay =
    DRAG_DRAW_TOOLS.includes(activeTool) ||
    CLICK_PLACE_TOOLS.includes(activeTool) ||
    activeTool === 'eraser' || activeTool === 'pen';

  // =============================================
  // Pinch-to-zoom (two-finger) on the scroll container.
  // A pinch pinches the whole page wrapper via the existing CSS zoom; the
  // browser still handles one-finger scroll (pan) because touchAction stays
  // 'pan-x pan-y' on the container.
  // =============================================
  const handleContainerPointerDown = useCallback((e: React.PointerEvent) => {
    if (e.pointerType !== 'touch') return;
    pinchPointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinchPointers.current.size === 2) {
      const [a, b] = Array.from(pinchPointers.current.values());
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      pinchBaseline.current = { distance, zoom, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      cancelInk();
      cancelDrag();
      lastTapRef.current = null; // a pinch is not a tap
      return;
    }

    // Double-tap zoom (select mode only — draw tools use taps to place objects):
    // two taps within 300ms and 32px toggle between 100% and 150%.
    if (activeTool === 'select' && pinchPointers.current.size === 1) {
      const target = getActiveCanvas()?.findTarget(e.nativeEvent).currentTarget;
      if (target && target.isType('IText', 'Text', 'Textbox')) {
        lastTapRef.current = null;
        return;
      }
      const now = performance.now();
      const last = lastTapRef.current;
      if (
        last &&
        now - last.time < 300 &&
        Math.hypot(e.clientX - last.x, e.clientY - last.y) < 32
      ) {
        lastTapRef.current = null;
        setZoom(zoom < 0.625 ? 0.75 : 0.5);
      } else {
        lastTapRef.current = { time: now, x: e.clientX, y: e.clientY };
      }
    }
  }, [zoom, setZoom, activeTool, cancelInk, cancelDrag]);

  const handleContainerPointerMove = useCallback((e: React.PointerEvent) => {
    if (e.pointerType !== 'touch') return;
    if (!pinchPointers.current.has(e.pointerId)) return;
    pinchPointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pinchPointers.current.size === 2 && pinchBaseline.current) {
      const [a, b] = Array.from(pinchPointers.current.values());
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      const baseline = pinchBaseline.current;
      const { distance: baseDist, zoom: baseZoom } = baseline;
      const viewport = containerRef.current;
      if (viewport) {
        const x = (a.x + b.x) / 2;
        const y = (a.y + b.y) / 2;
        viewport.scrollLeft += baseline.x - x;
        viewport.scrollTop += baseline.y - y;
        baseline.x = x;
        baseline.y = y;
        rememberCenter();
      }
      if (baseDist > 0) {
        const nextZoom = baseZoom * (distance / baseDist);
        setZoom(nextZoom); // store clamps to [0.25, 3]
      }
    }
  }, [setZoom, rememberCenter]);

  const handleContainerPointerUp = useCallback((e: React.PointerEvent) => {
    if (e.pointerType !== 'touch') return;
    pinchPointers.current.delete(e.pointerId);
    if (pinchPointers.current.size < 2) {
      pinchBaseline.current = null;
    }
  }, []);

  return (
    <div
      ref={containerRef}
      className="relative min-h-0 flex-1 overflow-auto bg-[var(--editor-canvas)] [scrollbar-gutter:stable]"
      data-editor-viewport
      onScroll={rememberCenter}
      style={{ touchAction: 'pan-x pan-y' }}
      onPointerDown={handleContainerPointerDown}
      onPointerMove={handleContainerPointerMove}
      onPointerUp={handleContainerPointerUp}
      onPointerCancel={handleContainerPointerUp}
    >
      <div ref={textInputHost} data-editor-text-input className="sticky left-0 top-0 size-0" />
      <div className="flex h-max min-h-full w-max min-w-full items-center justify-center p-[var(--editor-page-margin)]">
        <div ref={pageFrameRef} className="relative shrink-0 overflow-hidden bg-white shadow-sm" style={{
          width: (currentPage?.width ?? 0) * zoom,
          height: (currentPage?.height ?? 0) * zoom,
          visibility: isReady ? 'visible' : 'hidden',
        }}>
          <div className="absolute left-0 top-0"
            style={{ transform: `scale(${zoom})`, transformOrigin: 'top left' }}>
            <canvas ref={canvasElRef} />
            {isReady && needsOverlay && (
              <div className="absolute inset-0 z-10"
                style={{ cursor: getCursor(), touchAction: 'none' }}
                onClick={activeTool === 'text' ? (event) => {
                  if (!textGesture.current?.canceled) void handleClickPlace(event, textFrameToPlace.current ?? undefined);
                  textGesture.current = null;
                  textFrameToPlace.current = null;
                } : undefined}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={() => { cancelInk(); cancelDrag(); if (activeTool === 'eraser') saveState(); }}
              >
                {textPreview && <div className="pointer-events-none absolute border border-dashed border-[var(--editor-primary)] bg-blue-50/20"
                  style={{ ...textPreview, height: textOptions.fontSize * 1.3 }} />}
              </div>
            )}
            {isReady && pending && (
              <div className="absolute inset-0 z-20 cursor-crosshair"
                onPointerMove={(event) => setPlacementPoint(getCanvasCoords(event))}
                onPointerLeave={() => setPlacementPoint(null)}
                onClick={(event) => void placeAsset(getCanvasCoords(event))}>
                {placementPoint && (
                  // eslint-disable-next-line @next/next/no-img-element -- local placement preview
                  <img src={pending.dataUrl} alt="" draggable={false}
                    className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 opacity-60"
                    style={{ left: placementPoint.x, top: placementPoint.y,
                      width: Math.min(pending.kind === 'Signature' ? 200 : 300, (currentPage?.width ?? 0) * 0.8),
                      maxHeight: (currentPage?.height ?? 0) * 0.8, objectFit: 'contain' }} />
                )}
              </div>
            )}
            {isReady && activeTool === 'pan' && (
              <div className="absolute inset-0 z-10 cursor-grab active:cursor-grabbing"
                onPointerDown={startPan}
                onPointerMove={movePan}
                onLostPointerCapture={() => { panPointer.current = null; }}
              />
            )}
          </div>
        </div>
      </div>

      {!isReady && (
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="text-center">
            <div className="w-16 h-16 bg-[#F8FAFC] rounded-2xl flex items-center justify-center mx-auto mb-4">
              <svg className="w-8 h-8 text-[#CBD5E1]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
            </div>
            <p role="status" className="text-[#64748B] text-sm">
              {loadFailed ? "Couldn’t display this page. Select another page or reopen the PDF." : "Preparing preview…"}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
