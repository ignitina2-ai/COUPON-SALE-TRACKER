import { jsPDF } from 'jspdf';
import { PrizeItem, PrizeTrackingMap, ReceivedAmountEntry } from '@/data/prizesData';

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

async function ensureFontsLoaded(): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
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

function drawTableHeaderRow(
  ctx: CanvasRenderingContext2D,
  columns: TableColumn[],
  y: number,
  headerBg = '#1b5e20',
  fontSize = 16
): number {
  const headerH = 44;
  ctx.save();
  ctx.fillStyle = headerBg;
  ctx.fillRect(MARGIN_X, y, CONTENT_W, headerH);

  let x = MARGIN_X;
  ctx.font = `700 ${fontSize}px ${FONT_STACK}`;
  ctx.fillStyle = '#ffffff';

  for (const col of columns) {
    const padX = 10;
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
  fontSize = 17,
  lineHeight = 23,
  padY = 10
): PreparedRow[] {
  return rows.map((row, rIdx) => {
    let maxLines = 1;
    const cells = columns.map((col, cIdx) => {
      measureCtx.font = `${col.bold ? '700' : '500'} ${fontSize}px ${FONT_STACK}`;
      const wrapped = wrapTextLines(measureCtx, row[cIdx] ?? '', col.width - 24);
      if (wrapped.length > maxLines) maxLines = wrapped.length;
      return wrapped;
    });
    const height = Math.max(38, maxLines * lineHeight + padY * 2);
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
  fontSize = 17,
  lineHeight = 23,
  padY = 10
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
        ctx.fillText(lines[lIdx], x + col.width - 12, lineY);
      } else {
        ctx.textAlign = 'left';
        ctx.fillText(lines[lIdx], x + 12, lineY);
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
      { header: '#', width: 60, align: 'center' },
      { header: 'Category Name', width: 368, bold: true },
      { header: 'Total', width: 100, align: 'center' },
      { header: 'Collected', width: 120, align: 'center', bold: true },
      { header: 'Progress', width: 120, align: 'center' },
      { header: 'Sponsor', width: 115, align: 'center' },
      { header: 'Cash', width: 115, align: 'center' },
      { header: 'Trust', width: 125, align: 'center' },
      { header: 'Pending', width: 125, align: 'center' },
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
      { header: '#', width: 50, align: 'center' },
      { header: 'Prize No', width: 115, bold: true, color: '#065f46' },
      { header: 'Prize Item', width: 195, bold: true },
      { header: 'Display Sponsor', width: 285, color: '#065f46' },
      { header: 'Original Sponsor Details', width: 285, color: '#334155' },
      { header: 'Contact No.', width: 163, bold: true },
      { header: 'Cost Amount', width: 155, align: 'right', bold: true },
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

    const preparedTrust = measureAndPrepareRows(page.ctx, trustCols, trustRows, undefined, 15, 20, 9);
    y = drawTableHeaderRow(page.ctx, trustCols, y, '#b45309', 15);

    preparedTrust.forEach((row, idx) => {
      if (y + row.height > PAGE_H - MARGIN_BOTTOM) {
        page = startNewPage();
        y = drawTableHeaderRow(page.ctx, trustCols, MARGIN_TOP, '#b45309', 15);
      }
      y = drawPreparedRow(page.ctx, trustCols, row, y, idx % 2 === 1, 15, 20, 9);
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
      { header: '#', width: 50, align: 'center' },
      { header: 'Prize No', width: 115, bold: true, color: '#b45309' },
      { header: 'Prize Item', width: 195, bold: true },
      { header: 'Display Sponsor', width: 285, color: '#065f46' },
      { header: 'Original Sponsor Details', width: 285, color: '#334155' },
      { header: 'Contact No.', width: 163, bold: true },
      { header: 'Cash Amount', width: 155, align: 'right', bold: true, color: '#b45309' },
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

    const preparedCash = measureAndPrepareRows(page.ctx, cashCols, cashRows, undefined, 15, 20, 9);
    y = drawTableHeaderRow(page.ctx, cashCols, y, '#d97706', 15);

    preparedCash.forEach((row, idx) => {
      if (y + row.height > PAGE_H - MARGIN_BOTTOM) {
        page = startNewPage();
        y = drawTableHeaderRow(page.ctx, cashCols, MARGIN_TOP, '#d97706', 15);
      }
      y = drawPreparedRow(page.ctx, cashCols, row, y, idx % 2 === 1, 15, 20, 9);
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
      { header: 'Prize No.', width: 108, bold: true, color: '#065f46' },
      { header: 'Prize Item', width: 195, bold: true, color: '#0f172a' },
      { header: 'Display Sponsor', width: 315, color: '#065f46' },
      { header: 'Original Sponsor Details', width: 315, color: '#334155' },
      { header: 'Contact Number', width: 165, bold: true, color: '#1e293b' },
      { header: 'Status', width: 150, bold: true },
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
              statusText = 'Own / Sponsor';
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

    const prepared = measureAndPrepareRows(page.ctx, columns, rawRows, rowStyles, 15, 20, 9);
    y = drawTableHeaderRow(page.ctx, columns, y, '#1b5e20', 15);

    prepared.forEach((row, idx) => {
      if (y + row.height > PAGE_H - MARGIN_BOTTOM) {
        page = startNewPage();
        y = drawTableHeaderRow(page.ctx, columns, MARGIN_TOP, '#1b5e20', 15);
      }
      y = drawPreparedRow(page.ctx, columns, row, y, idx % 2 === 1, 15, 20, 9);
    });
  }

  const totalPages = pages.length;
  pages.forEach((p, idx) => {
    drawPageFooter(p.ctx, idx + 1, totalPages);
  });

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  pages.forEach((p, idx) => {
    if (idx > 0) pdf.addPage();
    const imgData = p.canvas.toDataURL('image/png');
    pdf.addImage(imgData, 'PNG', 0, 0, 210, 297, undefined, 'FAST');
  });

  const outName =
    filename ||
    `StCasimir_LuckyDraw_PrizeReport_${type}_${new Date().toISOString().slice(0, 10)}.pdf`;
  pdf.save(outName);
}
