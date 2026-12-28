'use client';

import React, { useState } from 'react';
import {
  Search,
  Bell,
  Plus,
  ShieldAlert,
  ChevronDown,
  ShieldCheck,
  Menu,
  Download,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { CommandPalette } from '@/components/modals/CommandPalette';
import { AddTraceModal } from '@/components/modals/AddTraceModal';
import { NetworkStatusBanner } from '@/components/pwa/NetworkStatusBanner';
import { InstallPromptModal } from '@/components/pwa/InstallPromptModal';

interface AppHeaderProps {
  onToggleMobileNav?: () => void;
}

export function AppHeader({ onToggleMobileNav }: AppHeaderProps) {
  const [isCommandOpen, setIsCommandOpen] = useState(false);
  const [isAddTraceOpen, setIsAddTraceOpen] = useState(false);
  const [isInstallModalOpen, setIsInstallModalOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);

  // Keyboard shortcut listener for Cmd+K / Ctrl+K
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setIsCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <>
      <header className="h-14 border-b border-white/5 bg-[#090b10]/80 backdrop-blur-md px-4 sm:px-6 flex items-center justify-between sticky top-0 z-20">
        {/* Left: Mobile hamburger + Workspace indicator */}
        <div className="flex items-center gap-3">
          <button
            onClick={onToggleMobileNav}
            aria-label="Toggle navigation menu"
            className="md:hidden p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-white/5"
          >
            <Menu size={18} />
          </button>

          <div className="flex items-center gap-2 text-xs">
            <span className="w-2 h-2 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]" />
            <span className="font-medium text-zinc-200">Local Sandbox</span>
            <span className="text-zinc-600">/</span>
            <span className="font-mono text-zinc-400 text-[11px] hidden sm:inline">PROVENANCE_ROOT</span>
          </div>

          <NetworkStatusBanner />
        </div>

        {/* Center: Command search trigger */}
        <div className="flex-1 max-w-md mx-4 hidden sm:block">
          <button
            onClick={() => setIsCommandOpen(true)}
            className="w-full flex items-center justify-between px-3.5 py-1.5 rounded-lg bg-zinc-900/80 border border-white/5 hover:border-white/10 text-xs text-zinc-400 transition-all text-left group"
          >
            <div className="flex items-center gap-2">
              <Search size={14} className="text-zinc-500 group-hover:text-emerald-400 transition-colors" />
              <span>Search traces, evidence, or commands...</span>
            </div>
            <kbd className="px-1.5 py-0.5 text-[10px] font-mono text-zinc-500 bg-zinc-800 rounded border border-white/5">
              ⌘K
            </kbd>
          </button>
        </div>

        {/* Right: Actions, Notifications, Profile */}
        <div className="flex items-center gap-2 sm:gap-3">
          {/* Quick Add Trace button */}
          <Button
            variant="emerald"
            size="sm"
            onClick={() => setIsAddTraceOpen(true)}
            className="hidden sm:inline-flex"
          >
            <Plus size={14} />
            <span>Add Trace</span>
          </Button>

          {/* Search button on mobile */}
          <button
            onClick={() => setIsCommandOpen(true)}
            aria-label="Search"
            className="sm:hidden p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-white/5"
          >
            <Search size={16} />
          </button>

          {/* PWA Install Button */}
          <button
            onClick={() => setIsInstallModalOpen(true)}
            aria-label="Install RETRACE PWA App"
            title="Install RETRACE PWA App"
            className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-white/5 transition-colors flex items-center gap-1.5 text-xs"
          >
            <Download size={15} />
            <span className="hidden lg:inline text-[11px] font-mono">Install App</span>
          </button>

          {/* Notifications Dropdown */}
          <div className="relative">
            <button
              onClick={() => setIsNotificationsOpen((prev) => !prev)}
              aria-label="Notifications"
              className="relative p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-white/5 transition-colors"
            >
              <Bell size={16} />
              <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_#10b981]" />
            </button>

            {isNotificationsOpen && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setIsNotificationsOpen(false)}
                />
                <div className="absolute right-0 mt-2 w-80 rounded-xl bg-[#0f121a] border border-white/10 shadow-2xl p-4 z-50 animate-in fade-in zoom-in-95">
                  <div className="flex items-center justify-between pb-3 border-b border-white/5 mb-3">
                    <span className="text-xs font-semibold text-white">System Notifications</span>
                    <span className="text-[10px] font-mono text-zinc-500">1 Unread</span>
                  </div>

                  <div className="space-y-2.5">
                    <div className="p-2.5 rounded-lg bg-emerald-500/5 border border-emerald-500/10 flex items-start gap-2.5">
                      <ShieldCheck size={14} className="text-emerald-400 mt-0.5 shrink-0" />
                      <div>
                        <div className="text-xs font-medium text-zinc-200">
                          Sandbox Initialized
                        </div>
                        <p className="text-[11px] text-zinc-400 mt-0.5">
                          Strict local permission mode active. Zero external telemetry.
                        </p>
                        <span className="text-[10px] font-mono text-zinc-500 mt-1 block">
                          Just now
                        </span>
                      </div>
                    </div>

                    <div className="p-2.5 rounded-lg bg-zinc-900/50 border border-white/5 flex items-start gap-2.5">
                      <ShieldAlert size={14} className="text-amber-400 mt-0.5 shrink-0" />
                      <div>
                        <div className="text-xs font-medium text-zinc-200">
                          External Sources Unconnected
                        </div>
                        <p className="text-[11px] text-zinc-400 mt-0.5">
                          Connect Wikipedia, GitHub, or Browser Extension when ready.
                        </p>
                        <span className="text-[10px] font-mono text-zinc-500 mt-1 block">
                          System Policy
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 mt-3 border-t border-white/5 text-center">
                    <span className="text-[10px] font-mono text-zinc-500">
                      Audit Log Protected
                    </span>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* User / Workspace Profile Menu */}
          <div className="relative">
            <button
              onClick={() => setIsUserMenuOpen((prev) => !prev)}
              className="flex items-center gap-2 p-1.5 rounded-lg hover:bg-white/5 text-zinc-300 transition-colors"
            >
              <div className="w-7 h-7 rounded-full bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 text-xs font-mono font-medium">
                RT
              </div>
              <ChevronDown size={14} className="text-zinc-500 hidden sm:inline" />
            </button>

            {isUserMenuOpen && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setIsUserMenuOpen(false)}
                />
                <div className="absolute right-0 mt-2 w-56 rounded-xl bg-[#0f121a] border border-white/10 shadow-2xl p-2 z-50 animate-in fade-in zoom-in-95 text-xs">
                  <div className="px-3 py-2 border-b border-white/5 mb-1">
                    <div className="font-semibold text-white">Investigator</div>
                    <div className="font-mono text-[10px] text-zinc-500 truncate">
                      session://local-investigator
                    </div>
                  </div>
                  <div className="px-3 py-1.5 text-zinc-400 flex items-center justify-between">
                    <span>Permission Model</span>
                    <span className="font-mono text-[10px] text-emerald-400">Strict</span>
                  </div>
                  <div className="px-3 py-1.5 text-zinc-400 flex items-center justify-between">
                    <span>Cryptographic Key</span>
                    <span className="font-mono text-[10px] text-zinc-400">ED25519</span>
                  </div>
                  <div className="border-t border-white/5 mt-1 pt-1">
                    <button
                      onClick={() => {
                        setIsUserMenuOpen(false);
                        setIsAddTraceOpen(true);
                      }}
                      className="w-full text-left px-3 py-1.5 rounded-lg hover:bg-white/5 text-zinc-300 hover:text-white"
                    >
                      New Investigation...
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Global Modals */}
      <CommandPalette
        isOpen={isCommandOpen}
        onClose={() => setIsCommandOpen(false)}
        onOpenAddTrace={() => setIsAddTraceOpen(true)}
      />

      <AddTraceModal
        isOpen={isAddTraceOpen}
        onClose={() => setIsAddTraceOpen(false)}
      />

      <InstallPromptModal
        isOpen={isInstallModalOpen}
        onClose={() => setIsInstallModalOpen(false)}
      />
    </>
  );
}
