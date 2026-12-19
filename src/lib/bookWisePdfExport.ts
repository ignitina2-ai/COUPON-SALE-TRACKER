import { jsPDF } from 'jspdf';

export interface BookWisePdfRow {
  bookLabel: string;
  couponLabel: string;
  couponsCount: number;
  buyerName: string;
  phone: string;
  area: string;
  saleDate: string;
  paymentLabel: string;
  amountText: string;
  treasurerPaid: boolean;
  isPartial?: boolean;
  isRepeat?: boolean;
}

export interface BookWisePdfOptions {
  viewMode: 'individual' | 'entry';
  rows: BookWisePdfRow[];
  summary: {
    totalRows: number;
    uniqueBooks: number;
    totalCoupons: number;
    totalAmount: number;
    paidAmount: number;
    creditAmount: number;
    treasurerPaidCount: number;
  };
  filterSummary?: string;
  filename?: string;
}

const FONT_STACK =
  '"Inter", "Anek Malayalam Only", "Anek Malayalam", "Noto Sans Malayalam", system-ui, -apple-system, sans-serif';

const PAGE_W = 1360;
const PAGE_H = 1924;
const MARGIN_X = 52;
const MARGIN_TOP = 52;
const MARGIN_BOTTOM = 68;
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
        // Fallback gracefully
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

function wrapTextLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const safe = String(text ?? '').replace(/\r\n/g, '\n');
  if (!safe.trim()) return ['-'];

  const paragraphs = safe.split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      lines.push('');
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = '';

    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        if (current) {
          lines.push(current);
          current = '';
        }
        if (ctx.measureText(word).width > maxWidth) {
          let chunk = '';
          for (const ch of Array.from(word)) {
            const next = chunk + ch;
            if (ctx.measureText(next).width > maxWidth && chunk) {
              lines.push(chunk);
              chunk = ch;
            } else {
              chunk = next;
            }
          }
          current = chunk;
        } else {
          current = word;
        }
      }
    }
    if (current) lines.push(current);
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
  fillBg?: string;
  textColors?: Array<string | undefined>;
}

function drawHeader(
  ctx: CanvasRenderingContext2D,
  subtitle: string,
  title: string,
  metaLine: string
): number {
  let y = MARGIN_TOP;
  ctx.save();
  ctx.textAlign = 'left';

  ctx.font = `800 28px ${FONT_STACK}`;
  ctx.fillStyle = '#0f172a';
  ctx.fillText('ST. CASIMIR CHARITABLE TRUST, KADAVOOR', MARGIN_X, y);
  y += 36;

  ctx.font = `600 17px ${FONT_STACK}`;
  ctx.fillStyle = '#475569';
  ctx.fillText(subtitle, MARGIN_X, y);
  y += 28;

  ctx.font = `800 22px ${FONT_STACK}`;
  ctx.fillStyle = '#1e3a8a';
  ctx.fillText(title, MARGIN_X, y);
  y += 30;

  ctx.font = `500 15px ${FONT_STACK}`;
  ctx.fillStyle = '#64748b';
  for (const line of wrapTextLines(ctx, metaLine, CONTENT_W)) {
    ctx.fillText(line, MARGIN_X, y);
    y += 21;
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

function drawTableHeader(ctx: CanvasRenderingContext2D, columns: TableColumn[], y: number): number {
  const headerH = 42;
  ctx.save();
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(MARGIN_X, y, CONTENT_W, headerH);

  let x = MARGIN_X;
  ctx.font = `700 15px ${FONT_STACK}`;
  ctx.fillStyle = '#ffffff';

  for (const col of columns) {
    const padX = 10;
    if (col.align === 'center') {
      ctx.textAlign = 'center';
      ctx.fillText(col.header, x + col.width / 2, y + 13);
    } else if (col.align === 'right') {
      ctx.textAlign = 'right';
      ctx.fillText(col.header, x + col.width - padX, y + 13);
    } else {
      ctx.textAlign = 'left';
      ctx.fillText(col.header, x + padX, y + 13);
    }
    x += col.width;
  }

  ctx.restore();
  return y + headerH;
}

function prepareRows(
  ctx: CanvasRenderingContext2D,
  columns: TableColumn[],
  rows: BookWisePdfRow[]
): PreparedRow[] {
  const fontSize = 15;
  const lineHeight = 20;
  const padY = 9;

  return rows.map((r) => {
    const rowValues = [
      r.bookLabel,
      r.couponLabel,
      r.buyerName,
      r.area || '-',
      r.phone || '-',
      r.saleDate || '-',
      r.paymentLabel,
      r.amountText,
      r.treasurerPaid ? 'PAID' : 'PENDING',
    ];

    let maxLines = 1;
    const cells = columns.map((col, cIdx) => {
      ctx.font = `${col.bold ? '700' : '500'} ${fontSize}px ${FONT_STACK}`;
      const wrapped = wrapTextLines(ctx, rowValues[cIdx] ?? '-', col.width - 18);
      if (wrapped.length > maxLines) maxLines = wrapped.length;
      return wrapped;
    });

    const height = Math.max(36, maxLines * lineHeight + padY * 2);
    return {
      cells,
      height,
      fillBg: r.isRepeat ? '#fff1f2' : undefined,
      textColors: [
        r.isRepeat ? '#be123c' : '#1e3a8a',
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        r.paymentLabel.toLowerCase().includes('credit') ? '#b91c1c' : '#0f172a',
        '#0f172a',
        r.treasurerPaid ? '#15803d' : '#b45309',
      ],
    };
  });
}

function drawPreparedRow(
  ctx: CanvasRenderingContext2D,
  columns: TableColumn[],
  row: PreparedRow,
  y: number,
  isAlt: boolean
): number {
  const fontSize = 15;
  const lineHeight = 20;
  const padY = 9;

  ctx.save();
  ctx.fillStyle = row.fillBg || (isAlt ? '#f8fafc' : '#ffffff');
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

    ctx.font = `${col.bold ? '700' : '500'} ${fontSize}px ${FONT_STACK}`;
    ctx.fillStyle = row.textColors?.[cIdx] || col.color || '#0f172a';

    const totalTextH = lines.length * lineHeight;
    const startY = y + Math.max(padY, Math.floor((row.height - totalTextH) / 2));

    for (let lIdx = 0; lIdx < lines.length; lIdx++) {
      const lineY = startY + lIdx * lineHeight;
      if (col.align === 'center') {
        ctx.textAlign = 'center';
        ctx.fillText(lines[lIdx], x + col.width / 2, lineY);
      } else if (col.align === 'right') {
        ctx.textAlign = 'right';
        ctx.fillText(lines[lIdx], x + col.width - 10, lineY);
      } else {
        ctx.textAlign = 'left';
        ctx.fillText(lines[lIdx], x + 10, lineY);
      }
    }
    x += col.width;
  }

  ctx.restore();
  return y + row.height;
}

function drawFooter(ctx: CanvasRenderingContext2D, pageNum: number, totalPages: number) {
  ctx.save();
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(MARGIN_X, PAGE_H - 46);
  ctx.lineTo(PAGE_W - MARGIN_X, PAGE_H - 46);
  ctx.stroke();

  ctx.font = `600 15px ${FONT_STACK}`;
  ctx.fillStyle = '#64748b';
  ctx.textAlign = 'left';
  ctx.fillText('St. Casimir Charitable Trust • Book-Wise Coupon Sales Report 2026', MARGIN_X, PAGE_H - 34);

  ctx.textAlign = 'right';
  ctx.fillText(`Page ${pageNum} of ${totalPages}`, PAGE_W - MARGIN_X, PAGE_H - 34);
  ctx.restore();
}

export async function exportBookWisePDF(options: BookWisePdfOptions): Promise<void> {
  await ensureFontsLoaded();

  const { viewMode, rows, summary, filterSummary, filename } = options;
  const dateStr = new Date().toLocaleString('en-IN');

  // Total width = 1256 (= CONTENT_W = 1360 - 104)
  const columns: TableColumn[] = [
    { header: 'Book No.', width: 118, align: 'center', bold: true },
    { header: 'Coupon Range', width: 152, align: 'center' },
    { header: 'Buyer / Sponsor', width: 248, bold: true },
    { header: 'Area / Place', width: 148 },
    { header: 'Phone', width: 136, align: 'center' },
    { header: 'Date', width: 112, align: 'center' },
    { header: 'Payment', width: 132, align: 'center', bold: true },
    { header: 'Amount', width: 114, align: 'right', bold: true },
    { header: 'Treasurer', width: 96, align: 'center', bold: true },
  ];

  const pages: Array<{ canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D }> = [];
  const startNewPage = () => {
    const p = createA4Canvas();
    pages.push(p);
    return p;
  };

  let page = startNewPage();
  const modeTitle =
    viewMode === 'individual'
      ? `Book-Wise Sold Books Ledger (${rows.length} Books)`
      : `Book-Wise Sale Entries Report (${rows.length} Entries)`;

  const metaParts = [
    `Generated: ${dateStr}`,
    `Unique Books: ${summary.uniqueBooks}`,
    `Coupons: ${summary.totalCoupons.toLocaleString('en-IN')}`,
    `Total Value: Rs. ${summary.totalAmount.toLocaleString('en-IN')}`,
    `Credit: Rs. ${summary.creditAmount.toLocaleString('en-IN')}`,
  ];
  if (filterSummary) metaParts.push(filterSummary);

  let y = drawHeader(
    page.ctx,
    'SCC Trust Lucky Coupon Sale 2026 • Book Wise Sales Register',
    modeTitle,
    metaParts.join('  |  ')
  );

  const prepared = prepareRows(page.ctx, columns, rows);
  y = drawTableHeader(page.ctx, columns, y);

  if (prepared.length === 0) {
    page.ctx.font = `600 18px ${FONT_STACK}`;
    page.ctx.fillStyle = '#64748b';
    page.ctx.textAlign = 'center';
    page.ctx.fillText('No sold book records match the selected filters.', PAGE_W / 2, y + 40);
  } else {
    prepared.forEach((row, idx) => {
      if (y + row.height > PAGE_H - MARGIN_BOTTOM) {
        page = startNewPage();
        y = drawTableHeader(page.ctx, columns, MARGIN_TOP);
      }
      y = drawPreparedRow(page.ctx, columns, row, y, idx % 2 === 1);
    });
  }

  const totalPages = pages.length;
  pages.forEach((p, idx) => drawFooter(p.ctx, idx + 1, totalPages));

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  pages.forEach((p, idx) => {
    if (idx > 0) pdf.addPage();
    const imgData = p.canvas.toDataURL('image/jpeg', 0.88);
    pdf.addImage(imgData, 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
    p.canvas.width = 0;
    p.canvas.height = 0;
  });

  const outName =
    filename || `SCC_Trust_Book_Wise_Sales_${new Date().toISOString().slice(0, 10)}.pdf`;
  pdf.save(outName);
}
