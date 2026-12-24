import { jsPDF } from 'jspdf';
import { PrizeItem, PrizeWinnerMap } from '@/data/prizesData';
import { Transaction } from '@/types';
import { attachPdfThumbnailAndMetadata } from '@/lib/pdfThumbnail';

const FONT_STACK =
  '"Inter", "Anek Malayalam Only", "Anek Malayalam", "Noto Sans Malayalam", system-ui, -apple-system, sans-serif';

const WINNER_CLAIM_NOTICE =
  'വിജയികൾ കൂപ്പൺ സഹിതം ഈ നമ്പറീൽ കോണ്ടാക്ട് ചെയ്യുക 9497351377';

// Logical A4 portrait geometry scaled 2x (~208 DPI) for sharp text and fast PDF generation
const PAGE_W = 860;
const PAGE_H = 1216;
const PDF_DPR = 2;
const MARGIN_X = 36;
const MARGIN_TOP = 36;
const MARGIN_BOTTOM = 64;
const CONTENT_W = PAGE_W - MARGIN_X * 2;

let fontsLoadedPromise: Promise<void> | null = null;
const logoImageCache = new Map<string, HTMLImageElement | null>();

function ensureFontsLoaded(): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) {
    return Promise.resolve();
  }
  if (!fontsLoadedPromise) {
    fontsLoadedPromise = (async () => {
      try {
        await Promise.allSettled([
          document.fonts.load('500 12px "Inter"'),
          document.fonts.load('700 12px "Inter"'),
          document.fonts.load('800 20px "Inter"'),
          document.fonts.load('600 12px "Anek Malayalam Only"'),
          document.fonts.load('700 22px "Anek Malayalam Only"'),
          document.fonts.load('600 12px "Anek Malayalam"'),
          document.fonts.load('700 22px "Anek Malayalam"'),
        ]);
        await document.fonts.ready;
      } catch {
        // Fallback cleanly
      }
    })();
  }
  return fontsLoadedPromise;
}

function createA4Canvas(): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = PAGE_W * PDF_DPR;
  canvas.height = PAGE_H * PDF_DPR;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize canvas 2D context for PDF rendering');
  }
  ctx.scale(PDF_DPR, PDF_DPR);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, PAGE_W, PAGE_H);
  ctx.textBaseline = 'top';
  return { canvas, ctx };
}

const DEFAULT_TRUST_LOGO_SVG = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
  `<svg width="200" height="200" viewBox="0 0 500 500" fill="none" xmlns="http://www.w3.org/2000/svg">
    <circle cx="250" cy="250" r="235" fill="white" stroke="#0A3C6E" stroke-width="14"/>
    <path d="M210 215 C230 195, 270 195, 290 215" stroke="#15803d" stroke-width="10" stroke-linecap="round"/>
    <circle cx="250" cy="225" r="16" fill="#881337"/>
    <path d="M250 240 C225 240, 210 220, 215 210 M250 240 C275 240, 290 220, 285 210 M250 236 L250 290 M250 290 C235 305, 230 330, 230 345 M250 290 C265 305, 270 330, 270 345 M250 290 L250 345" stroke="#881337" stroke-width="10" stroke-linecap="round"/>
    <path d="M170 230 C185 200, 220 230, 230 250 C240 270, 250 320, 250 345 C225 345, 190 310, 180 295 C160 265, 150 250, 170 230 Z" fill="#be123c" stroke="#881337" stroke-width="3"/>
    <path d="M330 230 C315 200, 280 230, 270 250 C260 270, 250 320, 250 345 C275 345, 310 310, 320 295 C340 265, 350 250, 330 230 Z" fill="#e11d48" stroke="#be123c" stroke-width="3"/>
    <g transform="translate(0, -48)">
      <path d="M210 160 Q250 115 290 160" fill="#dc2626" stroke="#991b1b" stroke-width="3"/>
      <rect x="210" y="160" width="80" height="15" rx="5" fill="#f59e0b" stroke="#78350f" stroke-width="3"/>
      <path d="M250 82 L250 64 M241 73 L259 73" stroke="#f59e0b" stroke-width="8" stroke-linecap="round"/>
    </g>
  </svg>`
)}`;

function loadImageElement(src: string, useCors = false): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    if (useCors) img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function fetchUrlAsDataUrl(url: string): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const response = await fetch(url, {
      mode: 'cors',
      credentials: 'omit',
      signal: controller.signal,
    });
    if (!response.ok) return null;
    const blob = await response.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function loadLogoImageForCanvas(logoUrl?: string): Promise<HTMLImageElement | null> {
  const cleanUrl = (logoUrl || '').trim();
  const cacheKey = cleanUrl || '__DEFAULT__';
  if (logoImageCache.has(cacheKey)) {
    return logoImageCache.get(cacheKey) || null;
  }

  let resolved: HTMLImageElement | null = null;
  if (cleanUrl) {
    if (cleanUrl.startsWith('data:') || cleanUrl.startsWith('/')) {
      resolved = await loadImageElement(cleanUrl, false);
    } else if (cleanUrl.startsWith('http://') || cleanUrl.startsWith('https://')) {
      const dataUrl = await fetchUrlAsDataUrl(cleanUrl);
      if (dataUrl) {
        resolved = await loadImageElement(dataUrl, false);
      }
      if (!resolved) {
        resolved = await loadImageElement(cleanUrl, true);
      }
    }
  }
  if (!resolved) {
    resolved = await loadImageElement(DEFAULT_TRUST_LOGO_SVG, false);
  }

  if (logoImageCache.size > 8) {
    logoImageCache.clear();
  }
  logoImageCache.set(cacheKey, resolved);
  return resolved;
}

function drawContainImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  boxX: number,
  boxY: number,
  boxSize: number
) {
  const iw = img.naturalWidth || img.width || boxSize;
  const ih = img.naturalHeight || img.height || boxSize;
  if (!iw || !ih) return;
  const scale = Math.min(boxSize / iw, boxSize / ih);
  const dw = iw * scale;
  const dh = ih * scale;
  const dx = boxX + (boxSize - dw) / 2;
  const dy = boxY + (boxSize - dh) / 2;
  ctx.drawImage(img, dx, dy, dw, dh);
}

function wrapTextLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const safe = String(text ?? '').replace(/\r\n/g, '\n');
  if (!safe.trim()) return ['-'];

  const paragraphs = safe.split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    const trimmedPara = para.trim();
    if (!trimmedPara) {
      lines.push('');
      continue;
    }

    const words = trimmedPara.split(/\s+/);
    let currentLine = '';

    for (const word of words) {
      const candidate = currentLine ? `${currentLine} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        currentLine = candidate;
      } else {
        if (currentLine) {
          lines.push(currentLine);
          currentLine = '';
        }
        if (ctx.measureText(word).width > maxWidth) {
          let chunk = '';
          for (const ch of Array.from(word)) {
            const nextChunk = chunk + ch;
            if (ctx.measureText(nextChunk).width > maxWidth && chunk) {
              lines.push(chunk);
              chunk = ch;
            } else {
              chunk = nextChunk;
            }
          }
          currentLine = chunk;
        } else {
          currentLine = word;
        }
      }
    }

    if (currentLine) {
      lines.push(currentLine);
    }
  }

  return lines.length > 0 ? lines : ['-'];
}

interface TableColumn {
  header: string;
  width: number;
  align?: 'left' | 'center' | 'right';
  bold?: boolean;
  color?: string;
}

interface PreparedRow {
  cells: string[][];
  height: number;
  couponPresent: boolean;
  isCollected: boolean;
}

function drawPageFooter(ctx: CanvasRenderingContext2D, pageNum: number, totalPages: number) {
  ctx.save();
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(MARGIN_X, PAGE_H - 52);
  ctx.lineTo(PAGE_W - MARGIN_X, PAGE_H - 52);
  ctx.stroke();

  ctx.font = `700 11.5px ${FONT_STACK}`;
  ctx.fillStyle = '#92400e';
  ctx.textAlign = 'center';
  ctx.fillText(WINNER_CLAIM_NOTICE, PAGE_W / 2, PAGE_H - 44);

  ctx.font = `600 10px ${FONT_STACK}`;
  ctx.fillStyle = '#64748b';
  ctx.textAlign = 'left';
  ctx.fillText('St. Casimir Charitable Trust, Kadavoor • Lucky Draw 2026 Winner List', MARGIN_X, PAGE_H - 24);

  ctx.textAlign = 'right';
  ctx.fillText(`Page ${pageNum} of ${totalPages}`, PAGE_W - MARGIN_X, PAGE_H - 24);
  ctx.restore();
}

function drawDocumentHeader(
  ctx: CanvasRenderingContext2D,
  title: string,
  metaLine: string,
  logoImg: HTMLImageElement | null
): number {
  let y = MARGIN_TOP;

  ctx.save();

  const logoSize = 62;
  const textX = logoImg ? MARGIN_X + logoSize + 14 : MARGIN_X;
  const textMaxW = CONTENT_W - (textX - MARGIN_X);

  if (logoImg) {
    ctx.save();
    drawRoundedRectPath(ctx, MARGIN_X, y + 2, logoSize, logoSize, 12);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.clip();
    drawContainImage(ctx, logoImg, MARGIN_X + 4, y + 6, logoSize - 8);
    ctx.restore();
  }

  ctx.textAlign = 'left';

  ctx.font = `800 20px ${FONT_STACK}`;
  ctx.fillStyle = '#0A3C6E';
  ctx.fillText('ST. CASIMIR CHARITABLE TRUST, KADAVOOR', textX, y);
  y += 26;

  ctx.font = `600 12px ${FONT_STACK}`;
  ctx.fillStyle = '#475569';
  ctx.fillText('Kollam, Kerala • Lucky Draw 2026 Official Winner Registry', textX, y);
  y += 20;

  ctx.font = `800 16px ${FONT_STACK}`;
  ctx.fillStyle = '#0f172a';
  ctx.fillText(title, textX, y);
  y += 22;

  ctx.font = `500 11px ${FONT_STACK}`;
  ctx.fillStyle = '#64748b';
  const metaLines = wrapTextLines(ctx, metaLine, textMaxW);
  for (const ml of metaLines) {
    ctx.fillText(ml, textX, y);
    y += 15;
  }

  if (logoImg) {
    y = Math.max(y, MARGIN_TOP + logoSize + 8);
  } else {
    y += 6;
  }

  // Highlighted Malayalam claim contact banner at the top of PDF
  const noticeH = 30;
  ctx.fillStyle = '#FEF3C7';
  ctx.fillRect(MARGIN_X, y, CONTENT_W, noticeH);
  ctx.strokeStyle = '#F59E0B';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(MARGIN_X, y, CONTENT_W, noticeH);
  ctx.font = `700 12px ${FONT_STACK}`;
  ctx.fillStyle = '#92400E';
  ctx.textAlign = 'center';
  ctx.fillText(WINNER_CLAIM_NOTICE, PAGE_W / 2, y + 8);
  y += noticeH + 10;

  ctx.restore();
  return y;
}

function drawTableHeaderRow(ctx: CanvasRenderingContext2D, columns: TableColumn[], y: number): number {
  const headerH = 34;
  ctx.save();
  ctx.fillStyle = '#0A3C6E';
  ctx.fillRect(MARGIN_X, y, CONTENT_W, headerH);

  let x = MARGIN_X;
  ctx.font = `700 14px ${FONT_STACK}`;
  ctx.fillStyle = '#ffffff';

  for (const col of columns) {
    const padX = 8;
    if (col.align === 'center') {
      ctx.textAlign = 'center';
      ctx.fillText(col.header, x + col.width / 2, y + 10);
    } else if (col.align === 'right') {
      ctx.textAlign = 'right';
      ctx.fillText(col.header, x + col.width - padX, y + 10);
    } else {
      ctx.textAlign = 'left';
      ctx.fillText(col.header, x + padX, y + 10);
    }
    x += col.width;
  }

  ctx.restore();
  return y + headerH;
}

export interface ExportWinnerListPdfOptions {
  prizes: PrizeItem[];
  winners: PrizeWinnerMap;
  transactions?: Transaction[];
  filterLabel?: string;
  mode?: 'download' | 'share';
  filename?: string;
  logoUrl?: string;
}

export async function exportWinnerListPDF(options: ExportWinnerListPdfOptions): Promise<void> {
  const {
    prizes,
    winners,
    filterLabel = 'All Prizes',
    mode = 'download',
    filename,
    logoUrl,
  } = options;

  const includeCollected = mode === 'download';

  const [, logoImg] = await Promise.all([
    ensureFontsLoaded(),
    loadLogoImageForCanvas(logoUrl),
  ]);

  // Allow loading spinner to paint before synchronous canvas rendering
  await new Promise<void>((resolve) => setTimeout(resolve, 0));

  const declaredCount = prizes.filter((p) => (winners[p.prize_no]?.couponNumber || '').trim() !== '').length;
  const collectedCount = prizes.filter((p) => Boolean(winners[p.prize_no]?.collected)).length;
  const dateStr = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });

  const pages: Array<{ canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D }> = [];
  const startNewPage = () => {
    const page = createA4Canvas();
    pages.push(page);
    return page;
  };

  let page = startNewPage();
  const metaLine = includeCollected
    ? `Generated: ${dateStr} | Listed: ${prizes.length} Prizes | Declared: ${declaredCount} | Collected: ${collectedCount}`
    : `Generated: ${dateStr} | Listed: ${prizes.length} Prizes | Winners Declared: ${declaredCount}`;
  let y = drawDocumentHeader(
    page.ctx,
    `Lucky Draw 2026 — Winner List (${filterLabel})`,
    metaLine,
    logoImg
  );

  // Total width = 788 (= CONTENT_W = 860 - 72)
  const columns: TableColumn[] = includeCollected
    ? [
        { header: '#', width: 34, align: 'center' },
        { header: 'Prize No.', width: 74, bold: true, color: '#0A3C6E' },
        { header: 'Prize Item', width: 134, bold: true, color: '#0f172a' },
        { header: 'Sponsor Name', width: 214, color: '#065f46' },
        { header: 'Coupon No.', width: 106, align: 'center', bold: true },
        { header: 'Collected Details', width: 226, color: '#334155' },
      ]
    : [
        { header: '#', width: 40, align: 'center' },
        { header: 'Prize No.', width: 96, bold: true, color: '#0A3C6E' },
        { header: 'Prize Item', width: 168, bold: true, color: '#0f172a' },
        { header: 'Sponsor Name', width: 332, color: '#065f46' },
        { header: 'Winner Coupon No.', width: 152, align: 'center', bold: true },
      ];

  const fontSize = 14;
  const lineHeight = 19;
  const padY = 6;

  const preparedRows: PreparedRow[] =
    prizes.length > 0
      ? prizes.map((p, idx) => {
          const entry = winners[p.prize_no];
          const coupon = (entry?.couponNumber || '').trim();
          const couponCell = coupon || 'Pending';
          const isCollected = Boolean(entry?.collected);
          const collectorName = (entry?.collectorName || '').trim();
          const collectorPhone = (entry?.collectorPhone || '').trim();

          const rowVals = [
            String(idx + 1),
            p.prize_no,
            p.prize_item,
            p.display_sponsor || '-',
            couponCell,
          ];

          if (includeCollected) {
            const collectedLines: string[] = [];
            if (isCollected) {
              collectedLines.push('Collected');
              if (collectorName) collectedLines.push(collectorName);
              if (collectorPhone) collectedLines.push(collectorPhone);
            } else if (collectorName || collectorPhone) {
              collectedLines.push('Not Collected');
              if (collectorName) collectedLines.push(collectorName);
              if (collectorPhone) collectedLines.push(collectorPhone);
            } else {
              collectedLines.push('Pending');
            }
            rowVals.push(collectedLines.join('\n'));
          }

          let maxLines = 1;
          const cells = columns.map((col, cIdx) => {
            page.ctx.font = `${col.bold ? '700' : '500'} ${fontSize}px ${FONT_STACK}`;
            const wrapped = wrapTextLines(page.ctx, rowVals[cIdx], col.width - 16);
            if (wrapped.length > maxLines) maxLines = wrapped.length;
            return wrapped;
          });

          return {
            cells,
            height: Math.max(30, maxLines * lineHeight + padY * 2),
            couponPresent: Boolean(coupon),
            isCollected,
          };
        })
      : [
          {
            cells: includeCollected
              ? [['-'], ['-'], ['No prizes'], ['No matching records found'], ['-'], ['-']]
              : [['-'], ['-'], ['No prizes'], ['No matching records found'], ['-']],
            height: 32,
            couponPresent: false,
            isCollected: false,
          },
        ];

  y = drawTableHeaderRow(page.ctx, columns, y);

  preparedRows.forEach((row, idx) => {
    if (y + row.height > PAGE_H - MARGIN_BOTTOM) {
      page = startNewPage();
      y = drawTableHeaderRow(page.ctx, columns, MARGIN_TOP);
    }

    const ctx = page.ctx;
    ctx.save();
    ctx.fillStyle =
      includeCollected && row.isCollected
        ? '#f1f5f9'
        : row.couponPresent
          ? '#ecfdf5'
          : idx % 2 === 1
            ? '#f8fafc'
            : '#ffffff';
    ctx.fillRect(MARGIN_X, y, CONTENT_W, row.height);

    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 0.75;
    ctx.strokeRect(MARGIN_X, y, CONTENT_W, row.height);

    let x = MARGIN_X;
    for (let cIdx = 0; cIdx < columns.length; cIdx++) {
      const col = columns[cIdx];
      const lines = row.cells[cIdx];

      if (cIdx > 0) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + row.height);
        ctx.stroke();
      }

      const isCouponCol = cIdx === 4;
      const isCollectedCol = includeCollected && cIdx === 5;
      ctx.font = `${col.bold ? '700' : isCollectedCol && row.isCollected ? '600' : '500'} ${fontSize}px ${FONT_STACK}`;
      ctx.fillStyle = isCouponCol
        ? row.couponPresent
          ? '#065f46'
          : '#94a3b8'
        : isCollectedCol
          ? row.isCollected
            ? '#1e293b'
            : '#94a3b8'
          : col.color || '#0f172a';

      const totalTextH = lines.length * lineHeight;
      const startY = y + Math.max(padY, Math.floor((row.height - totalTextH) / 2));

      for (let lIdx = 0; lIdx < lines.length; lIdx++) {
        const lineY = startY + lIdx * lineHeight;
        if (col.align === 'center') {
          ctx.textAlign = 'center';
          ctx.fillText(lines[lIdx], x + col.width / 2, lineY);
        } else if (col.align === 'right') {
          ctx.textAlign = 'right';
          ctx.fillText(lines[lIdx], x + col.width - 8, lineY);
        } else {
          ctx.textAlign = 'left';
          ctx.fillText(lines[lIdx], x + 8, lineY);
        }
      }

      x += col.width;
    }

    ctx.restore();
    y += row.height;
  });

  const totalPages = pages.length;
  pages.forEach((p, idx) => drawPageFooter(p.ctx, idx + 1, totalPages));

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  attachPdfThumbnailAndMetadata(pdf, pages[0]?.canvas, {
    title: `St. Casimir Lucky Draw 2026 — Winner List (${filterLabel})`,
    subject: `Lucky Draw 2026 Official Winner Registry (${declaredCount} winners declared)`,
  });
  const jpegQuality = mode === 'share' ? 0.8 : 0.9;
  pages.forEach((p, idx) => {
    if (idx > 0) pdf.addPage();
    // JPEG embeds natively via DCTDecode without JS PNG re-encoding (10x+ faster & smaller)
    const imgData = p.canvas.toDataURL('image/jpeg', jpegQuality);
    pdf.addImage(imgData, 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
    // Free canvas backing store immediately to keep mobile memory low
    p.canvas.width = 0;
    p.canvas.height = 0;
  });

  const safeName =
    filename || `StCasimir_LuckyDraw2026_WinnerList_${new Date().toISOString().slice(0, 10)}.pdf`;

  if (mode === 'share') {
    const pdfBlob = pdf.output('blob');
    const pdfFile = new File([pdfBlob], safeName, { type: 'application/pdf' });
    if (navigator.share && navigator.canShare && navigator.canShare({ files: [pdfFile] })) {
      try {
        await navigator.share({
          files: [pdfFile],
          title: 'St. Casimir Lucky Draw 2026 — Winner List',
          text: `St. Casimir Charitable Trust • Lucky Draw 2026 Winner List (${declaredCount} winners declared)\n${WINNER_CLAIM_NOTICE}`,
        });
        return;
      } catch (shareErr: any) {
        if (shareErr?.name === 'AbortError') return;
        console.warn('Native PDF share failed, falling back to download:', shareErr);
      }
    }
  }

  pdf.save(safeName);
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

const WINNER_CARD_TEMPLATE_URL = '/assets/aistudio/winner_card_template.jpg';
const winnerCardTemplateCache = new Map<string, HTMLImageElement>();

async function loadWinnerCardTemplate(): Promise<HTMLImageElement | null> {
  const cached = winnerCardTemplateCache.get(WINNER_CARD_TEMPLATE_URL);
  if (cached && cached.complete && cached.naturalWidth > 0) {
    return cached;
  }
  const img = await loadImageElement(WINNER_CARD_TEMPLATE_URL, false);
  if (img && img.naturalWidth > 0) {
    winnerCardTemplateCache.set(WINNER_CARD_TEMPLATE_URL, img);
    return img;
  }
  return null;
}

function wrapBalancedLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  targetLines?: number
): string[] {
  const wrapped = wrapTextLines(ctx, text, maxWidth);
  if (!targetLines || wrapped.length <= 1 || targetLines < 2) {
    return wrapped;
  }
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length < targetLines) {
    return wrapped;
  }

  // Try balanced 2-line split for crisp certificate aesthetics
  if (targetLines === 2) {
    let bestLines: string[] | null = null;
    let bestDiff = Infinity;
    for (let i = 1; i < words.length; i++) {
      const l1 = words.slice(0, i).join(' ');
      const l2 = words.slice(i).join(' ');
      const w1 = ctx.measureText(l1).width;
      const w2 = ctx.measureText(l2).width;
      if (w1 <= maxWidth && w2 <= maxWidth) {
        const diff = Math.abs(w1 - w2);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestLines = [l1, l2];
        }
      }
    }
    if (bestLines) return bestLines;
  }

  return wrapped;
}

interface FitTextOptions {
  text: string;
  maxWidth: number;
  maxHeight: number;
  maxFontSize: number;
  minFontSize: number;
  minSingleLineFontSize?: number;
  fontWeight: string | number;
  maxLines: number;
  lineHeightRatio: number;
}

interface FittedTextResult {
  fontSize: number;
  lineHeight: number;
  lines: string[];
}

function fitTextInBox(ctx: CanvasRenderingContext2D, opts: FitTextOptions): FittedTextResult {
  const safeText = String(opts.text || '').replace(/\s+/g, ' ').trim() || '-';
  const minSingle = opts.minSingleLineFontSize ?? Math.max(opts.minFontSize, Math.round(opts.maxFontSize * 0.58));

  // 1. Prefer a crisp single line down to minSingleLineFontSize
  for (let fs = opts.maxFontSize; fs >= minSingle; fs -= 1) {
    ctx.font = `${opts.fontWeight} ${fs}px ${FONT_STACK}`;
    const lineHeight = fs * opts.lineHeightRatio;
    if (ctx.measureText(safeText).width <= opts.maxWidth && lineHeight <= opts.maxHeight) {
      return { fontSize: fs, lineHeight, lines: [safeText] };
    }
  }

  // 2. Wrap up to maxLines while keeping the largest readable font that fits cleanly inside both width & height
  if (opts.maxLines > 1) {
    const startFs = Math.min(
      opts.maxFontSize,
      Math.max(opts.minFontSize, Math.floor(opts.maxHeight / (2 * opts.lineHeightRatio)) + 6)
    );
    for (let fs = startFs; fs >= opts.minFontSize; fs -= 1) {
      ctx.font = `${opts.fontWeight} ${fs}px ${FONT_STACK}`;
      const lineHeight = fs * opts.lineHeightRatio;
      const maxFitLines = Math.min(opts.maxLines, Math.floor(opts.maxHeight / lineHeight));
      if (maxFitLines < 1) continue;

      const lines =
        maxFitLines === 2
          ? wrapBalancedLines(ctx, safeText, opts.maxWidth, 2)
          : wrapTextLines(ctx, safeText, opts.maxWidth);

      const allFitWidth = lines.every((l) => ctx.measureText(l).width <= opts.maxWidth + 0.5);
      const totalH = lines.length * lineHeight;
      if (allFitWidth && lines.length <= maxFitLines && totalH <= opts.maxHeight + 0.5) {
        return { fontSize: fs, lineHeight, lines };
      }
    }
  }

  // 3. Final safety shrink so even unusually long strings never overflow outside the design
  let fallbackFs = opts.minFontSize;
  while (fallbackFs >= 9) {
    ctx.font = `${opts.fontWeight} ${fallbackFs}px ${FONT_STACK}`;
    const lineHeight = fallbackFs * opts.lineHeightRatio;
    const lines = wrapTextLines(ctx, safeText, opts.maxWidth);
    const totalH = lines.length * lineHeight;
    if (totalH <= opts.maxHeight + 0.5) {
      return { fontSize: fallbackFs, lineHeight, lines };
    }
    fallbackFs -= 1;
  }

  const finalFs = 9;
  ctx.font = `${opts.fontWeight} ${finalFs}px ${FONT_STACK}`;
  const finalLh = finalFs * 1.1;
  const finalLines = wrapTextLines(ctx, safeText, opts.maxWidth);
  return { fontSize: finalFs, lineHeight: finalLh, lines: finalLines };
}

function drawFittedLinesCentered(
  ctx: CanvasRenderingContext2D,
  fitted: FittedTextResult,
  cx: number,
  cy: number,
  fontWeight: string | number
) {
  ctx.font = `${fontWeight} ${fitted.fontSize}px ${FONT_STACK}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const totalH = fitted.lines.length * fitted.lineHeight;
  const startY = cy - totalH / 2 + fitted.lineHeight / 2;
  for (let i = 0; i < fitted.lines.length; i++) {
    ctx.fillText(fitted.lines[i], cx, startY + i * fitted.lineHeight);
  }
}

export interface WinnerCardOptions {
  prizeNo: string;
  prizeItem: string;
  displaySponsor: string;
  couponNumber: string;
  collected?: boolean;
  logoUrl?: string;
}

const WINNER_CARD_W = 1171;
const WINNER_CARD_H = 1343;

function renderWinnerCardCanvas(
  options: WinnerCardOptions,
  templateImg: HTMLImageElement | null
): {
  canvas: HTMLCanvasElement;
  cleanPrizeNo: string;
  cleanPrizeItem: string;
  cleanCoupon: string;
  cleanSponsor: string;
} | null {
  const { prizeNo, prizeItem, displaySponsor, couponNumber, collected } = options;

  const cleanPrizeNo = (prizeNo || '').trim().toUpperCase();
  const cleanPrizeItem = (prizeItem || '').trim().toUpperCase();
  const cleanCoupon = (couponNumber || '').trim();
  const cleanSponsor = (displaySponsor || '-').trim();
  const hasMalayalamSponsor = /[\u0D00-\u0D7F]/.test(cleanSponsor);

  const canvas = document.createElement('canvas');
  canvas.width = WINNER_CARD_W;
  canvas.height = WINNER_CARD_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  if (templateImg) {
    ctx.drawImage(templateImg, 0, 0, WINNER_CARD_W, WINNER_CARD_H);
  } else {
    // Fallback royal-navy & cream layout if image asset fails to load
    const bg = ctx.createLinearGradient(0, 0, WINNER_CARD_W, WINNER_CARD_H);
    bg.addColorStop(0, '#041B38');
    bg.addColorStop(0.5, '#0A3C6E');
    bg.addColorStop(1, '#041B38');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, WINNER_CARD_W, WINNER_CARD_H);

    drawRoundedRectPath(ctx, 470, 495, 250, 56, 20);
    ctx.fillStyle = '#FCD34D';
    ctx.fill();

    drawRoundedRectPath(ctx, 180, 578, 840, 80, 40);
    ctx.fillStyle = '#062344';
    ctx.fill();
    ctx.strokeStyle = '#FCD34D';
    ctx.lineWidth = 4;
    ctx.stroke();

    drawRoundedRectPath(ctx, 50, 748, 1070, 316, 36);
    ctx.fillStyle = '#FFF8E7';
    ctx.fill();
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 6;
    ctx.stroke();
  }

  // Update top-right pill badge: red COLLECTED when marked collected, gold PENDING DRAW when pending
  if (collected) {
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 2;
    drawRoundedRectPath(ctx, 882, 70, 240, 64, 32);
    const collectedGrad = ctx.createLinearGradient(882, 70, 882, 134);
    collectedGrad.addColorStop(0, '#DC2626');
    collectedGrad.addColorStop(0.55, '#B91C1C');
    collectedGrad.addColorStop(1, '#991B1B');
    ctx.fillStyle = collectedGrad;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    const collectedFit = fitTextInBox(ctx, {
      text: 'COLLECTED',
      maxWidth: 210,
      maxHeight: 40,
      maxFontSize: 28,
      minFontSize: 18,
      fontWeight: 900,
      maxLines: 1,
      lineHeightRatio: 1.05,
    });
    ctx.fillStyle = '#FFFFFF';
    drawFittedLinesCentered(ctx, collectedFit, 1002, 103, 900);
    ctx.restore();
  } else if (!cleanCoupon && templateImg) {
    ctx.save();
    drawRoundedRectPath(ctx, 882, 70, 240, 64, 32);
    const pendingGrad = ctx.createLinearGradient(882, 70, 882, 134);
    pendingGrad.addColorStop(0, '#FEF08A');
    pendingGrad.addColorStop(0.55, '#F59E0B');
    pendingGrad.addColorStop(1, '#D97706');
    ctx.fillStyle = pendingGrad;
    ctx.fill();
    ctx.strokeStyle = '#451A03';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    const pendingFit = fitTextInBox(ctx, {
      text: 'PENDING DRAW',
      maxWidth: 210,
      maxHeight: 40,
      maxFontSize: 27,
      minFontSize: 16,
      fontWeight: 900,
      maxLines: 1,
      lineHeightRatio: 1.05,
    });
    ctx.fillStyle = '#1C0D00';
    drawFittedLinesCentered(ctx, pendingFit, 1002, 103, 900);
    ctx.restore();
  }

  // Red diagonal "COLLECTED" watermark inside the cream coupon/sponsor banner when marked collected
  // Drawn behind coupon number & sponsor name so all winner details remain crisp and fully legible
  if (collected) {
    ctx.save();
    drawRoundedRectPath(ctx, 56, 758, 1059, 300, 30);
    ctx.clip();

    ctx.translate(585, 912);
    ctx.rotate((-11 * Math.PI) / 180);

    const watermarkText = 'COLLECTED';
    const watermarkFontSize = 102;
    ctx.font = `900 ${watermarkFontSize}px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const textWidth = ctx.measureText(watermarkText).width;
    const boxW = Math.min(820, textWidth + 72);
    const boxH = 136;

    // Double rubber-stamp border
    drawRoundedRectPath(ctx, -boxW / 2, -boxH / 2, boxW, boxH, 16);
    ctx.strokeStyle = 'rgba(220, 38, 38, 0.24)';
    ctx.lineWidth = 6;
    ctx.stroke();

    drawRoundedRectPath(ctx, -boxW / 2 + 11, -boxH / 2 + 11, boxW - 22, boxH - 22, 10);
    ctx.strokeStyle = 'rgba(185, 28, 28, 0.18)';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Translucent red watermark text
    ctx.fillStyle = 'rgba(220, 38, 38, 0.22)';
    ctx.fillText(watermarkText, 0, 3, boxW - 44);
    ctx.restore();
  }

  // 1. Prize Number — Gold Ribbon Slot (replaces "111TH PRIZE")
  ctx.save();
  const prizeNoFit = fitTextInBox(ctx, {
    text: cleanPrizeNo || '-',
    maxWidth: 236,
    maxHeight: 46,
    maxFontSize: 34,
    minFontSize: 14,
    minSingleLineFontSize: 20,
    fontWeight: 900,
    maxLines: 2,
    lineHeightRatio: 1.06,
  });
  ctx.shadowColor = 'rgba(255, 248, 200, 0.5)';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 1;
  ctx.fillStyle = '#1A1002';
  drawFittedLinesCentered(ctx, prizeNoFit, 596, 523, 900);
  ctx.restore();

  // 2. Prize Name — Dark Navy Plaque Slot (replaces "FRIDGE (DOUBLE DOOR)")
  ctx.save();
  const prizeItemFit = fitTextInBox(ctx, {
    text: cleanPrizeItem || '-',
    maxWidth: 735,
    maxHeight: 68,
    maxFontSize: 54,
    minFontSize: 18,
    minSingleLineFontSize: 32,
    fontWeight: 900,
    maxLines: 2,
    lineHeightRatio: 1.08,
  });
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 2;
  ctx.fillStyle = '#FFFFFF';
  drawFittedLinesCentered(ctx, prizeItemFit, 600, 618, 900);
  ctx.restore();

  // 3. Winner Coupon Number — Cream Card Center Slot (replaces "0000")
  ctx.save();
  const couponText = cleanCoupon || 'Pending';
  const couponFit = fitTextInBox(ctx, {
    text: couponText,
    maxWidth: 380,
    maxHeight: 112,
    maxFontSize: 116,
    minFontSize: 22,
    minSingleLineFontSize: 40,
    fontWeight: 900,
    maxLines: 2,
    lineHeightRatio: 1.04,
  });
  const couponGrad = ctx.createLinearGradient(0, 784, 0, 888);
  if (cleanCoupon) {
    couponGrad.addColorStop(0, '#0C5205');
    couponGrad.addColorStop(0.55, '#073B02');
    couponGrad.addColorStop(1, '#021E00');
  } else {
    couponGrad.addColorStop(0, '#B45309');
    couponGrad.addColorStop(1, '#78350F');
  }
  ctx.shadowColor = cleanCoupon ? 'rgba(6, 78, 59, 0.25)' : 'rgba(120, 53, 15, 0.2)';
  ctx.shadowBlur = 4;
  ctx.shadowOffsetY = 2;
  ctx.fillStyle = couponGrad;
  drawFittedLinesCentered(ctx, couponFit, 605, 836, 900);
  ctx.restore();

  // 4. Sponsor Name — Cream Card Bottom Slot
  ctx.save();
  const sponsorWeight = hasMalayalamSponsor ? 700 : 800;
  const sponsorFit = fitTextInBox(ctx, {
    text: cleanSponsor,
    maxWidth: 960,
    maxHeight: 74,
    maxFontSize: hasMalayalamSponsor ? 45 : 44,
    minFontSize: 13,
    minSingleLineFontSize: 28,
    fontWeight: sponsorWeight,
    maxLines: 3,
    lineHeightRatio: hasMalayalamSponsor ? 1.2 : 1.15,
  });
  ctx.fillStyle = '#111111';
  drawFittedLinesCentered(ctx, sponsorFit, 585, 1015, sponsorWeight);
  ctx.restore();

  return { canvas, cleanPrizeNo, cleanPrizeItem, cleanCoupon, cleanSponsor };
}

function triggerFileDownload(blob: Blob, fileName: string) {
  const blobUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.download = fileName;
  link.href = blobUrl;
  document.body.appendChild(link);
  link.click();
  if (link.parentNode) link.parentNode.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(blobUrl), 2500);
}

export async function downloadPreparedFiles(files: File[]): Promise<void> {
  for (let i = 0; i < files.length; i++) {
    triggerFileDownload(files[i], files[i].name);
    if (i < files.length - 1) {
      await new Promise<void>((resolve) => setTimeout(resolve, 220));
    }
  }
}

export async function triggerPreparedFilesShare(
  files: File[],
  title: string,
  text: string
): Promise<'shared' | 'aborted' | 'unavailable' | 'failed'> {
  if (!navigator.share || !navigator.canShare || !navigator.canShare({ files })) {
    return 'unavailable';
  }
  try {
    await navigator.share({ files, title, text });
    return 'shared';
  } catch (err: any) {
    if (err?.name === 'AbortError') return 'aborted';
    return 'failed';
  }
}

export async function shareSingleWinnerCard(options: WinnerCardOptions) {
  const [, templateImg] = await Promise.all([
    ensureFontsLoaded(),
    loadWinnerCardTemplate(),
  ]);

  try {
    const rendered = renderWinnerCardCanvas(options, templateImg);
    if (!rendered) return;
    const { canvas, cleanSponsor, cleanCoupon } = rendered;

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/png')
    );
    canvas.width = 0;
    canvas.height = 0;
    if (!blob) return;

    const safeFileName = `winner_${(options.prizeNo || 'prize').replace(/[^a-zA-Z0-9_-]/g, '_')}.png`;
    const file = new File([blob], safeFileName, { type: 'image/png' });
    const shareTitle = `Merry Christmas! ${options.prizeNo} Winner • ${options.prizeItem}`;
    const shareText = [
      `🎄🎅 *MERRY CHRISTMAS & CONGRATULATIONS! അഭിനന്ദനങ്ങൾ!* 🎁`,
      `${options.prizeNo} - ${options.prizeItem}`,
      `Sponsor: ${cleanSponsor}`,
      `Winner Coupon No: ${cleanCoupon || 'Pending'}`,
      '',
      WINNER_CLAIM_NOTICE,
    ].join('\n');

    const shareStatus = await triggerPreparedFilesShare([file], shareTitle, shareText);
    if (shareStatus === 'shared' || shareStatus === 'aborted') return;

    triggerFileDownload(blob, safeFileName);
  } catch (err) {
    console.error('Failed creating winner card:', err);
  }
}

function buildMultiWinnerCaption(cards: WinnerCardOptions[]): string {
  const header = `🎄🎅 *ST. CASIMIR LUCKY DRAW 2026 — WINNER CARDS (${cards.length})* 🎁`;
  const listLines = cards.slice(0, 15).map((c) => {
    const coupon = (c.couponNumber || '').trim() || 'Pending';
    return `• *${c.prizeNo}* (${c.prizeItem}) — Coupon: *${coupon}*`;
  });
  if (cards.length > 15) {
    listLines.push(`…and ${cards.length - 15} more prize card(s)`);
  }
  return [header, '', ...listLines, '', WINNER_CLAIM_NOTICE].join('\n');
}

export interface MultiWinnerShareResult {
  status: 'shared' | 'downloaded' | 'aborted' | 'needs_gesture' | 'error';
  count: number;
  files?: File[];
  title?: string;
  text?: string;
  error?: string;
}

export async function shareMultipleWinnerCards(
  cards: WinnerCardOptions[],
  onProgress?: (done: number, total: number) => void
): Promise<MultiWinnerShareResult> {
  if (!cards.length) {
    return { status: 'error', count: 0, error: 'Select at least one winner card.' };
  }

  try {
    const [, templateImg] = await Promise.all([
      ensureFontsLoaded(),
      loadWinnerCardTemplate(),
    ]);

    const files: File[] = [];
    for (let i = 0; i < cards.length; i++) {
      const card = cards[i];
      const rendered = renderWinnerCardCanvas(card, templateImg);
      if (rendered) {
        const { canvas } = rendered;
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob((b) => resolve(b), 'image/png')
        );
        canvas.width = 0;
        canvas.height = 0;
        if (blob) {
          const safeFileName = `winner_${(card.prizeNo || `prize_${i + 1}`).replace(/[^a-zA-Z0-9_-]/g, '_')}.png`;
          files.push(new File([blob], safeFileName, { type: 'image/png' }));
        }
      }
      onProgress?.(i + 1, cards.length);
      // Yield briefly to keep UI spinner/progress responsive on mobile
      if (i < cards.length - 1) {
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
      }
    }

    if (!files.length) {
      return { status: 'error', count: 0, error: 'Could not generate winner cards.' };
    }

    const title = `St. Casimir Lucky Draw 2026 — ${files.length} Winner Cards`;
    const text = buildMultiWinnerCaption(cards);

    const canShareFiles = Boolean(
      navigator.share && navigator.canShare && navigator.canShare({ files })
    );

    if (canShareFiles) {
      try {
        await navigator.share({ files, title, text });
        return { status: 'shared', count: files.length };
      } catch (err: any) {
        if (err?.name === 'AbortError') {
          return { status: 'aborted', count: files.length };
        }
        // On mobile browsers, async canvas generation can expire the user gesture before navigator.share runs.
        // Return the prepared files so the UI can show a one-tap "Send Now" button with a fresh gesture.
        if (err?.name === 'NotAllowedError') {
          return { status: 'needs_gesture', count: files.length, files, title, text };
        }
      }
    }

    await downloadPreparedFiles(files);
    return { status: 'downloaded', count: files.length };
  } catch (err) {
    console.error('Failed sharing multiple winner cards:', err);
    return { status: 'error', count: 0, error: 'Failed generating selected winner cards.' };
  }
}

export async function exportMultipleWinnerCardsPdf(
  cards: WinnerCardOptions[],
  mode: 'share' | 'download' = 'share',
  onProgress?: (done: number, total: number) => void
): Promise<MultiWinnerShareResult> {
  if (!cards.length) {
    return { status: 'error', count: 0, error: 'Select at least one winner card.' };
  }

  try {
    const [, templateImg] = await Promise.all([
      ensureFontsLoaded(),
      loadWinnerCardTemplate(),
    ]);

    // Exact card aspect ratio (1171 x 1343) for full-bleed winner card pages
    const pdfPageW = 180;
    const pdfPageH = Math.round(((pdfPageW * WINNER_CARD_H) / WINNER_CARD_W) * 10) / 10;

    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: [pdfPageW, pdfPageH],
      compress: true,
    });

    let addedPages = 0;
    for (let i = 0; i < cards.length; i++) {
      const rendered = renderWinnerCardCanvas(cards[i], templateImg);
      if (rendered) {
        const { canvas } = rendered;
        if (addedPages === 0) {
          attachPdfThumbnailAndMetadata(pdf, canvas, {
            title: `St. Casimir Lucky Draw 2026 — ${cards.length} Winner Cards`,
            subject: `Winner Cards Collection (${cards.length} prizes)`,
          });
        } else {
          pdf.addPage([pdfPageW, pdfPageH], 'portrait');
        }
        const imgData = canvas.toDataURL('image/jpeg', 0.88);
        pdf.addImage(imgData, 'JPEG', 0, 0, pdfPageW, pdfPageH, undefined, 'FAST');
        canvas.width = 0;
        canvas.height = 0;
        addedPages++;
      }
      onProgress?.(i + 1, cards.length);
      if (i < cards.length - 1) {
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
      }
    }

    if (addedPages === 0) {
      return { status: 'error', count: 0, error: 'Could not generate winner cards PDF.' };
    }

    const safeName = `StCasimir_WinnerCards_${addedPages}_${new Date().toISOString().slice(0, 10)}.pdf`;
    const title = `St. Casimir Lucky Draw 2026 — ${addedPages} Winner Cards`;
    const text = buildMultiWinnerCaption(cards);

    if (mode === 'share') {
      const pdfBlob = pdf.output('blob');
      const pdfFile = new File([pdfBlob], safeName, { type: 'application/pdf' });
      const canShareFile = Boolean(
        navigator.share && navigator.canShare && navigator.canShare({ files: [pdfFile] })
      );
      if (canShareFile) {
        try {
          await navigator.share({ files: [pdfFile], title, text });
          return { status: 'shared', count: addedPages };
        } catch (err: any) {
          if (err?.name === 'AbortError') {
            return { status: 'aborted', count: addedPages };
          }
          if (err?.name === 'NotAllowedError') {
            return { status: 'needs_gesture', count: addedPages, files: [pdfFile], title, text };
          }
        }
      }
      triggerFileDownload(pdfBlob, safeName);
      return { status: 'downloaded', count: addedPages };
    }

    pdf.save(safeName);
    return { status: 'downloaded', count: addedPages };
  } catch (err) {
    console.error('Failed creating winner cards PDF:', err);
    return { status: 'error', count: 0, error: 'Failed generating winner cards PDF.' };
  }
}



