import React from 'react';
import { cn } from '@/lib/utils';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'destructive' | 'emerald';
  size?: 'sm' | 'md' | 'lg' | 'icon';
  isLoading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant = 'secondary',
      size = 'md',
      isLoading = false,
      disabled,
      children,
      ...props
    },
    ref
  ) => {
    const variantClasses = {
      primary:
        'bg-white text-zinc-950 hover:bg-zinc-200 active:bg-zinc-300 font-medium shadow-sm border border-transparent',
      secondary:
        'bg-zinc-800/80 text-zinc-100 hover:bg-zinc-700/90 active:bg-zinc-700 border border-zinc-700/60 font-medium',
      emerald:
        'bg-emerald-600 hover:bg-emerald-500 text-white active:bg-emerald-700 font-medium shadow-[0_0_15px_rgba(16,185,129,0.25)] border border-emerald-500/50',
      outline:
        'bg-transparent hover:bg-white/5 active:bg-white/10 text-zinc-200 border border-zinc-700/80 hover:border-zinc-500',
      ghost:
        'bg-transparent hover:bg-white/5 active:bg-white/10 text-zinc-300 hover:text-white border border-transparent',
      destructive:
        'bg-rose-500/10 text-rose-400 hover:bg-rose-500/20 active:bg-rose-500/30 border border-rose-500/30',
    }[variant];

    const sizeClasses = {
      sm: 'text-xs px-2.5 py-1.5 rounded-md gap-1.5',
      md: 'text-sm px-3.5 py-2 rounded-lg gap-2',
      lg: 'text-base px-5 py-2.5 rounded-lg gap-2.5',
      icon: 'p-2 rounded-lg',
    }[size];

    return (
      <button
        ref={ref}
        disabled={disabled || isLoading}
        className={cn(
          'inline-flex items-center justify-center select-none transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer',
          variantClasses,
          sizeClasses,
          className
        )}
        {...props}
      >
        {isLoading ? (
          <span className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin shrink-0" />
        ) : null}
        {children}
      </button>
    );
  }
);

Button.displayName = 'Button';
