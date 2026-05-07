import { ButtonHTMLAttributes, ReactNode } from 'react';

type Variant = 'primary' | 'ghost' | 'danger' | 'match' | 'drone';
type Size = 'sm' | 'md' | 'lg';

const variants: Record<Variant, string> = {
  primary: 'bg-ink-high text-bg-base hover:bg-white border-ink-high',
  ghost:   'bg-bg-elev text-ink-high hover:bg-bg-hover border-line hover:border-line-strong',
  danger:  'bg-danger/10 text-danger hover:bg-danger/20 border-danger/40 hover:shadow-glow-danger',
  match:   'bg-match/10 text-match hover:bg-match/20 border-match/40 hover:shadow-glow-match',
  drone:   'bg-drone/10 text-drone hover:bg-drone/20 border-drone/40 hover:shadow-glow-drone',
};

const sizes: Record<Size, string> = {
  sm: 'h-7 px-3 text-xs',
  md: 'h-9 px-4 text-sm',
  lg: 'h-11 px-6 text-base',
};

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  children: ReactNode;
}

export function Button({
  variant = 'ghost',
  size = 'md',
  className = '',
  children,
  ...props
}: Props) {
  return (
    <button
      {...props}
      className={[
        'inline-flex items-center justify-center gap-2',
        'font-mono uppercase tracking-cockpit',
        'border rounded-sm transition-all',
        'disabled:opacity-40 disabled:cursor-not-allowed disabled:shadow-none',
        variants[variant],
        sizes[size],
        className,
      ].join(' ')}
    >
      {children}
    </button>
  );
}
