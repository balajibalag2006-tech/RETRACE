'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Compass,
  Layers,
  Share2,
  Shield,
  Radio,
  Settings,
  Lock,
  Radar,
  ExternalLink,
  Briefcase,
  Brain,
} from 'lucide-react';
import { cn } from '@/lib/utils';

export function AppSidebar() {
  const pathname = usePathname();

  const navItems = [
    { label: 'Overview', href: '/app', icon: Compass, exact: true },
    { label: 'Investigator', href: '/app/investigator', icon: Brain },
    { label: 'Investigations', href: '/app/investigations', icon: Briefcase },
    { label: 'Trace', href: '/app/trace', icon: Radar },
    { label: 'Timeline', href: '/app/timeline', icon: Layers },
    { label: 'Graph', href: '/app/graph', icon: Share2 },
    { label: 'Evidence', href: '/app/evidence', icon: Shield },
    { label: 'Sources', href: '/app/sources', icon: Radio },
  ];

  const systemItems = [
    { label: 'Settings', href: '/app/settings', icon: Settings },
  ];

  const isActive = (href: string, exact = false) => {
    if (exact) return pathname === href;
    return pathname.startsWith(href);
  };

  return (
    <aside className="w-64 h-screen sticky top-0 hidden md:flex flex-col bg-[#090b10] border-r border-white/5 select-none shrink-0 z-30">
      {/* Brand Header */}
      <div className="p-5 border-b border-white/5">
        <Link href="/app" className="flex items-center gap-3 group">
          <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 group-hover:bg-emerald-500/20 group-hover:border-emerald-500/50 transition-all shadow-[0_0_12px_rgba(16,185,129,0.15)]">
            <Radar size={18} className="animate-spin-slow group-hover:rotate-45 transition-transform" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="font-bold tracking-wider text-base text-white">RETRACE</span>
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/5 text-zinc-400 border border-white/5">
                v0.1
              </span>
            </div>
            <p className="text-[10px] text-zinc-500 tracking-wide font-medium">Reconstruct what happened.</p>
          </div>
        </Link>
      </div>

      {/* Navigation Sections */}
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        <div>
          <div className="px-3 pb-2 text-[10px] font-mono font-semibold tracking-wider text-zinc-500 uppercase">
            Navigation
          </div>
          <nav className="space-y-1">
            {navItems.map((item) => {
              const active = isActive(item.href, item.exact);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    'flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-all group',
                    active
                      ? 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/25 shadow-[0_0_15px_rgba(16,185,129,0.06)]'
                      : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/5 border border-transparent'
                  )}
                >
                  <div className="flex items-center gap-2.5">
                    <Icon
                      size={16}
                      className={cn(
                        'transition-colors',
                        active ? 'text-emerald-400' : 'text-zinc-500 group-hover:text-zinc-300'
                      )}
                    />
                    <span>{item.label}</span>
                  </div>
                  {active && (
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_#10b981]" />
                  )}
                </Link>
              );
            })}
          </nav>
        </div>

        <div>
          <div className="px-3 pb-2 text-[10px] font-mono font-semibold tracking-wider text-zinc-500 uppercase">
            System
          </div>
          <nav className="space-y-1">
            {systemItems.map((item) => {
              const active = isActive(item.href);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    'flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-all group',
                    active
                      ? 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/25'
                      : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/5 border border-transparent'
                  )}
                >
                  <div className="flex items-center gap-2.5">
                    <Icon
                      size={16}
                      className={cn(
                        'transition-colors',
                        active ? 'text-emerald-400' : 'text-zinc-500 group-hover:text-zinc-300'
                      )}
                    />
                    <span>{item.label}</span>
                  </div>
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Public landing link */}
        <div className="pt-2 px-3">
          <Link
            href="/"
            className="flex items-center justify-between text-[11px] text-zinc-500 hover:text-zinc-300 transition-colors py-1 group"
          >
            <span>Landing Page</span>
            <ExternalLink size={12} className="opacity-60 group-hover:opacity-100 transition-opacity" />
          </Link>
        </div>
      </div>

      {/* Bottom Privacy Status */}
      <div className="p-3.5 border-t border-white/5 bg-[#07090c]">
        <div className="p-3 rounded-xl bg-zinc-900/60 border border-white/5 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-400">
              Privacy Status
            </span>
            <span className="flex items-center gap-1 text-[10px] font-mono text-emerald-400">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              Active
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-xs font-medium text-zinc-200">
            <Lock size={12} className="text-emerald-400 shrink-0" />
            <span>Permission-first</span>
          </div>
          <p className="text-[10px] text-zinc-500 leading-tight">
            Strict local sandbox. No data leaves without authorization.
          </p>
        </div>
      </div>
    </aside>
  );
}
