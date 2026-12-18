import { jsPDF } from 'jspdf';
import { PrizeItem, PrizeWinnerMap } from '@/data/prizesData';
import { Transaction } from '@/types';
import { findCouponBuyerMatch } from './winnerSync';

const FONT_STACK =
  '"Inter", "Anek Malayalam Only", "Anek Malayalam", "Noto Sans Malayalam", system-ui, -apple-system, sans-serif';

const WINNER_CLAIM_NOTICE =
  'വിജയികൾ കൂപ്പൺ സഹിതം ഈ നമ്പറീൽ കോണ്ടാക്ട് ചെയ്യുക 9497351377';

const PAGE_W = 1360;
const PAGE_H = 1924;
const MARGIN_X = 56;
const MARGIN_TOP = 56;
const MARGIN_BOTTOM = 94;
const CONTENT_W = PAGE_W - MARGIN_X * 2;

async function ensureFontsLoaded(): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  try {
    await Promise.allSettled([
      document.fonts.load('400 18px "Inter"'),
      document.fonts.load('600 18px "Inter"'),
      document.fonts.load('700 18px "Inter"'),
      document.fonts.load('800 22px "Inter"'),
      document.fonts.load('900 28px "Inter"'),
      document.fonts.load('500 18px "Anek Malayalam Only"'),
      document.fonts.load('600 18px "Anek Malayalam Only"'),
      document.fonts.load('700 22px "Anek Malayalam Only"'),
      document.fonts.load('800 26px "Anek Malayalam Only"'),
      document.fonts.load('600 18px "Anek Malayalam"'),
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
  canvas.width = PAGE_W;
  canvas.height = PAGE_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize canvas 2D context for PDF rendering');
  }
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
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(MARGIN_X, PAGE_H - 76);
  ctx.lineTo(PAGE_W - MARGIN_X, PAGE_H - 76);
  ctx.stroke();

  ctx.font = `700 17px ${FONT_STACK}`;
  ctx.fillStyle = '#92400e';
  ctx.textAlign = 'center';
  ctx.fillText(WINNER_CLAIM_NOTICE, PAGE_W / 2, PAGE_H - 64);

  ctx.font = `600 14px ${FONT_STACK}`;
  ctx.fillStyle = '#64748b';
  ctx.textAlign = 'left';
  ctx.fillText('St. Casimir Charitable Trust, Kadavoor • Lucky Draw 2026 Winner List', MARGIN_X, PAGE_H - 34);

  ctx.textAlign = 'right';
  ctx.fillText(`Page ${pageNum} of ${totalPages}`, PAGE_W - MARGIN_X, PAGE_H - 34);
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

  ctx.font = `800 30px ${FONT_STACK}`;
  ctx.fillStyle = '#0A3C6E';
  ctx.fillText('ST. CASIMIR CHARITABLE TRUST, KADAVOOR', MARGIN_X, y);
  y += 38;

  ctx.font = `600 18px ${FONT_STACK}`;
  ctx.fillStyle = '#475569';
  ctx.fillText('Kollam, Kerala • Lucky Draw 2026 Official Winner Registry', MARGIN_X, y);
  y += 30;

  ctx.font = `800 24px ${FONT_STACK}`;
  ctx.fillStyle = '#0f172a';
  ctx.fillText(title, MARGIN_X, y);
  y += 32;

  ctx.font = `500 16px ${FONT_STACK}`;
  ctx.fillStyle = '#64748b';
  const metaLines = wrapTextLines(ctx, metaLine, CONTENT_W);
  for (const ml of metaLines) {
    ctx.fillText(ml, MARGIN_X, y);
    y += 22;
  }

  y += 8;
  // Highlighted Malayalam claim contact banner at the top of PDF
  const noticeH = 42;
  ctx.fillStyle = '#FEF3C7';
  ctx.fillRect(MARGIN_X, y, CONTENT_W, noticeH);
  ctx.strokeStyle = '#F59E0B';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(MARGIN_X, y, CONTENT_W, noticeH);
  ctx.font = `700 18px ${FONT_STACK}`;
  ctx.fillStyle = '#92400E';
  ctx.textAlign = 'center';
  ctx.fillText(WINNER_CLAIM_NOTICE, PAGE_W / 2, y + 11);
  y += noticeH + 14;

  ctx.restore();
  return y;
}

function drawTableHeaderRow(ctx: CanvasRenderingContext2D, columns: TableColumn[], y: number): number {
  const headerH = 44;
  ctx.save();
  ctx.fillStyle = '#0A3C6E';
  ctx.fillRect(MARGIN_X, y, CONTENT_W, headerH);

  let x = MARGIN_X;
  ctx.font = `700 16px ${FONT_STACK}`;
  ctx.fillStyle = '#ffffff';

  for (const col of columns) {
    const padX = 12;
    if (col.align === 'center') {
      ctx.textAlign = 'center';
      ctx.fillText(col.header, x + col.width / 2, y + 14);
    } else if (col.align === 'right') {
      ctx.textAlign = 'right';
      ctx.fillText(col.header, x + col.width - padX, y + 14);
    } else {
      ctx.textAlign = 'left';
      ctx.fillText(col.header, x + padX, y + 14);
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
    transactions = [],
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

  // Total width = 1248 (= CONTENT_W = 1360 - 112)
  const columns: TableColumn[] = [
    { header: '#', width: 56, align: 'center' },
    { header: 'Prize No.', width: 130, bold: true, color: '#0A3C6E' },
    { header: 'Prize Item', width: 250, bold: true, color: '#0f172a' },
    { header: 'Sponsor Name (Display Sponsor)', width: 532, color: '#065f46' },
    { header: 'Winner Coupon No.', width: 280, align: 'center', bold: true },
  ];

  const fontSize = 15;
  const lineHeight = 21;
  const padY = 10;

  const preparedRows: PreparedRow[] =
    prizes.length > 0
      ? prizes.map((p, idx) => {
          const coupon = (winners[p.prize_no]?.couponNumber || '').trim();
          const matchedTx = coupon ? findCouponBuyerMatch(coupon, transactions) : null;
          const couponCell = coupon
            ? matchedTx
              ? `${coupon}\n(${matchedTx.name}${matchedTx.area ? ` • ${matchedTx.area}` : ''})`
              : coupon
            : 'Pending';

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
            const wrapped = wrapTextLines(page.ctx, rowVals[cIdx], col.width - 24);
            if (wrapped.length > maxLines) maxLines = wrapped.length;
            return wrapped;
          });

          return {
            cells,
            height: Math.max(40, maxLines * lineHeight + padY * 2),
            couponPresent: Boolean(coupon),
          };
        })
      : [
          {
            cells: [['-'], ['-'], ['No prizes'], ['No matching records found'], ['-']],
            height: 44,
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

    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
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
        if (isCouponCol && lIdx > 0) {
          ctx.font = `500 13px ${FONT_STACK}`;
          ctx.fillStyle = '#475569';
        }
        const lineY = startY + lIdx * lineHeight;
        if (col.align === 'center') {
          ctx.textAlign = 'center';
          ctx.fillText(lines[lIdx], x + col.width / 2, lineY);
        } else if (col.align === 'right') {
          ctx.textAlign = 'right';
          ctx.fillText(lines[lIdx], x + col.width - 12, lineY);
        } else {
          ctx.textAlign = 'left';
          ctx.fillText(lines[lIdx], x + 12, lineY);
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
    pdf.addImage(imgData, 'PNG', 0, 0, 210, 297, undefined, 'FAST');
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

  const CARD_W = 920;
  const INNER_PAD = 48;
  const CONTENT_BOX_W = CARD_W - INNER_PAD * 2;
  const WHITE_CARD_PAD = 36;
  const WHITE_CARD_INNER_W = CONTENT_BOX_W - WHITE_CARD_PAD * 2;

  // Measure dynamic text height first using an offscreen measurement canvas
  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d');
  if (!mCtx) return;

  mCtx.font = `900 38px ${FONT_STACK}`;
  const prizeItemLines = wrapTextLines(mCtx, prizeItem, CONTENT_BOX_W - 24);
  const prizeItemBlockH = prizeItemLines.length * 46;

  mCtx.font = `700 26px ${FONT_STACK}`;
  const sponsorLines = wrapTextLines(mCtx, displaySponsor || '-', WHITE_CARD_INNER_W - 12);
  const sponsorBlockH = sponsorLines.length * 36;

  mCtx.font = `700 23px ${FONT_STACK}`;
  const sellerLines = sellerLabel ? wrapTextLines(mCtx, sellerLabel, WHITE_CARD_INNER_W - 12) : [];
  const sellerBlockH = sellerLines.length > 0 ? 22 + 24 + sellerLines.length * 31 : 0;

  mCtx.font = `700 24px ${FONT_STACK}`;
  const noticeLines = wrapTextLines(mCtx, WINNER_CLAIM_NOTICE, CONTENT_BOX_W - 56);
  const noticeBoxH = Math.max(82, noticeLines.length * 34 + 34);

  const headerH = 88;
  const congratsBannerH = 128;
  const prizeMetaH = 44 + 14 + prizeItemBlockH;
  const couponSpotH = 122;
  const whiteCardH =
    WHITE_CARD_PAD +
    couponSpotH +
    28 +
    22 +
    10 +
    sponsorBlockH +
    sellerBlockH +
    WHITE_CARD_PAD;
  const footerH = 34;

  const CARD_H =
    44 +
    headerH +
    28 +
    congratsBannerH +
    28 +
    prizeMetaH +
    30 +
    whiteCardH +
    26 +
    noticeBoxH +
    26 +
    footerH +
    36;

  const DPR = 2;
  const canvas = document.createElement('canvas');
  canvas.width = CARD_W * DPR;
  canvas.height = CARD_H * DPR;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.scale(DPR, DPR);
  ctx.textBaseline = 'top';

  try {
    // 1. Deep Royal Navy & Sapphire celebratory background
    const bgGrad = ctx.createLinearGradient(0, 0, CARD_W, CARD_H);
    bgGrad.addColorStop(0, '#051E3E');
    bgGrad.addColorStop(0.45, '#0A3C6E');
    bgGrad.addColorStop(1, '#06264D');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, CARD_W, CARD_H);

    // Top radial golden celebration glow
    const glowGrad = ctx.createRadialGradient(CARD_W / 2, 220, 20, CARD_W / 2, 220, 460);
    glowGrad.addColorStop(0, 'rgba(251, 191, 36, 0.22)');
    glowGrad.addColorStop(0.6, 'rgba(23, 131, 193, 0.10)');
    glowGrad.addColorStop(1, 'rgba(5, 30, 62, 0)');
    ctx.fillStyle = glowGrad;
    ctx.fillRect(0, 0, CARD_W, CARD_H);

    // Decorative confetti stars & golden sparkles
    const sparkles: Array<[number, number, number, number]> = [
      [88, 175, 11, 0.55],
      [152, 240, 7, 0.45],
      [115, 320, 9, 0.35],
      [828, 180, 11, 0.55],
      [768, 250, 7, 0.45],
      [805, 325, 9, 0.35],
      [250, 150, 6, 0.35],
      [670, 150, 6, 0.35],
    ];
    for (const [sx, sy, sr, alpha] of sparkles) {
      ctx.fillStyle = `rgba(253, 224, 71, ${alpha})`;
      drawFourPointStar(ctx, sx, sy, sr, sr * 0.38);
    }

    // Outer & inner golden borders
    const outerGrad = ctx.createLinearGradient(0, 0, CARD_W, CARD_H);
    outerGrad.addColorStop(0, '#FDE68A');
    outerGrad.addColorStop(0.5, '#F59E0B');
    outerGrad.addColorStop(1, '#FDE68A');

    drawRoundedRectPath(ctx, 16, 16, CARD_W - 32, CARD_H - 32, 32);
    ctx.strokeStyle = outerGrad;
    ctx.lineWidth = 3.5;
    ctx.stroke();

    drawRoundedRectPath(ctx, 26, 26, CARD_W - 52, CARD_H - 52, 24);
    ctx.strokeStyle = 'rgba(253, 230, 138, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    let y = 44;

    // 2. Top Institution Header Row
    drawTrophyCrest(ctx, INNER_PAD + 28, y + 32);

    ctx.textAlign = 'left';
    ctx.font = `800 16px ${FONT_STACK}`;
    ctx.fillStyle = '#FDE68A';
    ctx.fillText('ST. CASIMIR CHARITABLE TRUST, KADAVOOR', INNER_PAD + 72, y + 8);

    ctx.font = `800 22px ${FONT_STACK}`;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText('LUCKY DRAW 2026 • OFFICIAL WINNER', INNER_PAD + 72, y + 34);

    // Status pill on top-right
    const statusText = cleanCoupon ? 'WINNER DECLARED' : 'PENDING DRAW';
    ctx.font = `900 15px ${FONT_STACK}`;
    const statusW = Math.ceil(ctx.measureText(statusText).width) + 34;
    const statusX = CARD_W - INNER_PAD - statusW;
    drawRoundedRectPath(ctx, statusX, y + 14, statusW, 38, 19);
    ctx.fillStyle = cleanCoupon ? '#059669' : '#D97706';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(statusText, statusX + statusW / 2, y + 25);

    y += headerH;

    // Divider line
    ctx.strokeStyle = 'rgba(253, 230, 138, 0.24)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(INNER_PAD, y - 10);
    ctx.lineTo(CARD_W - INNER_PAD, y - 10);
    ctx.stroke();

    y += 18;

    // 3. Celebratory CONGRATULATIONS + അഭിനന്ദനങ്ങൾ! Banner
    drawRoundedRectPath(ctx, INNER_PAD, y, CONTENT_BOX_W, congratsBannerH, 24);
    const congratsBg = ctx.createLinearGradient(INNER_PAD, y, INNER_PAD + CONTENT_BOX_W, y + congratsBannerH);
    congratsBg.addColorStop(0, 'rgba(245, 158, 11, 0.22)');
    congratsBg.addColorStop(0.5, 'rgba(253, 224, 71, 0.16)');
    congratsBg.addColorStop(1, 'rgba(245, 158, 11, 0.22)');
    ctx.fillStyle = congratsBg;
    ctx.fill();
    ctx.strokeStyle = 'rgba(252, 211, 77, 0.55)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.font = `900 32px ${FONT_STACK}`;
    ctx.fillStyle = '#FDE047';
    ctx.fillText('★  CONGRATULATIONS!  ★', CARD_W / 2, y + 22);

    ctx.font = `800 34px ${FONT_STACK}`;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText('അഭിനന്ദനങ്ങൾ!', CARD_W / 2, y + 70);

    y += congratsBannerH + 28;

    // 4. Prize Number Pill + Prize Title
    ctx.font = `900 20px ${FONT_STACK}`;
    const prizeNoText = prizeNo.toUpperCase();
    const prizePillW = Math.max(150, Math.ceil(ctx.measureText(prizeNoText).width) + 48);
    const prizePillX = (CARD_W - prizePillW) / 2;
    drawRoundedRectPath(ctx, prizePillX, y, prizePillW, 44, 22);
    const pillGrad = ctx.createLinearGradient(prizePillX, y, prizePillX + prizePillW, y + 44);
    pillGrad.addColorStop(0, '#FDE047');
    pillGrad.addColorStop(1, '#F59E0B');
    ctx.fillStyle = pillGrad;
    ctx.fill();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#062344';
    ctx.fillText(prizeNoText, CARD_W / 2, y + 11);

    y += 58;

    ctx.font = `900 38px ${FONT_STACK}`;
    ctx.fillStyle = '#FFFFFF';
    for (const line of prizeItemLines) {
      ctx.fillText(line, CARD_W / 2, y);
      y += 46;
    }

    y += 30;

    // 5. White Certificate Detail Card
    drawRoundedRectPath(ctx, INNER_PAD, y, CONTENT_BOX_W, whiteCardH, 26);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = '#FCD34D';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    let cardY = y + WHITE_CARD_PAD;
    const whiteLeft = INNER_PAD + WHITE_CARD_PAD;

    // Winner Coupon Spotlight Box
    drawRoundedRectPath(ctx, whiteLeft, cardY, WHITE_CARD_INNER_W, couponSpotH, 18);
    ctx.fillStyle = cleanCoupon ? '#ECFDF5' : '#FFFBEB';
    ctx.fill();
    ctx.strokeStyle = cleanCoupon ? '#34D399' : '#FBBF24';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.font = `800 15px ${FONT_STACK}`;
    ctx.fillStyle = cleanCoupon ? '#047857' : '#B45309';
    ctx.fillText('WINNER COUPON NO.', CARD_W / 2, cardY + 18);

    ctx.font = `900 50px ${FONT_STACK}`;
    ctx.fillStyle = cleanCoupon ? '#065F46' : '#B45309';
    ctx.fillText(cleanCoupon || 'Pending', CARD_W / 2, cardY + 50);

    cardY += couponSpotH + 28;

    // Sponsor Name (Display Sponsor)
    ctx.textAlign = 'center';
    ctx.font = `800 14px ${FONT_STACK}`;
    ctx.fillStyle = '#64748B';
    ctx.fillText('SPONSOR NAME (DISPLAY SPONSOR)', CARD_W / 2, cardY);
    cardY += 24;

    ctx.font = `700 26px ${FONT_STACK}`;
    ctx.fillStyle = '#0F172A';
    for (const sLine of sponsorLines) {
      ctx.fillText(sLine, CARD_W / 2, cardY);
      cardY += 36;
    }

    // Coupon Seller (renamed from Coupon Holder)
    if (sellerLines.length > 0) {
      cardY += 10;
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(whiteLeft + 24, cardY);
      ctx.lineTo(whiteLeft + WHITE_CARD_INNER_W - 24, cardY);
      ctx.stroke();
      cardY += 16;

      ctx.font = `800 14px ${FONT_STACK}`;
      ctx.fillStyle = '#64748B';
      ctx.fillText('COUPON SELLER', CARD_W / 2, cardY);
      cardY += 22;

      ctx.font = `700 23px ${FONT_STACK}`;
      ctx.fillStyle = '#0A3C6E';
      for (const bLine of sellerLines) {
        ctx.fillText(bLine, CARD_W / 2, cardY);
        cardY += 31;
      }
    }

    y += whiteCardH + 26;

    // 6. Malayalam Claim Contact Notice Box
    drawRoundedRectPath(ctx, INNER_PAD, y, CONTENT_BOX_W, noticeBoxH, 18);
    ctx.fillStyle = '#FEF3C7';
    ctx.fill();
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.font = `700 24px ${FONT_STACK}`;
    ctx.fillStyle = '#92400E';
    let nY = y + Math.max(18, Math.floor((noticeBoxH - noticeLines.length * 34) / 2));
    for (const nLine of noticeLines) {
      ctx.fillText(nLine, CARD_W / 2, nY);
      nY += 34;
    }

    y += noticeBoxH + 26;

    // 7. Bottom Footer
    ctx.font = `800 14px ${FONT_STACK}`;
    ctx.fillStyle = 'rgba(255,255,255,0.72)';
    ctx.textAlign = 'left';
    ctx.fillText('OFFICIAL WINNER CARD', INNER_PAD, y + 6);
    ctx.textAlign = 'right';
    ctx.fillText('ST. CASIMIR CHARITABLE TRUST • 2026', CARD_W - INNER_PAD, y + 6);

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

