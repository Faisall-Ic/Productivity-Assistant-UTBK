/**
 * Client-side PDF.js Smart Page Slicing & TOC extraction.
 * Extracts ONLY selected chapter pages (e.g., PK 4: pages 35-39) as compressed JPEG images + text
 * so huge 200 MB e-books stay < 1.2 MB per Gemini Vision request and keep every chart/formula intact.
 */
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { ResourceSection } from '../types/models';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface PdfInspectionResult {
  pageCount: number;
  outlineSections: ResourceSection[];
  tocSampleText: string;
}

export interface RenderedPdfPage {
  pageNumber: number;
  base64: string;
  mimeType: string;
  kb: number;
  text: string;
}

async function openPdfSource(source: Blob | ArrayBuffer) {
  const buffer = source instanceof Blob ? await source.arrayBuffer() : source;
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;
  return { pdf, loadingTask };
}

/**
 * Inspect a PDF once upon upload: get total page count, embedded PDF bookmarks/outline,
 * and first 6 pages' text so AI can auto-detect chapter page ranges (e.g. PK 1..PK 8).
 */
export async function inspectPdfDocument(source: Blob | ArrayBuffer): Promise<PdfInspectionResult> {
  const { pdf, loadingTask } = await openPdfSource(source);
  const pageCount = pdf.numPages;

  // 1. Try reading embedded PDF bookmarks / outline
  const outlineSections: ResourceSection[] = [];
  try {
    const outline = await pdf.getOutline();
    if (outline && outline.length > 0) {
      const resolved: Array<{ title: string; page: number }> = [];
      for (const item of outline.slice(0, 40)) {
        if (!item.title) continue;
        try {
          let dest = item.dest;
          if (typeof dest === 'string') {
            dest = await pdf.getDestination(dest);
          }
          if (Array.isArray(dest) && dest[0]) {
            const pageIndex = await pdf.getPageIndex(dest[0]);
            resolved.push({ title: item.title.trim(), page: pageIndex + 1 });
          }
        } catch {
          // ignore unresolvable outline nodes
        }
      }
      resolved.sort((a, b) => a.page - b.page);
      for (let i = 0; i < resolved.length; i++) {
        const cur = resolved[i];
        const next = resolved[i + 1];
        const endPage = next ? Math.max(cur.page, next.page - 1) : pageCount;
        outlineSections.push({
          id: `sec_${i}_${cur.page}`,
          label: cur.title.slice(0, 60),
          startPage: cur.page,
          endPage: Math.min(pageCount, endPage),
        });
      }
    }
  } catch {
    // outline optional
  }

  // 2. Extract text from first 6 pages (Table of Contents) for optional AI TOC mapping
  const tocChunks: string[] = [];
  const sampleLimit = Math.min(pageCount, 6);
  for (let p = 1; p <= sampleLimit; p++) {
    try {
      const page = await pdf.getPage(p);
      const tc = await page.getTextContent();
      const text = tc.items
        .map((it) => ('str' in it ? it.str : ''))
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (text) {
        tocChunks.push(`[Halaman ${p}] ${text.slice(0, 1200)}`);
      }
    } catch {
      // ignore page text extraction failure
    }
  }

  await loadingTask.destroy();
  return {
    pageCount,
    outlineSections,
    tocSampleText: tocChunks.join('\n').slice(0, 6000),
  };
}

/**
 * Render ONLY the requested page slice (capped at 5 pages per Vision batch so payload stays < 1.2 MB!)
 * as sharp compressed JPEG images + extracted text.
 */
export async function renderPdfPageSlice(
  source: Blob | ArrayBuffer,
  startPage: number,
  endPage: number,
  maxPages = 5
): Promise<{ pages: RenderedPdfPage[]; totalPageCount: number; truncated: boolean }> {
  const { pdf, loadingTask } = await openPdfSource(source);
  const totalPageCount = pdf.numPages;

  const safeStart = Math.max(1, Math.min(totalPageCount, Math.round(startPage)));
  const requestedEnd = Math.max(safeStart, Math.min(totalPageCount, Math.round(endPage)));
  const cappedEnd = Math.min(requestedEnd, safeStart + maxPages - 1);
  const truncated = requestedEnd > cappedEnd;

  const pages: RenderedPdfPage[] = [];

  for (let pageNum = safeStart; pageNum <= cappedEnd; pageNum++) {
    const page = await pdf.getPage(pageNum);

    // Extract text layer (if any)
    let text = '';
    try {
      const tc = await page.getTextContent();
      text = tc.items
        .map((it) => ('str' in it ? it.str : ''))
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
    } catch {
      text = '';
    }

    // Render page onto canvas scaled cleanly (~1100px width -> legible math/charts while staying < 160 KB JPEG!)
    const baseViewport = page.getViewport({ scale: 1 });
    const targetWidth = 1100;
    const scale = Math.min(2.0, Math.max(1.0, targetWidth / Math.max(1, baseViewport.width)));
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas tidak tersedia untuk merender halaman PDF.');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvasContext: ctx, viewport, canvas }).promise;

    let quality = 0.78;
    let dataUrl = canvas.toDataURL('image/jpeg', quality);
    while (dataUrl.length > 260_000 && quality > 0.48) {
      quality -= 0.1;
      dataUrl = canvas.toDataURL('image/jpeg', quality);
    }

    const base64 = dataUrl.split(',')[1] || '';
    const kb = Math.max(1, Math.round((base64.length * 3) / 4 / 1024));

    pages.push({
      pageNumber: pageNum,
      base64,
      mimeType: 'image/jpeg',
      kb,
      text: text.slice(0, 2500),
    });
  }

  await loadingTask.destroy();
  return { pages, totalPageCount, truncated };
}
