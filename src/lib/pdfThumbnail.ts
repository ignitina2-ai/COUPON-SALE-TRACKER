import { jsPDF } from 'jspdf';

export interface PdfMetadata {
  title: string;
  subject?: string;
  author?: string;
  creator?: string;
}

/**
 * Attaches an ISO 32000-1 `/Thumb` JPEG Image XObject to page 1 of a jsPDF document
 * and writes standard document metadata so PDF viewers and share targets can read
 * a fast embedded preview thumbnail.
 * Must be called BEFORE clearing `sourceCanvas.width = 0` and BEFORE `pdf.output()` / `pdf.save()`.
 */
export function attachPdfThumbnailAndMetadata(
  pdf: jsPDF,
  sourceCanvas: HTMLCanvasElement | undefined,
  meta: PdfMetadata
): void {
  try {
    pdf.setProperties({
      title: meta.title,
      subject: meta.subject || meta.title,
      author: meta.author || 'St. Casimir Charitable Trust, Kadavoor',
      creator: meta.creator || 'Coupon Sale Tracker',
    });
  } catch {
    // Non-fatal metadata error
  }

  if (!sourceCanvas || !sourceCanvas.width || !sourceCanvas.height) {
    return;
  }

  try {
    const targetW = 160;
    const targetH = Math.max(1, Math.round((sourceCanvas.height / sourceCanvas.width) * targetW));

    const thumbCanvas = document.createElement('canvas');
    thumbCanvas.width = targetW;
    thumbCanvas.height = targetH;
    const tCtx = thumbCanvas.getContext('2d');
    if (!tCtx) return;

    tCtx.fillStyle = '#ffffff';
    tCtx.fillRect(0, 0, targetW, targetH);
    tCtx.imageSmoothingEnabled = true;
    tCtx.imageSmoothingQuality = 'high';
    tCtx.drawImage(sourceCanvas, 0, 0, targetW, targetH);

    const dataUrl = thumbCanvas.toDataURL('image/jpeg', 0.8);
    thumbCanvas.width = 0;
    thumbCanvas.height = 0;

    const base64Marker = 'base64,';
    const markerIdx = dataUrl.indexOf(base64Marker);
    if (markerIdx === -1) return;

    const rawBytes = atob(dataUrl.slice(markerIdx + base64Marker.length));
    if (!rawBytes.length) return;

    const internal = pdf.internal as unknown as {
      events: {
        subscribe: (event: string, cb: (payload?: { pageNumber?: number }) => void) => void;
      };
      newObjectDeferred: () => number;
      newObjectDeferredBegin: (objId: number, doOutput?: boolean) => void;
      write: (line: string) => void;
    };

    let thumbObjId = 0;

    internal.events.subscribe('putPage', (info) => {
      if (info?.pageNumber === 1) {
        thumbObjId = internal.newObjectDeferred();
        internal.write(`/Thumb ${thumbObjId} 0 R`);
      }
    });

    internal.events.subscribe('putAdditionalObjects', () => {
      if (!thumbObjId) return;
      internal.newObjectDeferredBegin(thumbObjId, true);
      internal.write(
        `<</Type /XObject /Subtype /Image /Width ${targetW} /Height ${targetH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${rawBytes.length}>>`
      );
      internal.write('stream');
      internal.write(rawBytes);
      internal.write('endstream');
      internal.write('endobj');
    });
  } catch (err) {
    console.warn('Could not attach PDF thumbnail:', err);
  }
}
