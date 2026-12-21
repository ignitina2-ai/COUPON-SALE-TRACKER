import { jsPDF } from 'jspdf';
import { PrizeItem, PrizeTrackingMap, ReceivedAmountEntry } from '@/data/prizesData';
import { attachPdfThumbnailAndMetadata } from '@/lib/pdfThumbnail';

export interface PrizeReportExportOptions {
  type: 'all' | 'collected' | 'pending' | 'sponsor' | 'cash' | 'trust' | 'category-summary' | 'finance-report';
  prizes: PrizeItem[];
  prizeTracking: PrizeTrackingMap;
  receivedAmounts?: ReceivedAmountEntry[];
  stats: {
    total: number;
    collectedCount: number;
    percentCollected: number;
    cashCount?: number;
    cashTotalAmount?: number;
    trustTotalAmount: number;
    totalReceivedAmount?: number;
    balanceAmount?: number;
  };
  categoriesBreakdown?: Array<{
    name: string;
    total: number;
    collected: number;
    percent: number;
    sponsorCount: number;
    cashCount?: number;
    trustCount: number;
    pending: number;
  }>;
  filename?: string;
}

const FONT_STACK = '"Inter", "Anek Malayalam Only", "Anek Malayalam", "Noto Sans Malayalam", system-ui, -apple-system, sans-serif';

// A4 Portrait at ~165 DPI: crisp typography and small PDF payload
const PAGE_W = 1360;
const PAGE_H = 1924;
const MARGIN_X = 56;
const MARGIN_TOP = 56;
const MARGIN_BOTTOM = 70;
const CONTENT_W = PAGE_W - MARGIN_X * 2;

let fontsLoadedPromise: Promise<void> | null = null;

function ensureFontsLoaded(): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) {
    return Promise.resolve();
  }
  if (!fontsLoadedPromise) {
    fontsLoadedPromise = (async () => {
      try {
        await Promise.allSettled([
          document.fonts.load('400 18px "Inter"'),
          document.fonts.load('700 18px "Inter"'),
          document.fonts.load('600 18px "Anek Malayalam Only"'),
          document.fonts.load('600 18px "Anek Malayalam"'),
        ]);
        await document.fonts.ready;
      } catch {
        // Proceed cleanly with system fallback fonts
      }
    })();
  }
  return fontsLoadedPromise;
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

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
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
        // Handle single very long token/word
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

interface TableRowStyle {
  fillBg?: string;
  textColors?: Array<string | undefined>;
}

function drawPageFooter(ctx: CanvasRenderingContext2D, pageNum: number, totalPages: number) {
  ctx.save();
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(MARGIN_X, PAGE_H - 48);
  ctx.lineTo(PAGE_W - MARGIN_X, PAGE_H - 48);
  ctx.stroke();

  ctx.font = `600 16px ${FONT_STACK}`;
  ctx.fillStyle = '#64748b';
  ctx.textAlign = 'left';
  ctx.fillText('St. Casimir Charitable Trust, Kadavoor • Lucky Draw 2026', MARGIN_X, PAGE_H - 36);

  ctx.textAlign = 'right';
  ctx.fillText(`Page ${pageNum} of ${totalPages}`, PAGE_W - MARGIN_X, PAGE_H - 36);
  ctx.restore();
}

function drawDocumentHeader(
  ctx: CanvasRenderingContext2D,
  subtitleLine1: string,
  reportTitle: string,
  metaLine: string
): number {
  let y = MARGIN_TOP;

  ctx.save();
  ctx.textAlign = 'left';

  ctx.font = `800 30px ${FONT_STACK}`;
  ctx.fillStyle = '#1b5e20';
  ctx.fillText('ST. CASIMIR CHARITABLE TRUST, KADAVOOR', MARGIN_X, y);
  y += 38;

  ctx.font = `600 18px ${FONT_STACK}`;
  ctx.fillStyle = '#475569';
  ctx.fillText(subtitleLine1, MARGIN_X, y);
  y += 30;

  ctx.font = `800 23px ${FONT_STACK}`;
  ctx.fillStyle = '#0f172a';
  ctx.fillText(reportTitle, MARGIN_X, y);
  y += 32;

  ctx.font = `500 16px ${FONT_STACK}`;
  ctx.fillStyle = '#64748b';
  const metaLines = wrapTextLines(ctx, metaLine, CONTENT_W);
  for (const ml of metaLines) {
    ctx.fillText(ml, MARGIN_X, y);
    y += 22;
  }

  y += 10;
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(MARGIN_X, y);
  ctx.lineTo(PAGE_W - MARGIN_X, y);
  ctx.stroke();

  ctx.restore();
  return y + 16;
}

// Matches Winner List PDF physical font size on A4: 14px on 860px canvas ≈ 22px on 1360px canvas
const PRIZE_TABLE_FONT_SIZE = 22;
const PRIZE_TABLE_LINE_HEIGHT = 30;
const PRIZE_TABLE_PAD_Y = 10;

function drawTableHeaderRow(
  ctx: CanvasRenderingContext2D,
  columns: TableColumn[],
  y: number,
  headerBg = '#1b5e20',
  fontSize = PRIZE_TABLE_FONT_SIZE
): number {
  const headerH = 54;
  ctx.save();
  ctx.fillStyle = headerBg;
  ctx.fillRect(MARGIN_X, y, CONTENT_W, headerH);

  let x = MARGIN_X;
  ctx.font = `700 ${fontSize}px ${FONT_STACK}`;
  ctx.fillStyle = '#ffffff';

  for (const col of columns) {
    const padX = 8;
    const textY = y + Math.floor((headerH - fontSize) / 2);
    if (col.align === 'center') {
      ctx.textAlign = 'center';
      ctx.fillText(col.header, x + col.width / 2, textY);
    } else if (col.align === 'right') {
      ctx.textAlign = 'right';
      ctx.fillText(col.header, x + col.width - padX, textY);
    } else {
      ctx.textAlign = 'left';
      ctx.fillText(col.header, x + padX, textY);
    }
    x += col.width;
  }

  ctx.restore();
  return y + headerH;
}

interface PreparedRow {
  cells: string[][];
  height: number;
  style?: TableRowStyle;
}

function measureAndPrepareRows(
  measureCtx: CanvasRenderingContext2D,
  columns: TableColumn[],
  rows: string[][],
  rowStyles?: TableRowStyle[],
  fontSize = PRIZE_TABLE_FONT_SIZE,
  lineHeight = PRIZE_TABLE_LINE_HEIGHT,
  padY = PRIZE_TABLE_PAD_Y
): PreparedRow[] {
  return rows.map((row, rIdx) => {
    let maxLines = 1;
    const cells = columns.map((col, cIdx) => {
      measureCtx.font = `${col.bold ? '700' : '500'} ${fontSize}px ${FONT_STACK}`;
      const wrapped = wrapTextLines(measureCtx, row[cIdx] ?? '', col.width - 16);
      if (wrapped.length > maxLines) maxLines = wrapped.length;
      return wrapped;
    });
    const height = Math.max(48, maxLines * lineHeight + padY * 2);
    return {
      cells,
      height,
      style: rowStyles?.[rIdx],
    };
  });
}

function drawPreparedRow(
  ctx: CanvasRenderingContext2D,
  columns: TableColumn[],
  prepared: PreparedRow,
  y: number,
  isAltRow: boolean,
  fontSize = PRIZE_TABLE_FONT_SIZE,
  lineHeight = PRIZE_TABLE_LINE_HEIGHT,
  padY = PRIZE_TABLE_PAD_Y
): number {
  ctx.save();
  ctx.fillStyle = prepared.style?.fillBg || (isAltRow ? '#f8fafc' : '#ffffff');
  ctx.fillRect(MARGIN_X, y, CONTENT_W, prepared.height);

  // Cell borders
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1;
  ctx.strokeRect(MARGIN_X, y, CONTENT_W, prepared.height);

  let x = MARGIN_X;
  for (let cIdx = 0; cIdx < columns.length; cIdx++) {
    const col = columns[cIdx];
    const lines = prepared.cells[cIdx];
    const customColor = prepared.style?.textColors?.[cIdx];

    if (cIdx > 0) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + prepared.height);
      ctx.stroke();
    }

    ctx.font = `${col.bold ? '700' : '500'} ${fontSize}px ${FONT_STACK}`;
    ctx.fillStyle = customColor || col.color || '#0f172a';

    const totalTextH = lines.length * lineHeight;
    const startY = y + Math.max(padY, Math.floor((prepared.height - totalTextH) / 2));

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
  return y + prepared.height;
}

export async function exportPrizeCollectionPDF(options: PrizeReportExportOptions): Promise<void> {
  await ensureFontsLoaded();

  const {
    type,
    prizes,
    prizeTracking,
    receivedAmounts = [],
    stats,
    categoriesBreakdown = [],
    filename,
  } = options;

  const dateStr = new Date().toLocaleString('en-IN');
  const pages: Array<{ canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D }> = [];

  const startNewPage = () => {
    const page = createA4Canvas();
    pages.push(page);
    return page;
  };

  if (type === 'category-summary') {
    let page = startNewPage();
    let y = drawDocumentHeader(
      page.ctx,
      'Kollam, Kerala • Lucky Draw 2026 Prize Collection Management',
      'Prize Categories Summary Report',
      `Generated: ${dateStr} | Total Categories: ${categoriesBreakdown.length} | Total Prizes: ${stats.total} | Collected: ${stats.collectedCount} (${stats.percentCollected}%)`
    );

    const columns: TableColumn[] = [
      { header: '#', width: 56, align: 'center' },
      { header: 'Category Name', width: 324, bold: true },
      { header: 'Total', width: 100, align: 'center' },
      { header: 'Collected', width: 130, align: 'center', bold: true },
      { header: 'Progress', width: 128, align: 'center' },
      { header: 'Sponsor', width: 124, align: 'center' },
      { header: 'Cash', width: 114, align: 'center' },
      { header: 'Trust', width: 134, align: 'center' },
      { header: 'Pending', width: 138, align: 'center' },
    ];

    const rawRows = categoriesBreakdown.map((cat, idx) => [
      String(idx + 1),
      cat.name,
      String(cat.total),
      String(cat.collected),
      `${cat.percent}%`,
      String(cat.sponsorCount),
      String(cat.cashCount || 0),
      String(cat.trustCount),
      String(cat.pending),
    ]);

    const prepared = measureAndPrepareRows(page.ctx, columns, rawRows);
    y = drawTableHeaderRow(page.ctx, columns, y);

    prepared.forEach((row, idx) => {
      if (y + row.height > PAGE_H - MARGIN_BOTTOM) {
        page = startNewPage();
        y = drawTableHeaderRow(page.ctx, columns, MARGIN_TOP);
      }
      y = drawPreparedRow(page.ctx, columns, row, y, idx % 2 === 1);
    });
  } else if (type === 'finance-report') {
    let page = startNewPage();
    let y = drawDocumentHeader(
      page.ctx,
      'Kollam, Kerala • Lucky Draw 2026 Prize Collection Management',
      'Prize Collection Financial & Ledger Report',
      `Generated: ${dateStr} | Prize Cash: Rs. ${(stats.cashTotalAmount || 0).toLocaleString('en-IN')} | Received Ledger: Rs. ${(stats.totalReceivedAmount || 0).toLocaleString('en-IN')} | Trust Expense: Rs. ${stats.trustTotalAmount.toLocaleString('en-IN')} | Net Balance: Rs. ${(stats.balanceAmount || 0).toLocaleString('en-IN')}`
    );

    // Section 1: Trust Purchased Prizes (includes Malayalam sponsor + contact number)
    page.ctx.font = `700 20px ${FONT_STACK}`;
    page.ctx.fillStyle = '#0f172a';
    page.ctx.textAlign = 'left';
    page.ctx.fillText('1. Trust Purchased Prizes:', MARGIN_X, y);
    y += 30;

    const trustCols: TableColumn[] = [
      { header: '#', width: 48, align: 'center' },
      { header: 'Prize No', width: 126, bold: true, color: '#065f46' },
      { header: 'Prize Item', width: 194, bold: true },
      { header: 'Display Sponsor', width: 268, color: '#065f46' },
      { header: 'Original Sponsor', width: 268, color: '#334155' },
      { header: 'Contact No.', width: 172, bold: true },
      { header: 'Cost Amt', width: 172, align: 'right', bold: true },
    ];

    const trustItems = prizes.filter((p) => prizeTracking[p.prize_no]?.status === 'TRUST');
    const trustRows =
      trustItems.length > 0
        ? trustItems.map((p, idx) => {
            const track = prizeTracking[p.prize_no];
            return [
              String(idx + 1),
              p.prize_no,
              p.prize_item,
              p.display_sponsor || '-',
              p.origin_sponsor || '-',
              track?.contactNumber || p.contact_number || '-',
              `Rs. ${(track?.amount || 0).toLocaleString('en-IN')}`,
            ];
          })
        : [['-', 'None', 'No items', 'No trust purchases recorded', '-', '-', 'Rs. 0']];

    const preparedTrust = measureAndPrepareRows(page.ctx, trustCols, trustRows);
    y = drawTableHeaderRow(page.ctx, trustCols, y, '#b45309');

    preparedTrust.forEach((row, idx) => {
      if (y + row.height > PAGE_H - MARGIN_BOTTOM) {
        page = startNewPage();
        y = drawTableHeaderRow(page.ctx, trustCols, MARGIN_TOP, '#b45309');
      }
      y = drawPreparedRow(page.ctx, trustCols, row, y, idx % 2 === 1);
    });

    y += 34;
    if (y + 110 > PAGE_H - MARGIN_BOTTOM) {
      page = startNewPage();
      y = MARGIN_TOP;
    }

    // Section 2: Cash Collected Prizes
    page.ctx.font = `700 20px ${FONT_STACK}`;
    page.ctx.fillStyle = '#0f172a';
    page.ctx.textAlign = 'left';
    page.ctx.fillText('2. Cash Collected Prizes:', MARGIN_X, y);
    y += 30;

    const cashCols: TableColumn[] = [
      { header: '#', width: 48, align: 'center' },
      { header: 'Prize No', width: 126, bold: true, color: '#b45309' },
      { header: 'Prize Item', width: 194, bold: true },
      { header: 'Display Sponsor', width: 268, color: '#065f46' },
      { header: 'Original Sponsor', width: 268, color: '#334155' },
      { header: 'Contact No.', width: 172, bold: true },
      { header: 'Cash Amt', width: 172, align: 'right', bold: true, color: '#b45309' },
    ];

    const cashItems = prizes.filter((p) => prizeTracking[p.prize_no]?.status === 'CASH');
    const cashRows =
      cashItems.length > 0
        ? cashItems.map((p, idx) => {
            const track = prizeTracking[p.prize_no];
            return [
              String(idx + 1),
              p.prize_no,
              p.prize_item,
              p.display_sponsor || '-',
              p.origin_sponsor || '-',
              track?.contactNumber || p.contact_number || '-',
              `Rs. ${(track?.amount || 0).toLocaleString('en-IN')}`,
            ];
          })
        : [['-', 'None', 'No items', 'No cash collected prizes recorded', '-', '-', 'Rs. 0']];

    const preparedCash = measureAndPrepareRows(page.ctx, cashCols, cashRows);
    y = drawTableHeaderRow(page.ctx, cashCols, y, '#d97706');

    preparedCash.forEach((row, idx) => {
      if (y + row.height > PAGE_H - MARGIN_BOTTOM) {
        page = startNewPage();
        y = drawTableHeaderRow(page.ctx, cashCols, MARGIN_TOP, '#d97706');
      }
      y = drawPreparedRow(page.ctx, cashCols, row, y, idx % 2 === 1);
    });

    y += 34;
    if (y + 110 > PAGE_H - MARGIN_BOTTOM) {
      page = startNewPage();
      y = MARGIN_TOP;
    }

    // Section 3: Received Sponsorship Contributions
    page.ctx.font = `700 20px ${FONT_STACK}`;
    page.ctx.fillStyle = '#0f172a';
    page.ctx.textAlign = 'left';
    page.ctx.fillText('3. Received Sponsorship Contributions:', MARGIN_X, y);
    y += 30;

    const recvCols: TableColumn[] = [
      { header: '#', width: 70, align: 'center' },
      { header: 'Donor / Sponsor Name', width: 698, bold: true },
      { header: 'Date', width: 240 },
      { header: 'Amount', width: 240, align: 'right', bold: true, color: '#15803d' },
    ];

    const recvRows =
      receivedAmounts.length > 0
        ? receivedAmounts.map((r, idx) => [
            String(idx + 1),
            r.name,
            r.date ? new Date(r.date).toLocaleDateString('en-IN') : '-',
            `Rs. ${Number(r.amount || 0).toLocaleString('en-IN')}`,
          ])
        : [['-', 'No entries recorded', '-', 'Rs. 0']];

    const preparedRecv = measureAndPrepareRows(page.ctx, recvCols, recvRows);
    y = drawTableHeaderRow(page.ctx, recvCols, y, '#15803d');

    preparedRecv.forEach((row, idx) => {
      if (y + row.height > PAGE_H - MARGIN_BOTTOM) {
        page = startNewPage();
        y = drawTableHeaderRow(page.ctx, recvCols, MARGIN_TOP, '#15803d');
      }
      y = drawPreparedRow(page.ctx, recvCols, row, y, idx % 2 === 1);
    });
  } else {
    // Master / Collected / Pending / Sponsor / Cash / Trust Prizes Report (includes Malayalam Sponsor Name & Contact Number)
    let title = `St. Casimir Lucky Draw 2026 — Master Prizes Report (${prizes.length} Records)`;
    let list = prizes;

    if (type === 'collected') {
      title = 'St. Casimir Lucky Draw 2026 — Collected Prizes Report';
      list = prizes.filter((p) => {
        const s = prizeTracking[p.prize_no]?.status;
        return s === 'SPONSOR' || s === 'TRUST' || s === 'CASH';
      });
    } else if (type === 'pending') {
      title = 'St. Casimir Lucky Draw 2026 — Pending Prizes Report';
      list = prizes.filter((p) => {
        const s = prizeTracking[p.prize_no]?.status || 'PENDING';
        return s === 'PENDING';
      });
    } else if (type === 'sponsor') {
      title = 'St. Casimir Lucky Draw 2026 — Sponsor / Own Purchase Report';
      list = prizes.filter((p) => prizeTracking[p.prize_no]?.status === 'SPONSOR');
    } else if (type === 'cash') {
      title = 'St. Casimir Lucky Draw 2026 — Cash Collected Prizes Report';
      list = prizes.filter((p) => prizeTracking[p.prize_no]?.status === 'CASH');
    } else if (type === 'trust') {
      title = 'St. Casimir Lucky Draw 2026 — Trust Purchased Prizes Report';
      list = prizes.filter((p) => prizeTracking[p.prize_no]?.status === 'TRUST');
    }

    let page = startNewPage();
    let y = drawDocumentHeader(
      page.ctx,
      'Kollam, Kerala • Lucky Draw 2026 Prize Collection Management',
      title,
      `Generated: ${dateStr} | Showing: ${list.length} Items | Total Prizes: ${stats.total} | Collected: ${stats.collectedCount} (${stats.percentCollected}%) | Cash: Rs. ${(stats.cashTotalAmount || 0).toLocaleString('en-IN')} | Trust Cost: Rs. ${stats.trustTotalAmount.toLocaleString('en-IN')}`
    );

    // Total width = 1248 (= CONTENT_W = 1360 - 112)
    const columns: TableColumn[] = [
      { header: 'Prize No.', width: 126, bold: true, color: '#065f46' },
      { header: 'Prize Item', width: 208, bold: true, color: '#0f172a' },
      { header: 'Display Sponsor', width: 280, color: '#065f46' },
      { header: 'Original Sponsor', width: 274, color: '#334155' },
      { header: 'Contact No.', width: 170, bold: true, color: '#1e293b' },
      { header: 'Status', width: 190, bold: true },
    ];

    const rowStyles: TableRowStyle[] = [];
    const rawRows =
      list.length > 0
        ? list.map((p) => {
            const track = prizeTracking[p.prize_no] || { status: 'PENDING' as const, amount: 0 };
            const contactNo = (track.contactNumber || p.contact_number || '').trim() || '-';
            let statusText = 'Pending';
            let statusColor = '#b91c1c';
            let fillBg: string | undefined;

            if (track.status === 'SPONSOR') {
              statusText = 'Own / Sponsor Received';
              statusColor = '#1d4ed8';
              fillBg = '#eff6ff';
            } else if (track.status === 'CASH') {
              statusText =
                track.amount && Number(track.amount) > 0
                  ? `Cash Collected\n(Rs. ${Number(track.amount).toLocaleString('en-IN')})`
                  : 'Cash Collected';
              statusColor = '#b45309';
              fillBg = '#fffbeb';
            } else if (track.status === 'TRUST') {
              statusText = `Trust Purchase\n(Rs. ${(track.amount || 0).toLocaleString('en-IN')})`;
              statusColor = '#047857';
              fillBg = '#ecfdf5';
            }

            rowStyles.push({
              fillBg,
              textColors: [undefined, undefined, undefined, undefined, contactNo !== '-' ? '#0f172a' : '#94a3b8', statusColor],
            });

            return [
              p.prize_no,
              p.prize_item,
              p.display_sponsor || '-',
              p.origin_sponsor || '-',
              contactNo,
              statusText,
            ];
          })
        : [['-', 'No items', 'No prizes recorded under this report filter', '-', '-', '-']];

    const prepared = measureAndPrepareRows(page.ctx, columns, rawRows, rowStyles);
    y = drawTableHeaderRow(page.ctx, columns, y, '#1b5e20');

    prepared.forEach((row, idx) => {
      if (y + row.height > PAGE_H - MARGIN_BOTTOM) {
        page = startNewPage();
        y = drawTableHeaderRow(page.ctx, columns, MARGIN_TOP, '#1b5e20');
      }
      y = drawPreparedRow(page.ctx, columns, row, y, idx % 2 === 1);
    });
  }

  const totalPages = pages.length;
  pages.forEach((p, idx) => {
    drawPageFooter(p.ctx, idx + 1, totalPages);
  });

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  attachPdfThumbnailAndMetadata(pdf, pages[0]?.canvas, {
    title: `St. Casimir Lucky Draw 2026 — Prize Report (${type})`,
    subject: 'Lucky Draw 2026 Prize Collection Report',
  });
  pages.forEach((p, idx) => {
    if (idx > 0) pdf.addPage();
    const imgData = p.canvas.toDataURL('image/jpeg', 0.88);
    pdf.addImage(imgData, 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
    p.canvas.width = 0;
    p.canvas.height = 0;
  });

  const outName =
    filename ||
    `StCasimir_LuckyDraw_PrizeReport_${type}_${new Date().toISOString().slice(0, 10)}.pdf`;
  pdf.save(outName);
}

export interface SharePrizeSummaryPdfOptions {
  title: string;
  subtitle: string;
  headerBgHex: string;
  metrics?: Array<{ label: string; value: string }>;
  rows: Array<{ badge: string; title: string; detail?: string; subDetail?: string; rightValue?: string }>;
  fileName: string;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export async function sharePrizeSummaryPdf(options: SharePrizeSummaryPdfOptions): Promise<void> {
  await ensureFontsLoaded();

  const { title, subtitle, headerBgHex, metrics = [], rows, fileName } = options;
  const pages: Array<{ canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D }> = [];

  const startNewPage = () => {
    const page = createA4Canvas();
    pages.push(page);
    return page;
  };

  let page = startNewPage();
  let y = MARGIN_TOP;

  // 1. Colored Header Banner
  const bannerH = 148;
  page.ctx.save();
  page.ctx.fillStyle = headerBgHex || '#0A3C6E';
  drawRoundedRectPath(page.ctx, MARGIN_X, y, CONTENT_W, bannerH, 18);
  page.ctx.fill();

  page.ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
  page.ctx.font = `800 15px ${FONT_STACK}`;
  page.ctx.textAlign = 'left';
  page.ctx.fillText('ST. CASIMIR CHARITABLE TRUST • LUCKY DRAW 2026', MARGIN_X + 28, y + 24);

  page.ctx.textAlign = 'right';
  page.ctx.fillText(
    new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
    PAGE_W - MARGIN_X - 28,
    y + 24
  );

  page.ctx.textAlign = 'left';
  page.ctx.fillStyle = '#ffffff';
  page.ctx.font = `800 30px ${FONT_STACK}`;
  page.ctx.fillText(title, MARGIN_X + 28, y + 54);

  page.ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
  page.ctx.font = `600 18px ${FONT_STACK}`;
  const subLines = wrapTextLines(page.ctx, subtitle, CONTENT_W - 56);
  page.ctx.fillText(subLines[0] || '', MARGIN_X + 28, y + 100);
  page.ctx.restore();

  y += bannerH + 20;

  // 2. Summary Metrics Strip
  if (metrics.length > 0) {
    const count = Math.min(metrics.length, 3);
    const gap = 16;
    const cardW = (CONTENT_W - gap * (count - 1)) / count;
    const cardH = 82;

    metrics.slice(0, 3).forEach((m, i) => {
      const cx = MARGIN_X + i * (cardW + gap);
      page.ctx.save();
      page.ctx.fillStyle = '#f8fafc';
      page.ctx.strokeStyle = '#cbd5e1';
      page.ctx.lineWidth = 1.5;
      drawRoundedRectPath(page.ctx, cx, y, cardW, cardH, 14);
      page.ctx.fill();
      page.ctx.stroke();

      page.ctx.textAlign = 'left';
      page.ctx.fillStyle = '#64748b';
      page.ctx.font = `700 14px ${FONT_STACK}`;
      page.ctx.fillText(m.label.toUpperCase(), cx + 18, y + 16);

      page.ctx.fillStyle = headerBgHex || '#0A3C6E';
      page.ctx.font = `800 22px ${FONT_STACK}`;
      page.ctx.fillText(m.value, cx + 18, y + 42);
      page.ctx.restore();
    });

    y += cardH + 20;
  }

  // 3. Column Header Bar
  const drawSummaryColumnBar = (ctx: CanvasRenderingContext2D, topY: number, continuation = false): number => {
    const barH = 52;
    ctx.save();
    ctx.fillStyle = '#0f172a';
    drawRoundedRectPath(ctx, MARGIN_X, topY, CONTENT_W, barH, 10);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${PRIZE_TABLE_FONT_SIZE}px ${FONT_STACK}`;
    ctx.textAlign = 'left';
    ctx.fillText(continuation ? `${title} (Continued)` : 'ITEM / DETAILS', MARGIN_X + 18, topY + 15);

    ctx.textAlign = 'right';
    ctx.fillText('STATUS / AMOUNT', PAGE_W - MARGIN_X - 18, topY + 15);
    ctx.restore();
    return topY + barH + 10;
  };

  y = drawSummaryColumnBar(page.ctx, y, false);

  if (rows.length === 0) {
    page.ctx.save();
    page.ctx.fillStyle = '#f8fafc';
    page.ctx.strokeStyle = '#cbd5e1';
    page.ctx.lineWidth = 1.5;
    drawRoundedRectPath(page.ctx, MARGIN_X, y, CONTENT_W, 88, 14);
    page.ctx.fill();
    page.ctx.stroke();
    page.ctx.fillStyle = '#64748b';
    page.ctx.font = `600 ${PRIZE_TABLE_FONT_SIZE}px ${FONT_STACK}`;
    page.ctx.textAlign = 'center';
    page.ctx.fillText('No matching items in this section.', PAGE_W / 2, y + 33);
    page.ctx.restore();
  } else {
    const badgeColW = 156;
    const rightColW = 216;
    const textColW = CONTENT_W - badgeColW - rightColW - 52;

    rows.forEach((row, idx) => {
      page.ctx.font = `700 ${PRIZE_TABLE_FONT_SIZE}px ${FONT_STACK}`;
      const titleLines = wrapTextLines(page.ctx, row.title, textColW);
      page.ctx.font = `500 ${PRIZE_TABLE_FONT_SIZE}px ${FONT_STACK}`;
      const detailLines = row.detail ? wrapTextLines(page.ctx, row.detail, textColW) : [];
      page.ctx.font = `600 ${PRIZE_TABLE_FONT_SIZE}px ${FONT_STACK}`;
      const subDetailLines = row.subDetail ? wrapTextLines(page.ctx, row.subDetail, textColW) : [];

      const titleH = titleLines.length * PRIZE_TABLE_LINE_HEIGHT;
      const detailH = detailLines.length > 0 ? detailLines.length * PRIZE_TABLE_LINE_HEIGHT + 6 : 0;
      const subDetailH = subDetailLines.length > 0 ? subDetailLines.length * PRIZE_TABLE_LINE_HEIGHT + 6 : 0;
      const rowH = Math.max(66, titleH + detailH + subDetailH + 26);

      if (y + rowH > PAGE_H - MARGIN_BOTTOM) {
        page = startNewPage();
        y = drawSummaryColumnBar(page.ctx, MARGIN_TOP, true);
      }

      const ctx = page.ctx;
      ctx.save();
      ctx.fillStyle = idx % 2 === 1 ? '#f8fafc' : '#ffffff';
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1.5;
      drawRoundedRectPath(ctx, MARGIN_X, y, CONTENT_W, rowH, 12);
      ctx.fill();
      ctx.stroke();

      // Left badge pill
      const badgeX = MARGIN_X + 14;
      const badgeY = y + 14;
      ctx.fillStyle = headerBgHex || '#0A3C6E';
      drawRoundedRectPath(ctx, badgeX, badgeY, badgeColW - 12, 38, 8);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.font = `800 20px ${FONT_STACK}`;
      ctx.textAlign = 'center';
      const badgeText = row.badge.length > 11 ? `${row.badge.slice(0, 10)}…` : row.badge;
      ctx.fillText(badgeText, badgeX + (badgeColW - 12) / 2, badgeY + 9);

      // Middle title + detail
      const textX = MARGIN_X + badgeColW + 16;
      let textY = y + 13;
      ctx.textAlign = 'left';
      ctx.fillStyle = '#0f172a';
      ctx.font = `700 ${PRIZE_TABLE_FONT_SIZE}px ${FONT_STACK}`;
      titleLines.forEach((line) => {
        ctx.fillText(line, textX, textY);
        textY += PRIZE_TABLE_LINE_HEIGHT;
      });

      if (detailLines.length > 0) {
        textY += 4;
        ctx.fillStyle = '#475569';
        ctx.font = `500 ${PRIZE_TABLE_FONT_SIZE}px ${FONT_STACK}`;
        detailLines.forEach((line) => {
          ctx.fillText(line, textX, textY);
          textY += PRIZE_TABLE_LINE_HEIGHT;
        });
      }

      if (subDetailLines.length > 0) {
        textY += 4;
        ctx.fillStyle = '#1e293b';
        ctx.font = `600 ${PRIZE_TABLE_FONT_SIZE}px ${FONT_STACK}`;
        subDetailLines.forEach((line) => {
          ctx.fillText(line, textX, textY);
          textY += PRIZE_TABLE_LINE_HEIGHT;
        });
      }

      // Right value
      if (row.rightValue) {
        ctx.textAlign = 'right';
        ctx.fillStyle = headerBgHex || '#0A3C6E';
        ctx.font = `800 ${PRIZE_TABLE_FONT_SIZE}px ${FONT_STACK}`;
        ctx.fillText(row.rightValue, PAGE_W - MARGIN_X - 18, y + 20);
      }

      ctx.restore();
      y += rowH + 8;
    });
  }

  const totalPages = pages.length;
  pages.forEach((p, idx) => {
    drawPageFooter(p.ctx, idx + 1, totalPages);
  });

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  attachPdfThumbnailAndMetadata(pdf, pages[0]?.canvas, {
    title,
    subject: subtitle,
  });
  pages.forEach((p, idx) => {
    if (idx > 0) pdf.addPage();
    const imgData = p.canvas.toDataURL('image/jpeg', 0.8);
    pdf.addImage(imgData, 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
    p.canvas.width = 0;
    p.canvas.height = 0;
  });

  const safeFileName = `${fileName.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;
  const pdfBlob = pdf.output('blob');
  const pdfFile = new File([pdfBlob], safeFileName, { type: 'application/pdf' });

  if (navigator.share && navigator.canShare && navigator.canShare({ files: [pdfFile] })) {
    try {
      await navigator.share({
        files: [pdfFile],
        title,
        text: `${title} - ${subtitle}`,
      });
      return;
    } catch (shareErr: any) {
      if (shareErr?.name === 'AbortError') return;
      console.warn('Native PDF share failed, falling back to download:', shareErr);
    }
  }

  pdf.save(safeFileName);
}
