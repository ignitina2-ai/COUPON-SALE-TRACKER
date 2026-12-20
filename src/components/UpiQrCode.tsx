import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { TRUST_UPI_ID } from '@/types';

export function buildUpiPaymentUri({
  upiId,
  payeeName,
  amount,
}: {
  upiId: string;
  payeeName: string;
  amount: number;
}): string {
  const pa = upiId.replace(/\s+/g, '').toLowerCase();
  const isMswipeTrust = pa === TRUST_UPI_ID.toLowerCase();
  const cleanName = isMswipeTrust
    ? 'MSWIPE'
    : (payeeName.trim().replace(/[^a-zA-Z0-9 ._-]/g, ' ').replace(/\s+/g, ' ').trim() || 'Merchant');
  const pn = encodeURIComponent(cleanName);
  const hasAmount = Number.isFinite(amount) && amount > 0;
  const amountParam = hasAmount ? `&am=${amount.toFixed(2)}` : '';

  return `upi://pay?pa=${pa}&pn=${pn}${amountParam}&cu=INR`;
}

interface UpiQrCodeProps {
  upiId: string;
  payeeName: string;
  amount: number;
  fallbackImage?: string;
  alt: string;
  className?: string;
}

export default function UpiQrCode({
  upiId,
  payeeName,
  amount,
  fallbackImage,
  alt,
  className = 'w-44 h-44 object-contain',
}: UpiQrCodeProps) {
  const hasAmount = Number.isFinite(amount) && amount > 0;
  const upiUri = useMemo(
    () => buildUpiPaymentUri({ upiId, payeeName, amount }),
    [upiId, payeeName, amount]
  );

  const [dataUrl, setDataUrl] = useState<string>('');

  useEffect(() => {
    let active = true;
    if (!upiId.trim() || (!hasAmount && fallbackImage)) {
      setDataUrl('');
      return;
    }

    QRCode.toDataURL(upiUri, {
      width: 420,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#000000',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setDataUrl('');
      });

    return () => {
      active = false;
    };
  }, [upiId, upiUri, hasAmount, fallbackImage]);

  if (!hasAmount && fallbackImage) {
    return (
      <img
        src={fallbackImage}
        alt={alt}
        className={className}
      />
    );
  }

  if (!dataUrl) {
    if (fallbackImage) {
      return (
        <img
          src={fallbackImage}
          alt={alt}
          className={className}
        />
      );
    }
    return <div className={`${className} bg-slate-100 rounded-lg animate-pulse`} />;
  }

  return (
    <img
      src={dataUrl}
      alt={alt}
      className={className}
    />
  );
}
