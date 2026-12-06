import { Transaction, COUPONS_PER_BOOK } from '@/types';

export interface NumberRange {
  start: number;
  end: number;
}

export interface ParsedSpecs {
  ranges: NumberRange[];
  tokens: string[];
}

export interface TransactionConflictItem {
  transaction: Transaction;
  overlappingBooks: string[];
  overlappingCoupons: string[];
}

export interface DuplicateCheckResult {
  hasDuplicate: boolean;
  overlappingBooks: string[];
  overlappingCoupons: string[];
  conflicts: TransactionConflictItem[];
}

/**
 * Parses a Book Number or Coupon Number string (e.g. "1-25", "B-108", "1-5, 8, 10 to 12=11",
 * "1520-1524", "1 - 10=10 coupons") into merged numeric intervals plus normalized non-numeric tokens.
 */
export function parseNumberSpecs(rawInput?: string): ParsedSpecs {
  if (!rawInput || typeof rawInput !== 'string') {
    return { ranges: [], tokens: [] };
  }

  // Strip "=25", "=10 coupons", trailing labels
  const beforeEquals = rawInput.split('=')[0].trim();
  if (!beforeEquals) {
    return { ranges: [], tokens: [] };
  }

  const segments = beforeEquals.split(/[,;&\n]+|\band\b/i);
  const rawRanges: NumberRange[] = [];
  const tokenSet = new Set<string>();

  for (const rawSeg of segments) {
    let seg = rawSeg
      .trim()
      // Remove trailing unit words like "books", "coupons", "nos"
      .replace(/\b(?:books?|coupons?|nos?|pcs?)\b\.?$/i, '')
      .trim();

    if (!seg) continue;

    // Strip optional leading book/coupon prefix before checking numeric patterns:
    // e.g. "B-108" -> "108", "Book 5" -> "5", "B1 - B5" -> "1 - 5", "C-101 to C-110" -> "101 to 110"
    const normalizedSeg = seg
      .replace(/^(?:books?|coupons?|bk|cp|[bc])\s*[-:#.]?\s*/i, '')
      .replace(/([-–—]|\bto\b)\s*(?:books?|coupons?|bk|cp|[bc])\s*[-:#.]?\s*/gi, '$1 ')
      .trim();

    // Check numeric range: "1-25", "1 - 25", "1 to 25", "1–25", "1—25"
    const rangeMatch = normalizedSeg.match(/^(\d+)\s*(?:[-–—]|to)\s*(\d+)$/i);
    if (rangeMatch) {
      const a = parseInt(rangeMatch[1], 10);
      const b = parseInt(rangeMatch[2], 10);
      if (!isNaN(a) && !isNaN(b) && a > 0 && b > 0) {
        rawRanges.push({
          start: Math.min(a, b),
          end: Math.max(a, b),
        });
        continue;
      }
    }

    // Check standalone positive integer: "71", "071" -> 71
    const singleMatch = normalizedSeg.match(/^(\d+)$/);
    if (singleMatch) {
      const n = parseInt(singleMatch[1], 10);
      if (!isNaN(n) && n > 0) {
        rawRanges.push({ start: n, end: n });
        continue;
      }
    }

    // Fallback: non-numeric identifier token (e.g. "SERIES-A-12")
    const cleanedToken = seg.toLowerCase().replace(/\s+/g, '');
    if (cleanedToken && cleanedToken !== '-') {
      tokenSet.add(cleanedToken);
    }
  }

  return {
    ranges: mergeRanges(rawRanges),
    tokens: Array.from(tokenSet),
  };
}

export function mergeRanges(ranges: NumberRange[]): NumberRange[] {
  if (ranges.length <= 1) return [...ranges];
  const sorted = [...ranges].sort((a, b) => a.start - b.start || a.end - b.end);
  const merged: NumberRange[] = [sorted[0]];
  for (let i = 1; i < sorted.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = sorted[i];
    if (curr.start <= prev.end + 1) {
      prev.end = Math.max(prev.end, curr.end);
    } else {
      merged.push({ ...curr });
    }
  }
  return merged;
}

export function formatRanges(ranges: NumberRange[], tokens: string[] = []): string[] {
  const formatted = ranges.map((r) => (r.start === r.end ? `${r.start}` : `${r.start}-${r.end}`));
  return [...formatted, ...tokens];
}

function findOverlaps(a: ParsedSpecs, b: ParsedSpecs): string[] {
  const overlappingRanges: NumberRange[] = [];

  for (const rA of a.ranges) {
    for (const rB of b.ranges) {
      if (rA.start <= rB.end && rB.start <= rA.end) {
        overlappingRanges.push({
          start: Math.max(rA.start, rB.start),
          end: Math.min(rA.end, rB.end),
        });
      }
    }
  }

  const overlappingTokens: string[] = [];
  if (a.tokens.length > 0 && b.tokens.length > 0) {
    const bSet = new Set(b.tokens);
    for (const tok of a.tokens) {
      if (bSet.has(tok)) {
        overlappingTokens.push(tok);
      }
    }
  }

  return formatRanges(mergeRanges(overlappingRanges), overlappingTokens);
}

interface EffectiveSpecs {
  bookSpecs: ParsedSpecs;
  couponSpecs: ParsedSpecs;
}

/**
 * Extracts effective Book specs and Coupon specs for a transaction.
 * - Claims Book numbers whenever `books > 0` OR no explicit `couponNumber` was entered
 *   (so split-book individual coupon sales with `books === 0` + explicit `couponNumber`
 *    only claim their specific coupon numbers, allowing other coupons from the same book).
 * - Claims Coupon numbers from `couponNumber` PLUS coupon ranges derived from claimed whole books.
 */
export function getEffectiveSpecs(tx: {
  bookNumber?: string;
  couponNumber?: string;
  books?: number;
  coupons?: number;
}): EffectiveSpecs {
  const rawBookSpecs = parseNumberSpecs(tx.bookNumber);
  const rawCouponSpecs = parseNumberSpecs(tx.couponNumber);
  const hasExplicitCoupons = rawCouponSpecs.ranges.length > 0 || rawCouponSpecs.tokens.length > 0;
  const booksCount = Number(tx.books) || 0;
  const couponsCount = Number(tx.coupons) || 0;

  // Treat bookNumber as claiming the whole book if booksCount > 0, OR no explicit couponNumber/coupons split is given
  const claimsWholeBook =
    (rawBookSpecs.ranges.length > 0 || rawBookSpecs.tokens.length > 0) &&
    (booksCount > 0 || !hasExplicitCoupons || couponsCount === 0);

  const bookSpecs: ParsedSpecs = claimsWholeBook ? rawBookSpecs : { ranges: [], tokens: [] };

  const bookDerivedCouponRanges: NumberRange[] = claimsWholeBook
    ? rawBookSpecs.ranges.map((r) => ({
        start: (r.start - 1) * COUPONS_PER_BOOK + 1,
        end: r.end * COUPONS_PER_BOOK,
      }))
    : [];

  const couponSpecs: ParsedSpecs = {
    ranges: mergeRanges([...rawCouponSpecs.ranges, ...bookDerivedCouponRanges]),
    tokens: rawCouponSpecs.tokens,
  };

  return { bookSpecs, couponSpecs };
}

/**
 * Checks whether a candidate transaction (from Add/Edit form or CSV import) repeats or overlaps
 * any Book Number or Coupon Number with existing transactions.
 */
export function checkTransactionDuplicate(
  candidate: {
    id?: string;
    bookNumber?: string;
    couponNumber?: string;
    books?: number;
    coupons?: number;
  },
  existingTransactions: Transaction[],
  excludeId?: string
): DuplicateCheckResult {
  const candSpecs = getEffectiveSpecs(candidate);
  const hasAnyBook = candSpecs.bookSpecs.ranges.length > 0 || candSpecs.bookSpecs.tokens.length > 0;
  const hasAnyCoupon = candSpecs.couponSpecs.ranges.length > 0 || candSpecs.couponSpecs.tokens.length > 0;

  if (!hasAnyBook && !hasAnyCoupon) {
    return {
      hasDuplicate: false,
      overlappingBooks: [],
      overlappingCoupons: [],
      conflicts: [],
    };
  }

  const allBookOverlapSet = new Set<string>();
  const allCouponOverlapSet = new Set<string>();
  const conflicts: TransactionConflictItem[] = [];

  for (const existing of existingTransactions || []) {
    if (!existing) continue;
    if (excludeId && existing.id === excludeId) continue;
    if (candidate.id && existing.id === candidate.id) continue;

    const exSpecs = getEffectiveSpecs(existing);
    const bookOverlaps = hasAnyBook ? findOverlaps(candSpecs.bookSpecs, exSpecs.bookSpecs) : [];
    const couponOverlaps = hasAnyCoupon ? findOverlaps(candSpecs.couponSpecs, exSpecs.couponSpecs) : [];

    if (bookOverlaps.length > 0 || couponOverlaps.length > 0) {
      bookOverlaps.forEach((b) => allBookOverlapSet.add(b));
      couponOverlaps.forEach((c) => allCouponOverlapSet.add(c));
      conflicts.push({
        transaction: existing,
        overlappingBooks: bookOverlaps,
        overlappingCoupons: couponOverlaps,
      });
    }
  }

  return {
    hasDuplicate: conflicts.length > 0,
    overlappingBooks: Array.from(allBookOverlapSet),
    overlappingCoupons: Array.from(allCouponOverlapSet),
    conflicts,
  };
}

/**
 * Scans all existing transactions and builds a map of transaction ID -> duplicate/repeat info
 * so any previously saved repeat entries are automatically tagged in Transaction History.
 */
export function buildDuplicateTransactionMap(
  transactions: Transaction[]
): Map<string, DuplicateCheckResult> {
  const resultMap = new Map<string, DuplicateCheckResult>();
  if (!Array.isArray(transactions) || transactions.length < 2) {
    return resultMap;
  }

  const cachedSpecs = transactions.map((tx) => ({
    tx,
    specs: getEffectiveSpecs(tx),
  }));

  for (let i = 0; i < cachedSpecs.length; i++) {
    const itemA = cachedSpecs[i];
    const hasA =
      itemA.specs.bookSpecs.ranges.length > 0 ||
      itemA.specs.bookSpecs.tokens.length > 0 ||
      itemA.specs.couponSpecs.ranges.length > 0 ||
      itemA.specs.couponSpecs.tokens.length > 0;
    if (!hasA) continue;

    for (let j = i + 1; j < cachedSpecs.length; j++) {
      const itemB = cachedSpecs[j];
      const bookOverlaps = findOverlaps(itemA.specs.bookSpecs, itemB.specs.bookSpecs);
      const couponOverlaps = findOverlaps(itemA.specs.couponSpecs, itemB.specs.couponSpecs);

      if (bookOverlaps.length > 0 || couponOverlaps.length > 0) {
        const recordConflict = (
          ownerId: string,
          otherTx: Transaction,
          books: string[],
          coupons: string[]
        ) => {
          const prev = resultMap.get(ownerId) || {
            hasDuplicate: true,
            overlappingBooks: [],
            overlappingCoupons: [],
            conflicts: [],
          };
          const bookSet = new Set([...prev.overlappingBooks, ...books]);
          const couponSet = new Set([...prev.overlappingCoupons, ...coupons]);
          prev.overlappingBooks = Array.from(bookSet);
          prev.overlappingCoupons = Array.from(couponSet);
          prev.conflicts.push({
            transaction: otherTx,
            overlappingBooks: books,
            overlappingCoupons: coupons,
          });
          resultMap.set(ownerId, prev);
        };

        recordConflict(itemA.tx.id, itemB.tx, bookOverlaps, couponOverlaps);
        recordConflict(itemB.tx.id, itemA.tx, bookOverlaps, couponOverlaps);
      }
    }
  }

  return resultMap;
}
