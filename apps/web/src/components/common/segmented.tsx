import type { ComponentType } from 'react';
import { cn } from '@/lib/utils';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  icon?: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
}

/** A row of toggle buttons (one selected), e.g. "Hamısı / Xərclər / Gəlirlər". */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  size = 'default',
  className,
}: {
  /** Accessible name of the group. */
  label: string;
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  size?: 'default' | 'sm';
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn('grid gap-1 rounded-xl bg-muted p-1', className)}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {options.map(({ value: v, label: text, icon: Icon }) => (
        <button
          key={v}
          type="button"
          aria-pressed={value === v}
          onClick={() => onChange(v)}
          className={cn(
            'flex min-h-11 items-center justify-center gap-2 rounded-lg px-2 font-medium transition-colors',
            size === 'sm' ? 'text-xs sm:text-sm' : 'text-sm',
            value === v
              ? 'bg-background text-foreground shadow-sm'
              : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {Icon && <Icon className="size-4" aria-hidden />}
          <span className="truncate">{text}</span>
        </button>
      ))}
    </div>
  );
}
