import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Delete, X } from 'lucide-react';
import { cn } from '@/lib/utils';

interface AmountCalculatorModalProps {
  isOpen: boolean;
  initialAmount: string;
  onApply: (amount: string) => void;
  onClose: () => void;
}

type Operator = '+' | '-' | '*' | '/';

const OPERATORS: Operator[] = ['+', '-', '*', '/'];

const OPERATOR_DISPLAY: Record<Operator, string> = {
  '+': '+',
  '-': '−',
  '*': '×',
  '/': '÷',
};

function isOperator(ch: string): ch is Operator {
  return OPERATORS.includes(ch as Operator);
}

/**
 * Safely evaluates an arithmetic expression containing non-negative/signed numbers
 * and +, -, *, / operators with standard operator precedence (no eval/Function).
 */
function evaluateExpression(rawExpr: string): { value: number | null; error: string | null } {
  const cleaned = rawExpr.replace(/\s+/g, '');
  if (!cleaned) return { value: 0, error: null };

  // Strip trailing operator so partial expressions like "500+" evaluate cleanly to 500
  const trimmed = isOperator(cleaned[cleaned.length - 1])
    ? cleaned.slice(0, -1)
    : cleaned;

  if (!trimmed) return { value: 0, error: null };

  // Tokenize numbers and operators
  const tokens: Array<number | Operator> = [];
  let i = 0;

  while (i < trimmed.length) {
    const ch = trimmed[i];

    // Unary leading minus or minus right after an operator
    const isUnaryMinus =
      ch === '-' && (tokens.length === 0 || typeof tokens[tokens.length - 1] === 'string');

    if (isUnaryMinus || (ch >= '0' && ch <= '9') || ch === '.') {
      let numStr = '';
      if (isUnaryMinus) {
        numStr += '-';
        i++;
      }
      let dotSeen = false;
      while (i < trimmed.length && ((trimmed[i] >= '0' && trimmed[i] <= '9') || trimmed[i] === '.')) {
        if (trimmed[i] === '.') {
          if (dotSeen) return { value: null, error: 'Invalid decimal format' };
          dotSeen = true;
        }
        numStr += trimmed[i];
        i++;
      }
      const parsed = Number(numStr);
      if (!Number.isFinite(parsed)) {
        return { value: null, error: 'Invalid number' };
      }
      tokens.push(parsed);
      continue;
    }

    if (isOperator(ch)) {
      tokens.push(ch);
      i++;
      continue;
    }

    return { value: null, error: 'Invalid character' };
  }

  if (tokens.length === 0) return { value: 0, error: null };
  if (typeof tokens[tokens.length - 1] !== 'number') {
    return { value: null, error: 'Incomplete expression' };
  }

  // Pass 1: evaluate * and /
  const addSubTokens: Array<number | '+' | '-'> = [];
  let idx = 0;
  while (idx < tokens.length) {
    const token = tokens[idx];
    if (token === '*' || token === '/') {
      const prev = addSubTokens.pop();
      const next = tokens[idx + 1];
      if (typeof prev !== 'number' || typeof next !== 'number') {
        return { value: null, error: 'Invalid expression' };
      }
      if (token === '/' && next === 0) {
        return { value: null, error: 'Cannot divide by zero' };
      }
      addSubTokens.push(token === '*' ? prev * next : prev / next);
      idx += 2;
    } else {
      addSubTokens.push(token as number | '+' | '-');
      idx += 1;
    }
  }

  // Pass 2: evaluate + and -
  let total = addSubTokens[0];
  if (typeof total !== 'number') return { value: null, error: 'Invalid expression' };

  for (let j = 1; j < addSubTokens.length; j += 2) {
    const op = addSubTokens[j];
    const rhs = addSubTokens[j + 1];
    if (typeof rhs !== 'number') return { value: null, error: 'Invalid expression' };
    if (op === '+') total += rhs;
    else if (op === '-') total -= rhs;
  }

  if (!Number.isFinite(total)) {
    return { value: null, error: 'Result out of range' };
  }

  // Round floating point noise to 2 decimals
  const rounded = Math.round(total * 100) / 100;
  return { value: rounded, error: null };
}

function formatNumberForInput(num: number): string {
  const rounded = Math.round(num * 100) / 100;
  if (Number.isInteger(rounded)) return String(rounded);
  return rounded.toFixed(2).replace(/\.?0+$/, '');
}

function formatExpressionDisplay(expr: string): string {
  if (!expr) return '0';
  return expr.replace(/[+\-*/]/g, (match, offset) => {
    if (match === '-' && offset === 0) return '-';
    const op = match as Operator;
    return ` ${OPERATOR_DISPLAY[op]} `;
  });
}

const AmountCalculatorModal: React.FC<AmountCalculatorModalProps> = ({
  isOpen,
  initialAmount,
  onApply,
  onClose,
}) => {
  const [expression, setExpression] = useState<string>('0');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const trimmed = initialAmount.trim();
    const numeric = Number(trimmed);
    if (trimmed && Number.isFinite(numeric) && numeric > 0) {
      setExpression(formatNumberForInput(numeric));
    } else {
      setExpression('0');
    }
    setErrorMsg(null);
  }, [isOpen, initialAmount]);

  const preview = useMemo(() => evaluateExpression(expression), [expression]);

  const hasOperatorInExpression = useMemo(() => {
    // Ignore leading unary minus when checking if there's a binary operation
    return /[+\-*/]/.test(expression.slice(1));
  }, [expression]);

  const appendDigit = (digit: string) => {
    setErrorMsg(null);
    setExpression((prev) => {
      // Find the current number segment after the last operator
      const lastOpIdx = Math.max(
        prev.lastIndexOf('+'),
        prev.lastIndexOf('-'),
        prev.lastIndexOf('*'),
        prev.lastIndexOf('/')
      );
      const currentSegment = prev.slice(lastOpIdx + 1);

      if (digit === '.') {
        if (currentSegment.includes('.')) return prev;
        if (currentSegment === '') return `${prev}0.`;
        return `${prev}.`;
      }

      if (currentSegment === '0') {
        if (digit === '0' || digit === '00') return prev;
        return `${prev.slice(0, lastOpIdx + 1)}${digit}`;
      }

      if (currentSegment === '' && digit === '00') {
        return `${prev}0`;
      }

      return `${prev}${digit}`;
    });
  };

  const appendOperator = (op: Operator) => {
    setErrorMsg(null);
    setExpression((prev) => {
      if (!prev || prev === '0') {
        return op === '-' ? '-' : `0${op}`;
      }
      if (prev === '-') return prev;
      const lastChar = prev[prev.length - 1];
      if (isOperator(lastChar)) {
        return `${prev.slice(0, -1)}${op}`;
      }
      if (lastChar === '.') {
        return `${prev}0${op}`;
      }
      return `${prev}${op}`;
    });
  };

  const handleBackspace = () => {
    setErrorMsg(null);
    setExpression((prev) => {
      if (prev.length <= 1) return '0';
      const next = prev.slice(0, -1);
      return next === '' ? '0' : next;
    });
  };

  const handleClear = () => {
    setErrorMsg(null);
    setExpression('0');
  };

  const handleEquals = () => {
    const result = evaluateExpression(expression);
    if (result.error !== null || result.value === null) {
      setErrorMsg(result.error || 'Invalid calculation');
      return;
    }
    setErrorMsg(null);
    setExpression(formatNumberForInput(result.value));
  };

  const handleApply = () => {
    const result = evaluateExpression(expression);
    if (result.error !== null || result.value === null) {
      setErrorMsg(result.error || 'Invalid calculation');
      return;
    }
    if (result.value < 0) {
      setErrorMsg('Amount cannot be negative');
      return;
    }
    onApply(formatNumberForInput(result.value));
    onClose();
  };

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        appendDigit(e.key);
        return;
      }
      if (e.key === '.') {
        e.preventDefault();
        appendDigit('.');
        return;
      }
      if (e.key === '+' || e.key === '-' || e.key === '*' || e.key === '/') {
        e.preventDefault();
        appendOperator(e.key);
        return;
      }
      if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
        return;
      }
      if (e.key === 'Enter' || e.key === '=') {
        e.preventDefault();
        if (e.key === 'Enter' && !hasOperatorInExpression) {
          handleApply();
        } else {
          handleEquals();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, expression, hasOperatorInExpression]);

  if (!isOpen || typeof document === 'undefined') return null;

  const displayTotal =
    preview.error !== null
      ? 'Error'
      : preview.value !== null
        ? `₹${preview.value.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
        : '₹0';

  return createPortal(
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-150"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Amount Calculator"
    >
      <div
        className="w-full sm:max-w-sm bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 overflow-hidden animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-black text-slate-900 tracking-tight">Amount Calculator</h3>
            <p className="text-[11px] font-medium text-slate-500">Calculate or adjust amount and apply</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white border border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-100 flex items-center justify-center transition cursor-pointer active:scale-95"
            aria-label="Close calculator"
          >
            <X size={17} />
          </button>
        </div>

        {/* Display */}
        <div className="px-5 py-4 bg-slate-900 text-white">
          <div className="text-right text-xs font-medium text-slate-400 min-h-[18px] break-all tabular-nums">
            {formatExpressionDisplay(expression)}
          </div>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-teal-400">
              {errorMsg ? 'Check Input' : 'Result'}
            </span>
            <div
              className={cn(
                'text-right text-3xl font-black tracking-tight tabular-nums truncate',
                errorMsg ? 'text-rose-400 text-xl' : 'text-white'
              )}
            >
              {errorMsg || displayTotal}
            </div>
          </div>
        </div>

        {/* Keypad */}
        <div className="p-4 bg-white space-y-2.5">
          <div className="grid grid-cols-4 gap-2.5">
            {/* Row 1 */}
            <button
              type="button"
              onClick={handleClear}
              className="h-12 rounded-2xl bg-rose-50 hover:bg-rose-100 text-rose-600 font-black text-sm transition active:scale-95 cursor-pointer"
            >
              AC
            </button>
            <button
              type="button"
              onClick={handleBackspace}
              className="h-12 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold flex items-center justify-center transition active:scale-95 cursor-pointer"
              aria-label="Backspace"
            >
              <Delete size={19} />
            </button>
            <button
              type="button"
              onClick={() => appendOperator('/')}
              className="h-12 rounded-2xl bg-blue-50 hover:bg-blue-100 text-blue-700 font-black text-lg transition active:scale-95 cursor-pointer"
              aria-label="Divide"
            >
              ÷
            </button>
            <button
              type="button"
              onClick={() => appendOperator('*')}
              className="h-12 rounded-2xl bg-blue-50 hover:bg-blue-100 text-blue-700 font-black text-lg transition active:scale-95 cursor-pointer"
              aria-label="Multiply"
            >
              ×
            </button>

            {/* Row 2 */}
            {(['7', '8', '9'] as const).map((digit) => (
              <button
                key={digit}
                type="button"
                onClick={() => appendDigit(digit)}
                className="h-12 rounded-2xl bg-slate-50 hover:bg-slate-100 border border-slate-200/80 text-slate-900 font-bold text-lg tabular-nums transition active:scale-95 cursor-pointer"
              >
                {digit}
              </button>
            ))}
            <button
              type="button"
              onClick={() => appendOperator('-')}
              className="h-12 rounded-2xl bg-blue-50 hover:bg-blue-100 text-blue-700 font-black text-xl transition active:scale-95 cursor-pointer"
              aria-label="Subtract"
            >
              −
            </button>

            {/* Row 3 */}
            {(['4', '5', '6'] as const).map((digit) => (
              <button
                key={digit}
                type="button"
                onClick={() => appendDigit(digit)}
                className="h-12 rounded-2xl bg-slate-50 hover:bg-slate-100 border border-slate-200/80 text-slate-900 font-bold text-lg tabular-nums transition active:scale-95 cursor-pointer"
              >
                {digit}
              </button>
            ))}
            <button
              type="button"
              onClick={() => appendOperator('+')}
              className="h-12 rounded-2xl bg-blue-50 hover:bg-blue-100 text-blue-700 font-black text-xl transition active:scale-95 cursor-pointer"
              aria-label="Add"
            >
              +
            </button>

            {/* Row 4 */}
            {(['1', '2', '3'] as const).map((digit) => (
              <button
                key={digit}
                type="button"
                onClick={() => appendDigit(digit)}
                className="h-12 rounded-2xl bg-slate-50 hover:bg-slate-100 border border-slate-200/80 text-slate-900 font-bold text-lg tabular-nums transition active:scale-95 cursor-pointer"
              >
                {digit}
              </button>
            ))}
            <button
              type="button"
              onClick={handleEquals}
              className="h-12 rounded-2xl bg-teal-600 hover:bg-teal-700 text-white font-black text-xl transition active:scale-95 cursor-pointer shadow-sm"
              aria-label="Equals"
            >
              =
            </button>

            {/* Row 5 */}
            <button
              type="button"
              onClick={() => appendDigit('00')}
              className="h-12 rounded-2xl bg-slate-50 hover:bg-slate-100 border border-slate-200/80 text-slate-900 font-bold text-base tabular-nums transition active:scale-95 cursor-pointer"
            >
              00
            </button>
            <button
              type="button"
              onClick={() => appendDigit('0')}
              className="h-12 rounded-2xl bg-slate-50 hover:bg-slate-100 border border-slate-200/80 text-slate-900 font-bold text-lg tabular-nums transition active:scale-95 cursor-pointer"
            >
              0
            </button>
            <button
              type="button"
              onClick={() => appendDigit('.')}
              className="h-12 rounded-2xl bg-slate-50 hover:bg-slate-100 border border-slate-200/80 text-slate-900 font-black text-xl transition active:scale-95 cursor-pointer"
            >
              .
            </button>
            <button
              type="button"
              onClick={handleApply}
              className="h-12 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white font-black text-xs uppercase tracking-wider flex items-center justify-center gap-1 transition active:scale-95 cursor-pointer shadow-sm"
              aria-label="Apply calculated amount"
            >
              <Check size={16} />
              <span>OK</span>
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default AmountCalculatorModal;
