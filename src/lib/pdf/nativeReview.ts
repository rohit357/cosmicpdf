import { PDFDocument, PDFHexString, PDFName, type PDFPage } from 'pdf-lib';
import { getFabric } from '@/lib/canvas/fabricManager';
import { DEFAULT_RENDER_SCALE } from './renderer';
import type { SourcePlacement } from './sourceExport';

export type ReviewData =
  | { kind: 'Highlight' | 'Underline'; text: string }
  | { kind: 'Text'; text: string; resolved: boolean };

export function getReviewData(object: unknown): ReviewData | undefined {
  const data = (object as { editorReview?: ReviewData })?.editorReview;
  return data && ['Highlight', 'Underline', 'Text'].includes(data.kind) && typeof data.text === 'string' ? data : undefined;
}

export function readOverlayObjects(json: string | undefined): Record<string, unknown>[] {
  return json ? JSON.parse(json).objects ?? [] : [];
}

type Point = { x: number; y: number };

function pdfPoint(point: Point, placement: SourcePlacement): Point {
  const u = point.x / DEFAULT_RENDER_SCALE;
  const v = placement.height - point.y / DEFAULT_RENDER_SCALE;
  const { x, y, rotation } = placement;
  if (rotation === 90) return { x: x - v, y: y + u };
  if (rotation === 180) return { x: x - u, y: y - v };
  if (rotation === 270) return { x: x + v, y: y - u };
  return { x: x + u, y: y + v };
}

function appearance(document: PDFDocument, points: Point[], kind: ReviewData['kind'], rect: number[],
  color: number[], opacity: number, lineWidth: number) {
  const { context } = document;
  const [x, y, right, top] = rect;
  const width = right - x;
  const height = top - y;
  const [tl, tr, br, bl] = points;
  const xy = (point: Point) => `${(point.x - x).toFixed(4)} ${(point.y - y).toFixed(4)}`;
  const rgb = color.map((channel) => channel.toFixed(4)).join(' ');
  const body = kind === 'Underline'
    ? `${rgb} RG ${lineWidth.toFixed(4)} w ${xy(bl)} m ${xy(br)} l S`
    : `${rgb} rg ${xy(tl)} m ${xy(tr)} l ${xy(br)} l ${xy(bl)} l h f`;
  return context.register(context.flateStream(`q /ReviewOpacity gs ${body} Q`, {
    Type: 'XObject', Subtype: 'Form', BBox: [0, 0, width, height],
    Resources: { ExtGState: { ReviewOpacity: { Type: 'ExtGState', ca: opacity, CA: opacity } } },
  }));
}

/** Leave ordinary overlays in the transparent page layer and emit review marks as PDF objects. */
export async function writeReviewAnnotations(
  document: PDFDocument, page: PDFPage, placement: SourcePlacement, json: string,
) {
  const objects = readOverlayObjects(json);
  const reviews = objects.filter((object) => getReviewData(object));
  const { Color, util } = await getFabric();
  const { context } = document;
  if (reviews.length > 0) {
    const live = await util.enlivenObjects<import('fabric').FabricObject>(reviews);
    try {
      for (const [index, object] of live.entries()) {
        const data = getReviewData(reviews[index])!;
        object.setCoords();
        const points = object.getCoords().map((point) => pdfPoint(point, placement));
        if (points.some(({ x, y }) => !Number.isFinite(x) || !Number.isFinite(y))) {
          throw new Error('A review mark has invalid geometry.');
        }
        const xs = points.map(({ x }) => x);
        const ys = points.map(({ y }) => y);
        const lineWidth = data.kind === 'Underline' ? object.scaleY * 2 / DEFAULT_RENDER_SCALE : 0;
        const padding = lineWidth / 2;
        const rect = [Math.min(...xs) - padding, Math.min(...ys) - padding, Math.max(...xs) + padding, Math.max(...ys) + padding];
        const fill = data.kind === 'Underline' ? '#15599B' : typeof object.fill === 'string' ? object.fill : '#2B61AB';
        const [red, green, blue, alpha] = new Color(fill).getSource();
        const color = [red / 255, green / 255, blue / 255];
        const opacity = object.opacity * alpha;
        const dictionary = context.obj({
          Type: PDFName.of('Annot'),
          Subtype: PDFName.of(data.kind),
          P: page.ref,
          Rect: rect,
          F: data.kind === 'Text' ? 0 : 4,
          Contents: PDFHexString.fromText(data.kind === 'Text' && data.resolved ? `Resolved: ${data.text}` : data.text),
          NM: PDFHexString.fromText(String(reviews[index].editorId)),
          C: color,
          CA: opacity,
          AP: { N: appearance(document, points, data.kind, rect, color, opacity, lineWidth) },
          ...(data.kind === 'Text'
            ? { Name: PDFName.of('Comment'), Open: false }
            : { QuadPoints: [points[0], points[1], points[3], points[2]].flatMap(({ x, y }) => [x, y]) }),
        });
        page.node.addAnnot(context.register(dictionary));
      }
    } finally {
      live.forEach((object) => object.dispose());
    }
  }
  const remaining = objects.filter((object) => !getReviewData(object));
  return remaining.length ? JSON.stringify({ objects: remaining }) : '';
}
