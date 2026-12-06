import {
  ArrowUpDown, Circle, EyeOff, FileDown, FileImage, Hand, Highlighter, Image,
  ImagePlus, Maximize, Merge, Minus, MousePointer2, MoveRight, PenTool, RotateCw,
  Scissors, Signature, Square, Stamp, Trash2, Type, Eraser, type LucideIcon,
} from 'lucide-react';
import type { ActiveTool } from '@/types';
import { useEditorStore } from '@/store/editorStore';
import { useUIStore } from '@/store/uiStore';
import { finishCanvasTextEditing } from '@/lib/canvas/canvasRegistry';

type ToolPanel = 'defaults' | 'signature' | 'image' | 'file';

interface Tool {
  label: string;
  icon: LucideIcon;
  panel?: ToolPanel;
}

export const tools: Record<ActiveTool, Tool> = {
  select: { label: 'Select', icon: MousePointer2 },
  pan: { label: 'Pan', icon: Hand },
  text: { label: 'Text', icon: Type, panel: 'defaults' },
  highlight: { label: 'Area highlight', icon: Highlighter, panel: 'defaults' },
  'signature-draw': { label: 'Draw signature', icon: Signature, panel: 'signature' },
  'signature-type': { label: 'Type signature', icon: PenTool, panel: 'signature' },
  'signature-upload': { label: 'Upload signature', icon: ImagePlus, panel: 'signature' },
  'image-stamp': { label: 'Image', icon: Image, panel: 'image' },
  'bg-remove': { label: 'Remove background', icon: FileImage, panel: 'image' },
  pen: { label: 'Pen', icon: PenTool, panel: 'defaults' },
  eraser: { label: 'Eraser', icon: Eraser, panel: 'defaults' },
  rectangle: { label: 'Rectangle', icon: Square, panel: 'defaults' },
  circle: { label: 'Circle', icon: Circle, panel: 'defaults' },
  ellipse: { label: 'Ellipse', icon: Circle, panel: 'defaults' },
  line: { label: 'Line', icon: Minus, panel: 'defaults' },
  arrow: { label: 'Arrow', icon: MoveRight, panel: 'defaults' },
  redact: { label: 'Cover area', icon: EyeOff, panel: 'defaults' },
  merge: { label: 'Merge', icon: Merge, panel: 'file' },
  split: { label: 'Split', icon: Scissors, panel: 'file' },
  rotate: { label: 'Rotate', icon: RotateCw, panel: 'file' },
  reorder: { label: 'Reorder', icon: ArrowUpDown, panel: 'file' },
  'delete-pages': { label: 'Delete pages', icon: Trash2, panel: 'file' },
  'img-to-pdf': { label: 'Image to PDF', icon: FileImage, panel: 'file' },
  'pdf-to-img': { label: 'PDF to images', icon: Image, panel: 'file' },
  compress: { label: 'Compress', icon: FileDown, panel: 'file' },
  inflate: { label: 'Increase size', icon: Maximize, panel: 'file' },
  watermark: { label: 'Watermark', icon: Stamp, panel: 'file' },
};

export const insertTools: ActiveTool[] = ['text', 'image-stamp', 'bg-remove', 'signature-draw', 'signature-type', 'signature-upload'];
export const markupTools: ActiveTool[] = ['highlight', 'pen', 'eraser', 'rectangle', 'circle', 'ellipse', 'line', 'arrow', 'redact'];
export const fileTools: ActiveTool[] = ['merge', 'split', 'rotate', 'reorder', 'delete-pages', 'img-to-pdf', 'pdf-to-img', 'compress', 'inflate', 'watermark'];

export function hasPropertiesContent(tool: ActiveTool) {
  return tools[tool].panel === 'defaults' || tools[tool].panel === 'file';
}

export function openToolPanel() {
  if (window.innerWidth < 768) {
    useUIStore.setState({ activeSheet: 'properties' });
  } else {
    useUIStore.setState({
      propertiesPanelOpen: true,
      ...(window.innerWidth < 1200 && { sidebarOpen: false }),
    });
  }
}

export function selectTool(tool: ActiveTool) {
  finishCanvasTextEditing();
  useEditorStore.setState({ activeTool: tool, pendingPlacement: null });
  const panel = tools[tool].panel;
  useUIStore.setState({
    activeSheet: null,
    viewMode: 'edit',
    ...(panel !== 'defaults' && { propertiesPanelOpen: false }),
  });
  if (panel && panel !== 'defaults') openToolPanel();
}
