import type { FabricObject, Group, IText, Textbox } from 'fabric';
import { DEFAULT_RENDER_SCALE } from '@/lib/pdf/renderer';

export type ObjectKind = 'Text' | 'Image' | 'Signature' | 'Area highlight' | 'Cover area' | 'Shape' | 'Line' | 'Arrow' | 'Ink';
type EditorFabricObject = FabricObject & {
  editorId?: string;
  editorKind?: ObjectKind;
  editorAspectLocked?: boolean;
};

export interface ObjectGeometry {
  x: number;
  y: number;
  width: number;
  height: number;
  angle: number;
}

export interface EditorObject {
  id: string;
  kind: ObjectKind;
  name: string;
  geometry: ObjectGeometry;
  opacity: number;
  aspectLocked?: boolean;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  fontFamily?: string;
  fontSize?: number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  textAlign?: string;
  wraps?: boolean;
  lineHeight?: number;
  charSpacing?: number;
}

export function commonValue<K extends keyof EditorObject>(objects: EditorObject[], key: K): EditorObject[K] | null | undefined {
  const first = objects[0]?.[key];
  if (first === undefined || objects.some((object) => object[key] === undefined)) return undefined;
  return objects.every((object) => object[key] === first) ? first : null;
}

export interface SelectionBounds {
  left: number;
  top: number;
  width: number;
  height: number;
}

export type ObjectEdit =
  | { field: keyof ObjectGeometry | 'opacity' | 'fontSize' | 'strokeWidth' | 'lineHeight' | 'charSpacing'; value: number }
  | { field: 'fill' | 'stroke' | 'fontFamily' | 'textAlign'; value: string }
  | { field: 'bold' | 'italic' | 'underline' | 'aspectLocked'; value: boolean };

const scale = DEFAULT_RENDER_SCALE;
export const objectProperties = ['editorId', 'editorKind', 'editorAspectLocked', 'editorReview'];

function newObjectId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function identifyObject(object: FabricObject, kind?: ObjectKind) {
  const mark: EditorFabricObject = object;
  mark.editorId ??= newObjectId();
  if (kind) mark.editorKind = kind;
  return mark.editorId;
}

export function renewObjectId(object: FabricObject) {
  (object as EditorFabricObject).editorId = newObjectId();
}

function objectKind(object: EditorFabricObject): ObjectKind {
  if (object.editorKind) return object.editorKind;
  if (object.isType('IText', 'Text', 'Textbox')) return 'Text';
  if (object.isType('Image')) return 'Image';
  if (object.isType('Line')) return 'Line';
  if (object.isType('Path')) return 'Ink';
  return 'Shape';
}

export function getObjectGeometry(object: FabricObject): ObjectGeometry {
  const { x, y } = object.getCenterPoint();
  const width = object.getScaledWidth();
  const height = object.getScaledHeight();
  return { x: (x - width / 2) / scale, y: (y - height / 2) / scale, width: width / scale, height: height / scale, angle: object.angle };
}

export function describeObject(object: EditorFabricObject, index: number): EditorObject {
  const kind = objectKind(object);
  const summary: EditorObject = {
    id: identifyObject(object),
    kind,
    name: `${kind} ${index + 1}`,
    geometry: getObjectGeometry(object),
    opacity: object.opacity,
  };
  if (['Text', 'Shape', 'Area highlight'].includes(kind) && typeof object.fill === 'string') summary.fill = object.fill;
  if (['Shape', 'Line', 'Ink', 'Arrow'].includes(kind)) {
    const stroke = kind === 'Arrow' ? (object as Group).item(0) : object;
    if (stroke) {
      summary.stroke = typeof stroke.stroke === 'string' ? stroke.stroke : '#182431';
      summary.strokeWidth = stroke.strokeWidth / scale;
    }
  }
  if (kind === 'Image' || kind === 'Signature') summary.aspectLocked = object.editorAspectLocked !== false;
  if (kind === 'Text') {
    const text = object as IText;
    summary.fontFamily = text.fontFamily;
    summary.fontSize = text.fontSize * text.scaleY / scale;
    summary.bold = text.fontWeight === 'bold' || Number(text.fontWeight) >= 600;
    summary.italic = text.fontStyle === 'italic';
    summary.underline = text.underline;
    summary.textAlign = text.textAlign;
    summary.wraps = text.isType('Textbox');
    summary.lineHeight = text.lineHeight;
    summary.charSpacing = text.charSpacing;
    const excerpt = text.text.trim().replace(/\s+/g, ' ').slice(0, 40);
    if (excerpt) summary.name += ` · ${excerpt}`;
  }
  return summary;
}

function setGeometry(object: FabricObject, summary: EditorObject, field: keyof ObjectGeometry, value: number) {
  const frame = { ...summary.geometry, [field]: value };
  if (field === 'width' && summary.wraps) {
    const text = object as Textbox;
    text.set('width', Math.max(text.minWidth, value * scale / text.scaleX));
    return;
  }
  if (field === 'width' || field === 'height') {
    const previous = summary.geometry[field];
    if (previous <= 0 || value <= 0) return;
    const factor = value / previous;
    if (field === 'width' || summary.aspectLocked) object.set('scaleX', object.scaleX * factor);
    if (field === 'height' || summary.aspectLocked) object.set('scaleY', object.scaleY * factor);
  } else if (field === 'angle') {
    object.set('angle', ((value % 360) + 360) % 360);
  }
  object.setXY(object.getCenterPoint().setXY(
    frame.x * scale + object.getScaledWidth() / 2,
    frame.y * scale + object.getScaledHeight() / 2,
  ), 'center', 'center');
}

export function editObject(object: EditorFabricObject, edit: ObjectEdit) {
  const summary = describeObject(object, 0);
  const { field, value } = edit;
  if (typeof value === 'number' && !Number.isFinite(value)) return;

  switch (field) {
    case 'x': case 'y': case 'width': case 'height': case 'angle':
      setGeometry(object, summary, field, value);
      break;
    case 'opacity':
      object.set('opacity', Math.max(0, Math.min(1, value)));
      break;
    case 'aspectLocked':
      if (summary.aspectLocked !== undefined) object.editorAspectLocked = value;
      break;
    case 'fill':
      if (summary.fill !== undefined) object.set('fill', value);
      break;
    case 'stroke': case 'strokeWidth': {
      if (summary.stroke === undefined) return;
      const arrow = summary.kind === 'Arrow' ? object as Group : null;
      const target = arrow?.item(0) ?? object;
      if (typeof value === 'string') {
        target.set('stroke', value);
        arrow?.item(1)?.set('fill', value);
      } else {
        target.set('strokeWidth', Math.max(0, value) * scale);
      }
      object.set('dirty', true);
      break;
    }
    default: {
      if (summary.kind !== 'Text') return;
      const text = object as IText;
      switch (field) {
        case 'fontSize': if (value > 0) text.set('fontSize', value * scale / text.scaleY); break;
        case 'fontFamily': text.set('fontFamily', value); break;
        case 'bold': text.set('fontWeight', value ? 'bold' : 'normal'); break;
        case 'italic': text.set('fontStyle', value ? 'italic' : 'normal'); break;
        case 'underline': text.set('underline', value); break;
        case 'textAlign': text.set('textAlign', value); break;
        case 'lineHeight': text.set('lineHeight', value); break;
        case 'charSpacing': text.set('charSpacing', value); break;
      }
    }
  }
  object.setCoords();
}
