import React from 'react';
import { AlertCircle } from 'lucide-react';
import { cn } from '@/lib/utils';

interface DemoBadgeProps {
  label?: string;
  size?: 'sm' | 'md';
  className?: string;
}

export function DemoBadge({
  label = 'Example / Demo Data',
  size = 'md',
  className,
}: DemoBadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 font-mono font-medium rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/30 tracking-wider uppercase',
        size === 'sm' ? 'text-[10px] px-2 py-0.5' : 'text-xs px-2.5 py-1',
        className
      )}
      title="This dataset is synthetic reference data for demonstration purposes."
    >
      <AlertCircle size={size === 'sm' ? 10 : 12} className="shrink-0" />
      <span>{label}</span>
    </span>
  );
}
