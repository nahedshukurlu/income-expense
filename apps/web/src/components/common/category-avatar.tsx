import { cn } from '@/lib/utils';

const SIZES = {
  sm: 'size-9 text-lg',
  md: 'size-11 text-xl',
  lg: 'size-14 text-3xl',
} as const;

/** The category's emoji in a circle tinted with the category's own color. */
export function CategoryAvatar({
  avatar,
  color,
  size = 'md',
  className,
}: {
  avatar: string;
  color: string;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full leading-none',
        SIZES[size],
        className,
      )}
      style={{ backgroundColor: `${color}2E`, boxShadow: `inset 0 0 0 1.5px ${color}66` }}
    >
      {avatar}
    </span>
  );
}
