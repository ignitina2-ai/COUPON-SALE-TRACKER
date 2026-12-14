import React, { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

interface AnimatedNumberProps {
  value: number;
  duration?: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  locale?: string;
  startFromZero?: boolean;
  className?: string;
}

const easeOutCubic = (t: number): number => 1 - Math.pow(1 - t, 3);

const AnimatedNumber: React.FC<AnimatedNumberProps> = ({
  value,
  duration = 680,
  decimals = 0,
  prefix = '',
  suffix = '',
  locale = 'en-IN',
  startFromZero = true,
  className,
}) => {
  const safeTarget = Number.isFinite(value) ? value : 0;
  const [displayValue, setDisplayValue] = useState<number>(() =>
    startFromZero ? 0 : safeTarget
  );

  const currentRef = useRef<number>(startFromZero ? 0 : safeTarget);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion || duration <= 0) {
      currentRef.current = safeTarget;
      setDisplayValue(safeTarget);
      return;
    }

    const fromValue = currentRef.current;
    if (fromValue === safeTarget) {
      setDisplayValue(safeTarget);
      return;
    }

    let startTime: number | null = null;

    const tick = (timestamp: number) => {
      if (startTime === null) startTime = timestamp;
      const elapsed = timestamp - startTime;
      const progress = Math.min(1, elapsed / duration);
      const eased = easeOutCubic(progress);
      const next = fromValue + (safeTarget - fromValue) * eased;

      currentRef.current = next;
      setDisplayValue(next);

      if (progress < 1) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        currentRef.current = safeTarget;
        setDisplayValue(safeTarget);
        rafRef.current = null;
      }
    };

    rafRef.current = requestAnimationFrame(tick);

    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [safeTarget, duration]);

  const factor = Math.pow(10, decimals);
  const rounded = Math.round(displayValue * factor) / factor;
  const isNegative = rounded < 0;
  const absFormatted = Math.abs(rounded).toLocaleString(locale, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

  const signPrefix = isNegative ? '-' : '';

  return (
    <span className={cn('tabular-nums', className)}>
      {signPrefix}
      {prefix}
      {absFormatted}
      {suffix}
    </span>
  );
};

export default AnimatedNumber;
