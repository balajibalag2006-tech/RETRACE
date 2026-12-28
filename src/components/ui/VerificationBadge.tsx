import React from 'react';
import { ShieldCheck, Eye, GitMerge, HelpCircle } from 'lucide-react';
import { VerificationStatus } from '@/types';
import { cn } from '@/lib/utils';

interface VerificationBadgeProps {
  status: VerificationStatus;
  size?: 'sm' | 'md' | 'lg';
  showIcon?: boolean;
  className?: string;
}

export function VerificationBadge({
  status,
  size = 'md',
  showIcon = true,
  className,
}: VerificationBadgeProps) {
  const configs = {
    verified: {
      label: 'Verified',
      icon: ShieldCheck,
      classes: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/15',
      glow: 'shadow-[0_0_10px_rgba(16,185,129,0.15)]',
    },
    observed: {
      label: 'Observed',
      icon: Eye,
      classes: 'bg-sky-500/10 text-sky-400 border-sky-500/30 hover:bg-sky-500/15',
      glow: 'shadow-[0_0_10px_rgba(56,189,248,0.12)]',
    },
    inferred: {
      label: 'Inferred',
      icon: GitMerge,
      classes: 'bg-purple-500/10 text-purple-400 border-purple-500/30 hover:bg-purple-500/15',
      glow: 'shadow-[0_0_10px_rgba(168,85,247,0.12)]',
    },
    unknown: {
      label: 'Unknown',
      icon: HelpCircle,
      classes: 'bg-zinc-800/80 text-zinc-400 border-zinc-700/60 hover:bg-zinc-800',
      glow: '',
    },
  };

  const config = configs[status] || configs.unknown;
  const Icon = config.icon;

  const sizeClasses = {
    sm: 'text-[10px] px-1.5 py-0.5 gap-1',
    md: 'text-xs px-2.5 py-1 gap-1.5',
    lg: 'text-sm px-3 py-1.5 gap-2',
  }[size];

  const iconSizes = {
    sm: 11,
    md: 13,
    lg: 15,
  }[size];

  return (
    <span
      className={cn(
        'inline-flex items-center font-mono font-medium rounded-md border tracking-wider uppercase transition-colors',
        config.classes,
        config.glow,
        sizeClasses,
        className
      )}
      title={`Provenance State: ${config.label}`}
    >
      {showIcon && <Icon size={iconSizes} className="shrink-0" />}
      <span>{config.label}</span>
    </span>
  );
}
