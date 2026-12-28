'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Compass,
  Radar,
  Layers,
  Share2,
  Shield,
  Radio,
  Settings,
  X,
  Lock,
  Briefcase,
  Brain,
} from 'lucide-react';
import { cn } from '@/lib/utils';

interface MobileNavProps {
  isOpen: boolean;
  onClose: () => void;
}

export function MobileNav({ isOpen, onClose }: MobileNavProps) {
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
    { label: 'Settings', href: '/app/settings', icon: Settings },
  ];

  const isActive = (href: string, exact = false) => {
    if (exact) return pathname === href;
    return pathname.startsWith(href);
  };

  return (
    <>
      {/* Mobile Bottom Bar */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#090b10]/95 backdrop-blur-lg border-t border-white/10 px-2 py-1.5 flex items-center justify-around">
        {navItems.slice(0, 5).map((item) => {
          const active = isActive(item.href, item.exact);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                'flex flex-col items-center gap-1 p-2 rounded-lg text-[10px] font-medium transition-colors',
                active ? 'text-emerald-400' : 'text-zinc-400 hover:text-zinc-200'
              )}
            >
              <Icon size={18} />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </div>

      {/* Slide-over Drawer for full navigation */}
      {isOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-black/80 backdrop-blur-sm"
            onClick={onClose}
          />

          {/* Drawer content */}
          <div className="relative w-72 max-w-[85vw] h-full bg-[#090b10] border-r border-white/10 flex flex-col z-10 animate-in slide-in-from-left duration-200">
            <div className="p-4 border-b border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                  <Radar size={16} />
                </div>
                <span className="font-bold tracking-wider text-sm text-white">RETRACE</span>
              </div>
              <button
                onClick={onClose}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/5"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-1">
              {navItems.map((item) => {
                const active = isActive(item.href, item.exact);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={onClose}
                    className={cn(
                      'flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium transition-colors',
                      active
                        ? 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/20'
                        : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/5'
                    )}
                  >
                    <Icon size={16} className={active ? 'text-emerald-400' : 'text-zinc-500'} />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </div>

            <div className="p-4 border-t border-white/10 bg-[#07090c] text-[11px] text-zinc-500 flex items-center gap-2">
              <Lock size={12} className="text-emerald-400" />
              <span>Permission-first mode active</span>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
