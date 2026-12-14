import React from 'react';
import { cn } from '@/lib/utils';

interface ToggleSwitchProps {
  checked: boolean;
  onChange: () => void;
  disabled?: boolean;
  size?: 'md' | 'sm';
  id?: string;
  title?: string;
  ariaLabel?: string;
  className?: string;
}

const ToggleSwitch: React.FC<ToggleSwitchProps> = ({
  checked,
  onChange,
  disabled = false,
  size = 'md',
  id,
  title,
  ariaLabel,
  className,
}) => {
  const isSmall = size === 'sm';

  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel || title || (checked ? 'On' : 'Off')}
      title={title}
      disabled={disabled}
      onClick={(e) => {
        if (disabled) return;
        e.stopPropagation();
        onChange();
      }}
      className={cn(
        'relative inline-flex items-center rounded-full shrink-0 select-none transition-colors duration-300 ease-[cubic-bezier(0.34,1.3,0.64,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-2',
        isSmall ? 'w-[52px] h-[26px] p-[3px]' : 'w-[62px] h-[30px] p-[3px]',
        checked
          ? 'bg-[#7c3aed] shadow-[inset_0_2px_6px_rgba(38,14,82,0.28)]'
          : 'bg-[#dbdde3] shadow-[inset_0_2px_5px_rgba(15,23,42,0.14)]',
        disabled ? 'opacity-55 cursor-not-allowed' : 'cursor-pointer',
        className
      )}
    >
      {/* 3D Pearl White Knob with inner sliding ON / OFF text */}
      <span
        className={cn(
          'relative flex items-center overflow-hidden rounded-full bg-gradient-to-b from-white via-[#fbfcfd] to-[#eceff4] transition-transform duration-300 ease-[cubic-bezier(0.34,1.3,0.64,1)]',
          'shadow-[0_3px_7px_rgba(15,23,42,0.22),0_1px_2px_rgba(15,23,42,0.14),inset_0_1px_1px_rgba(255,255,255,0.95)]',
          isSmall ? 'w-5 h-5' : 'w-6 h-6',
          checked
            ? 'translate-x-0'
            : isSmall
              ? 'translate-x-[26px]'
              : 'translate-x-[32px]'
        )}
      >
        <span
          className={cn(
            'flex w-[200%] h-full shrink-0 items-center transition-transform duration-300 ease-[cubic-bezier(0.34,1.3,0.64,1)]',
            checked ? 'translate-x-0' : '-translate-x-1/2'
          )}
        >
          <span
            className={cn(
              'w-1/2 shrink-0 text-center font-extrabold leading-none tracking-tight text-slate-900',
              isSmall ? 'text-[7.5px]' : 'text-[9px]'
            )}
          >
            ON
          </span>
          <span
            className={cn(
              'w-1/2 shrink-0 text-center font-bold leading-none tracking-tight text-slate-400',
              isSmall ? 'text-[7px]' : 'text-[8.5px]'
            )}
          >
            OFF
          </span>
        </span>
      </span>
    </button>
  );
};

export default ToggleSwitch;
