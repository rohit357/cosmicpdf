import { DEFAULT_RENDER_SCALE, getPdfjs } from './renderer';

export interface TextRun {
  text: string;
  pageIndex: number;
  centerX: number;
  centerY: number;
  width: number;
  height: number;
  angle: number;
  canMark: boolean;
}

export async function indexPDFText(bytes: Uint8Array, signal: AbortSignal, onPage: (runs: TextRun[], done: number, total: number) => void) {
  const pdfjs = await getPdfjs();
  signal.throwIfAborted();
  const task = pdfjs.getDocument({ data: bytes.slice(), isEvalSupported: false });
  let destruction: Promise<void> | undefined;
  const destroy = () => destruction ??= task.destroy();
  const abort = () => { void destroy().catch(() => {}); };
  signal.addEventListener('abort', abort, { once: true });
  try {
    const document = await task.promise;
    for (let pageIndex = 0; pageIndex < document.numPages; pageIndex++) {
      signal.throwIfAborted();
      const page = await document.getPage(pageIndex + 1);
      const viewport = page.getViewport({ scale: DEFAULT_RENDER_SCALE });
      const content = await page.getTextContent();
      signal.throwIfAborted();
      const runs: TextRun[] = [];
      for (const item of content.items) {
        if (!('str' in item) || !item.str.trim()) continue;
        const matrix = pdfjs.Util.transform(viewport.transform, item.transform);
        const angle = Math.atan2(matrix[1], matrix[0]);
        const height = Math.hypot(matrix[2], matrix[3]);
        const width = item.width * viewport.scale;
        const style = content.styles[item.fontName];
        const ascent = style?.ascent ?? (style?.descent ? 1 + style.descent : 0.8);
        const vertical = (ascent - 0.5) * height;
        const centerX = matrix[4] + Math.cos(angle) * width / 2 + Math.sin(angle) * vertical;
        const centerY = matrix[5] + Math.sin(angle) * width / 2 - Math.cos(angle) * vertical;
        runs.push({ text: item.str, pageIndex, width, height, centerX, centerY,
          angle: angle * 180 / Math.PI,
          canMark: !style?.vertical && width > 0 && height > 0 &&
            [centerX, centerY, width, height, angle].every(Number.isFinite),
        });
      }
      page.cleanup();
      onPage(runs, pageIndex + 1, document.numPages);
    }
  } finally {
    signal.removeEventListener('abort', abort);
    await destroy();
  }
}
