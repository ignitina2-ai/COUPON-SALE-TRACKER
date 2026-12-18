import { jsPDF } from 'jspdf';
import { PrizeItem, PrizeWinnerMap } from '@/data/prizesData';
import { Transaction } from '@/types';

const FONT_STACK =
  '"Inter", "Anek Malayalam Only", "Anek Malayalam", "Noto Sans Malayalam", system-ui, -apple-system, sans-serif';

const WINNER_CLAIM_NOTICE =
  'വിജയികൾ കൂപ്പൺ സഹിതം ഈ നമ്പറീൽ കോണ്ടാക്ട് ചെയ്യുക 9497351377';

// Logical A4 portrait geometry scaled 3x (~312 DPI) for crisp, print-grade PDF clarity
const PAGE_W = 860;
const PAGE_H = 1216;
const PDF_DPR = 3;
const MARGIN_X = 36;
const MARGIN_TOP = 36;
const MARGIN_BOTTOM = 64;
const CONTENT_W = PAGE_W - MARGIN_X * 2;

async function ensureFontsLoaded(): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  try {
    await Promise.allSettled([
      document.fonts.load('400 12px "Inter"'),
      document.fonts.load('500 12px "Inter"'),
      document.fonts.load('600 14px "Inter"'),
      document.fonts.load('700 16px "Inter"'),
      document.fonts.load('800 22px "Inter"'),
      document.fonts.load('900 28px "Inter"'),
      document.fonts.load('500 12px "Anek Malayalam Only"'),
      document.fonts.load('600 14px "Anek Malayalam Only"'),
      document.fonts.load('700 22px "Anek Malayalam Only"'),
      document.fonts.load('800 26px "Anek Malayalam Only"'),
      document.fonts.load('500 12px "Anek Malayalam"'),
      document.fonts.load('600 14px "Anek Malayalam"'),
      document.fonts.load('700 22px "Anek Malayalam"'),
      document.fonts.load('800 26px "Anek Malayalam"'),
    ]);
    await document.fonts.ready;
  } catch {
    // Fallback cleanly
  }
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
  metaLine: string
): number {
  let y = MARGIN_TOP;

  ctx.save();
  ctx.textAlign = 'left';

  ctx.font = `800 20px ${FONT_STACK}`;
  ctx.fillStyle = '#0A3C6E';
  ctx.fillText('ST. CASIMIR CHARITABLE TRUST, KADAVOOR', MARGIN_X, y);
  y += 26;

  ctx.font = `600 12px ${FONT_STACK}`;
  ctx.fillStyle = '#475569';
  ctx.fillText('Kollam, Kerala • Lucky Draw 2026 Official Winner Registry', MARGIN_X, y);
  y += 20;

  ctx.font = `800 16px ${FONT_STACK}`;
  ctx.fillStyle = '#0f172a';
  ctx.fillText(title, MARGIN_X, y);
  y += 22;

  ctx.font = `500 11px ${FONT_STACK}`;
  ctx.fillStyle = '#64748b';
  const metaLines = wrapTextLines(ctx, metaLine, CONTENT_W);
  for (const ml of metaLines) {
    ctx.fillText(ml, MARGIN_X, y);
    y += 15;
  }

  y += 6;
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
  const headerH = 30;
  ctx.save();
  ctx.fillStyle = '#0A3C6E';
  ctx.fillRect(MARGIN_X, y, CONTENT_W, headerH);

  let x = MARGIN_X;
  ctx.font = `700 12px ${FONT_STACK}`;
  ctx.fillStyle = '#ffffff';

  for (const col of columns) {
    const padX = 8;
    if (col.align === 'center') {
      ctx.textAlign = 'center';
      ctx.fillText(col.header, x + col.width / 2, y + 9);
    } else if (col.align === 'right') {
      ctx.textAlign = 'right';
      ctx.fillText(col.header, x + col.width - padX, y + 9);
    } else {
      ctx.textAlign = 'left';
      ctx.fillText(col.header, x + padX, y + 9);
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
}

export async function exportWinnerListPDF(options: ExportWinnerListPdfOptions): Promise<void> {
  await ensureFontsLoaded();

  const {
    prizes,
    winners,
    filterLabel = 'All Prizes',
    mode = 'download',
    filename,
  } = options;

  const declaredCount = prizes.filter((p) => (winners[p.prize_no]?.couponNumber || '').trim() !== '').length;
  const dateStr = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });

  const pages: Array<{ canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D }> = [];
  const startNewPage = () => {
    const page = createA4Canvas();
    pages.push(page);
    return page;
  };

  let page = startNewPage();
  let y = drawDocumentHeader(
    page.ctx,
    `Lucky Draw 2026 — Winner List (${filterLabel})`,
    `Generated: ${dateStr} | Listed: ${prizes.length} Prizes | Winners Declared: ${declaredCount}`
  );

  // Total width = 788 (= CONTENT_W = 860 - 72)
  const columns: TableColumn[] = [
    { header: '#', width: 38, align: 'center' },
    { header: 'Prize No.', width: 88, bold: true, color: '#0A3C6E' },
    { header: 'Prize Item', width: 164, bold: true, color: '#0f172a' },
    { header: 'Sponsor Name', width: 368, color: '#065f46' },
    { header: 'Winner Coupon No.', width: 130, align: 'center', bold: true },
  ];

  const fontSize = 12;
  const lineHeight = 16;
  const padY = 6;

  const preparedRows: PreparedRow[] =
    prizes.length > 0
      ? prizes.map((p, idx) => {
          const coupon = (winners[p.prize_no]?.couponNumber || '').trim();
          const couponCell = coupon || 'Pending';

          const rowVals = [
            String(idx + 1),
            p.prize_no,
            p.prize_item,
            p.display_sponsor || '-',
            couponCell,
          ];

          let maxLines = 1;
          const cells = columns.map((col, cIdx) => {
            page.ctx.font = `${col.bold ? '700' : '500'} ${fontSize}px ${FONT_STACK}`;
            const wrapped = wrapTextLines(page.ctx, rowVals[cIdx], col.width - 16);
            if (wrapped.length > maxLines) maxLines = wrapped.length;
            return wrapped;
          });

          return {
            cells,
            height: Math.max(26, maxLines * lineHeight + padY * 2),
            couponPresent: Boolean(coupon),
          };
        })
      : [
          {
            cells: [['-'], ['-'], ['No prizes'], ['No matching records found'], ['-']],
            height: 28,
            couponPresent: false,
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
    ctx.fillStyle = row.couponPresent ? '#ecfdf5' : idx % 2 === 1 ? '#f8fafc' : '#ffffff';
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
      ctx.font = `${col.bold ? '700' : '500'} ${fontSize}px ${FONT_STACK}`;
      ctx.fillStyle = isCouponCol
        ? row.couponPresent
          ? '#065f46'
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

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  pages.forEach((p, idx) => {
    if (idx > 0) pdf.addPage();
    const imgData = p.canvas.toDataURL('image/png');
    pdf.addImage(imgData, 'PNG', 0, 0, 210, 297, undefined, 'NONE');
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

function drawFourPointStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number
) {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (Math.PI / 4) * i - Math.PI / 2;
    const px = cx + Math.cos(angle) * r;
    const py = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
}

function drawTrophyCrest(ctx: CanvasRenderingContext2D, cx: number, cy: number) {
  ctx.save();
  // Circular gold medallion backing
  const badgeGrad = ctx.createLinearGradient(cx - 28, cy - 28, cx + 28, cy + 28);
  badgeGrad.addColorStop(0, '#FDE68A');
  badgeGrad.addColorStop(0.5, '#F59E0B');
  badgeGrad.addColorStop(1, '#B45309');
  ctx.fillStyle = badgeGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, 28, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Trophy cup silhouette inside medallion
  ctx.fillStyle = '#062344';
  ctx.beginPath();
  ctx.moveTo(cx - 11, cy - 11);
  ctx.lineTo(cx + 11, cy - 11);
  ctx.lineTo(cx + 8, cy + 2);
  ctx.quadraticCurveTo(cx, cy + 8, cx - 8, cy + 2);
  ctx.closePath();
  ctx.fill();

  // Left & right handles
  ctx.strokeStyle = '#062344';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(cx - 11, cy - 5, 4.5, Math.PI * 0.5, Math.PI * 1.5);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx + 11, cy - 5, 4.5, -Math.PI * 0.5, Math.PI * 0.5);
  ctx.stroke();

  // Stem & base
  ctx.fillRect(cx - 2.5, cy + 4, 5, 7);
  ctx.fillRect(cx - 8, cy + 10, 16, 3.5);
  ctx.restore();
}

export async function shareSingleWinnerCard(options: {
  prizeNo: string;
  prizeItem: string;
  displaySponsor: string;
  couponNumber: string;
  buyerName?: string;
  buyerArea?: string;
}) {
  await ensureFontsLoaded();

  const { prizeNo, prizeItem, displaySponsor, couponNumber, buyerName, buyerArea } = options;
  const cleanCoupon = (couponNumber || '').trim();
  const sellerLabel = buyerName ? `${buyerName}${buyerArea ? ` (${buyerArea})` : ''}` : '';

  // 760px logical x 2x DPR = 1520px crisp HD PNG (keeps WhatsApp/mobile share free of downscale blur)
  const CARD_W = 760;
  const INNER_PAD = 40;
  const CONTENT_BOX_W = CARD_W - INNER_PAD * 2;
  const WHITE_CARD_PAD = 30;
  const WHITE_CARD_INNER_W = CONTENT_BOX_W - WHITE_CARD_PAD * 2;

  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d');
  if (!mCtx) return;

  mCtx.font = `900 32px ${FONT_STACK}`;
  const prizeItemLines = wrapTextLines(mCtx, prizeItem, CONTENT_BOX_W - 16);
  const prizeItemBlockH = prizeItemLines.length * 40;

  mCtx.font = `700 23px ${FONT_STACK}`;
  const sponsorLines = wrapTextLines(mCtx, displaySponsor || '-', WHITE_CARD_INNER_W - 12);
  const sponsorBlockH = sponsorLines.length * 32;

  mCtx.font = `700 21px ${FONT_STACK}`;
  const sellerLines = sellerLabel ? wrapTextLines(mCtx, sellerLabel, WHITE_CARD_INNER_W - 12) : [];
  const sellerBlockH = sellerLines.length > 0 ? 22 + 22 + sellerLines.length * 28 : 0;

  mCtx.font = `700 21px ${FONT_STACK}`;
  const noticeLines = wrapTextLines(mCtx, WINNER_CLAIM_NOTICE, CONTENT_BOX_W - 44);
  const noticeBoxH = Math.max(74, noticeLines.length * 30 + 30);

  const headerH = 78;
  const congratsBannerH = 112;
  const prizeMetaH = 40 + 14 + prizeItemBlockH;
  const couponSpotH = 110;
  const whiteCardH =
    WHITE_CARD_PAD +
    couponSpotH +
    24 +
    20 +
    10 +
    sponsorBlockH +
    sellerBlockH +
    WHITE_CARD_PAD;
  const footerH = 28;

  const CARD_H =
    38 +
    headerH +
    22 +
    congratsBannerH +
    24 +
    prizeMetaH +
    24 +
    whiteCardH +
    22 +
    noticeBoxH +
    22 +
    footerH +
    32;

  const DPR = 2;
  const canvas = document.createElement('canvas');
  canvas.width = CARD_W * DPR;
  canvas.height = CARD_H * DPR;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.scale(DPR, DPR);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.textBaseline = 'top';

  try {
    // 1. Deep Royal Navy & Sapphire celebratory background
    const bgGrad = ctx.createLinearGradient(0, 0, CARD_W, CARD_H);
    bgGrad.addColorStop(0, '#041B38');
    bgGrad.addColorStop(0.5, '#093869');
    bgGrad.addColorStop(1, '#052247');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, CARD_W, CARD_H);

    // Top radial golden celebration glow
    const glowGrad = ctx.createRadialGradient(CARD_W / 2, 195, 16, CARD_W / 2, 195, 390);
    glowGrad.addColorStop(0, 'rgba(251, 191, 36, 0.22)');
    glowGrad.addColorStop(0.65, 'rgba(23, 131, 193, 0.10)');
    glowGrad.addColorStop(1, 'rgba(4, 27, 56, 0)');
    ctx.fillStyle = glowGrad;
    ctx.fillRect(0, 0, CARD_W, CARD_H);

    // Crisp vector golden stars
    const sparkles: Array<[number, number, number, number]> = [
      [74, 152, 10, 0.6],
      [126, 212, 6.5, 0.45],
      [96, 282, 8, 0.38],
      [684, 156, 10, 0.6],
      [634, 216, 6.5, 0.45],
      [664, 286, 8, 0.38],
    ];
    for (const [sx, sy, sr, alpha] of sparkles) {
      ctx.fillStyle = `rgba(253, 224, 71, ${alpha})`;
      drawFourPointStar(ctx, sx, sy, sr, sr * 0.38);
    }

    // Crisp outer & inner golden borders
    const outerGrad = ctx.createLinearGradient(0, 0, CARD_W, CARD_H);
    outerGrad.addColorStop(0, '#FDE68A');
    outerGrad.addColorStop(0.5, '#F59E0B');
    outerGrad.addColorStop(1, '#FDE68A');

    drawRoundedRectPath(ctx, 14, 14, CARD_W - 28, CARD_H - 28, 28);
    ctx.strokeStyle = outerGrad;
    ctx.lineWidth = 3;
    ctx.stroke();

    drawRoundedRectPath(ctx, 23, 23, CARD_W - 46, CARD_H - 46, 21);
    ctx.strokeStyle = 'rgba(253, 230, 138, 0.3)';
    ctx.lineWidth = 1.25;
    ctx.stroke();

    let y = 38;

    // 2. Top Institution Header Row
    drawTrophyCrest(ctx, INNER_PAD + 28, y + 29);

    ctx.textAlign = 'left';
    ctx.font = `800 13.5px ${FONT_STACK}`;
    ctx.fillStyle = '#FDE68A';
    ctx.fillText('ST. CASIMIR CHARITABLE TRUST, KADAVOOR', INNER_PAD + 66, y + 7);

    ctx.font = `800 18.5px ${FONT_STACK}`;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText('LUCKY DRAW 2026 • OFFICIAL WINNER', INNER_PAD + 66, y + 31);

    // Crisp status pill
    const statusText = cleanCoupon ? 'WINNER DECLARED' : 'PENDING DRAW';
    ctx.font = `900 13px ${FONT_STACK}`;
    const statusW = Math.ceil(ctx.measureText(statusText).width) + 28;
    const statusX = CARD_W - INNER_PAD - statusW;
    drawRoundedRectPath(ctx, statusX, y + 12, statusW, 34, 17);
    ctx.fillStyle = cleanCoupon ? '#059669' : '#D97706';
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(statusText, statusX + statusW / 2, y + 22);

    y += headerH;

    // Divider line
    ctx.strokeStyle = 'rgba(253, 230, 138, 0.28)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(INNER_PAD, y - 8);
    ctx.lineTo(CARD_W - INNER_PAD, y - 8);
    ctx.stroke();

    y += 14;

    // 3. Celebratory CONGRATULATIONS + അഭിനന്ദനങ്ങൾ! Banner
    drawRoundedRectPath(ctx, INNER_PAD, y, CONTENT_BOX_W, congratsBannerH, 20);
    const congratsBg = ctx.createLinearGradient(INNER_PAD, y, INNER_PAD + CONTENT_BOX_W, y + congratsBannerH);
    congratsBg.addColorStop(0, 'rgba(245, 158, 11, 0.28)');
    congratsBg.addColorStop(0.5, 'rgba(253, 224, 71, 0.20)');
    congratsBg.addColorStop(1, 'rgba(245, 158, 11, 0.28)');
    ctx.fillStyle = congratsBg;
    ctx.fill();
    ctx.strokeStyle = '#FCD34D';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.font = `900 28px ${FONT_STACK}`;
    ctx.fillStyle = '#FEF08A';
    ctx.fillText('★  CONGRATULATIONS!  ★', CARD_W / 2, y + 18);

    ctx.font = `800 30px ${FONT_STACK}`;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText('അഭിനന്ദനങ്ങൾ!', CARD_W / 2, y + 60);

    y += congratsBannerH + 24;

    // 4. Prize Number Pill + Prize Title
    ctx.font = `900 18px ${FONT_STACK}`;
    const prizeNoText = prizeNo.toUpperCase();
    const prizePillW = Math.max(136, Math.ceil(ctx.measureText(prizeNoText).width) + 42);
    const prizePillX = (CARD_W - prizePillW) / 2;
    drawRoundedRectPath(ctx, prizePillX, y, prizePillW, 40, 20);
    const pillGrad = ctx.createLinearGradient(prizePillX, y, prizePillX + prizePillW, y + 40);
    pillGrad.addColorStop(0, '#FEF08A');
    pillGrad.addColorStop(1, '#F59E0B');
    ctx.fillStyle = pillGrad;
    ctx.fill();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#062344';
    ctx.fillText(prizeNoText, CARD_W / 2, y + 11);

    y += 54;

    ctx.font = `900 32px ${FONT_STACK}`;
    ctx.fillStyle = '#FFFFFF';
    for (const line of prizeItemLines) {
      ctx.fillText(line, CARD_W / 2, y);
      y += 40;
    }

    y += 24;

    // 5. White Certificate Detail Card
    drawRoundedRectPath(ctx, INNER_PAD, y, CONTENT_BOX_W, whiteCardH, 22);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    let cardY = y + WHITE_CARD_PAD;
    const whiteLeft = INNER_PAD + WHITE_CARD_PAD;

    // Winner Coupon Spotlight Box
    drawRoundedRectPath(ctx, whiteLeft, cardY, WHITE_CARD_INNER_W, couponSpotH, 16);
    ctx.fillStyle = cleanCoupon ? '#ECFDF5' : '#FFFBEB';
    ctx.fill();
    ctx.strokeStyle = cleanCoupon ? '#10B981' : '#F59E0B';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.font = `800 13.5px ${FONT_STACK}`;
    ctx.fillStyle = cleanCoupon ? '#047857' : '#B45309';
    ctx.fillText('WINNER COUPON NO.', CARD_W / 2, cardY + 16);

    ctx.font = `900 44px ${FONT_STACK}`;
    ctx.fillStyle = cleanCoupon ? '#064E3B' : '#B45309';
    ctx.fillText(cleanCoupon || 'Pending', CARD_W / 2, cardY + 44);

    cardY += couponSpotH + 24;

    // Sponsor Name
    ctx.textAlign = 'center';
    ctx.font = `800 13px ${FONT_STACK}`;
    ctx.fillStyle = '#475569';
    ctx.fillText('SPONSOR NAME', CARD_W / 2, cardY);
    cardY += 20;

    ctx.font = `700 23px ${FONT_STACK}`;
    ctx.fillStyle = '#0F172A';
    for (const sLine of sponsorLines) {
      ctx.fillText(sLine, CARD_W / 2, cardY);
      cardY += 32;
    }

    // Coupon Seller
    if (sellerLines.length > 0) {
      cardY += 10;
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(whiteLeft + 20, cardY);
      ctx.lineTo(whiteLeft + WHITE_CARD_INNER_W - 20, cardY);
      ctx.stroke();
      cardY += 14;

      ctx.font = `800 13px ${FONT_STACK}`;
      ctx.fillStyle = '#475569';
      ctx.fillText('COUPON SELLER', CARD_W / 2, cardY);
      cardY += 20;

      ctx.font = `700 21px ${FONT_STACK}`;
      ctx.fillStyle = '#0A3C6E';
      for (const bLine of sellerLines) {
        ctx.fillText(bLine, CARD_W / 2, cardY);
        cardY += 28;
      }
    }

    y += whiteCardH + 22;

    // 6. Malayalam Claim Contact Notice Box
    drawRoundedRectPath(ctx, INNER_PAD, y, CONTENT_BOX_W, noticeBoxH, 16);
    ctx.fillStyle = '#FEF3C7';
    ctx.fill();
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.font = `700 21px ${FONT_STACK}`;
    ctx.fillStyle = '#78350F';
    let nY = y + Math.max(15, Math.floor((noticeBoxH - noticeLines.length * 30) / 2));
    for (const nLine of noticeLines) {
      ctx.fillText(nLine, CARD_W / 2, nY);
      nY += 30;
    }

    y += noticeBoxH + 22;

    // 7. Bottom Footer
    ctx.font = `800 12.5px ${FONT_STACK}`;
    ctx.fillStyle = '#E2E8F0';
    ctx.textAlign = 'left';
    ctx.fillText('OFFICIAL WINNER CARD', INNER_PAD, y + 4);
    ctx.textAlign = 'right';
    ctx.fillText('ST. CASIMIR CHARITABLE TRUST • 2026', CARD_W - INNER_PAD, y + 4);

    const dataUrl = canvas.toDataURL('image/png');
    const res = await fetch(dataUrl);
    const blob = await res.blob();
    const safeFileName = `winner_${prizeNo.replace(/[^a-zA-Z0-9_-]/g, '_')}.png`;
    const file = new File([blob], safeFileName, { type: 'image/png' });
    const shareTitle = `Congratulations! ${prizeNo} Winner • ${prizeItem}`;
    const shareText = [
      `🎉 *CONGRATULATIONS! അഭിനന്ദനങ്ങൾ!*`,
      `${prizeNo} - ${prizeItem}`,
      `Sponsor: ${displaySponsor}`,
      `Winner Coupon No: ${cleanCoupon || 'Pending'}`,
      ...(sellerLabel ? [`Coupon Seller: ${sellerLabel}`] : []),
      '',
      WINNER_CLAIM_NOTICE,
    ].join('\n');

    if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          files: [file],
          title: shareTitle,
          text: shareText,
        });
        return;
      } catch (shareErr: any) {
        if (shareErr?.name === 'AbortError') return;
      }
    }

    const link = document.createElement('a');
    link.download = safeFileName;
    link.href = dataUrl;
    document.body.appendChild(link);
    link.click();
    if (link.parentNode) link.parentNode.removeChild(link);
  } catch (err) {
    console.error('Failed creating winner card:', err);
  }
}

