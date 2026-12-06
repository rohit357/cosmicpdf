import { getFabric } from '@/lib/canvas/fabricManager';
import { identifyObject } from '@/lib/canvas/objectModel';
import type { PageRevision } from '@/types';

export interface Decorations {
  header: string;
  footer: string;
  watermark: string;
  numberPages: boolean;
  from: number;
  to: number;
}

export async function decoratePages(revision: PageRevision, settings: Decorations) {
  const { IText } = await getFabric();
  const canvasStates = { ...revision.canvasStates };
  for (let index = settings.from - 1; index < settings.to; index++) {
    const page = revision.pages[index];
    const json = canvasStates[page.id];
    const objects = json ? JSON.parse(json).objects : [];
    const addText = (text: string, x: number, y: number, kind: 'body' | 'watermark' | 'number') => {
      if (!text.trim()) return;
      const watermark = kind === 'watermark';
      const number = kind === 'number';
      const object = new IText(text.trim(), {
        originX: watermark ? 'center' : number ? 'right' : 'left',
        originY: watermark ? 'center' : 'top',
        left: x, top: y, fontSize: watermark ? Math.min(64, page.width * 0.08) : 22,
        fontFamily: 'Arial', fill: watermark ? '#536478' : '#22364B', opacity: watermark ? 0.24 : 1,
        angle: watermark ? -35 : 0, strokeWidth: 0,
      });
      const limit = page.width * (watermark ? 0.74 : settings.numberPages ? 0.78 : 0.9);
      if (object.width > limit) object.scale(limit / object.width);
      identifyObject(object, 'Text');
      objects.push(object.toObject());
    };
    const margin = Math.min(48, page.width * 0.08, page.height * 0.08);
    const footerTop = page.height - margin - 24;
    addText(settings.header, margin, margin, 'body');
    addText(settings.footer, margin, footerTop, 'body');
    if (settings.numberPages) addText(String(index + 1), page.width - margin, footerTop, 'number');
    addText(settings.watermark, page.width / 2, page.height / 2, 'watermark');
    canvasStates[page.id] = JSON.stringify({ objects });
  }
  return { ...revision, canvasStates };
}
