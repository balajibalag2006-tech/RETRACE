'use client';

import React, { useState, useEffect } from 'react';
import {
  Download,
  CheckCircle2,
  Monitor,
  Smartphone,
  Info,
  X,
  Compass,
} from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface InstallPromptModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function InstallPromptModal({ isOpen, onClose }: InstallPromptModalProps) {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [activeTab, setActiveTab] = useState<'chrome' | 'edge' | 'safari' | 'firefox'>('chrome');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const isStandalone =
        window.matchMedia('(display-mode: standalone)').matches ||
        (window.navigator as unknown as { standalone?: boolean }).standalone === true;
      if (isStandalone) {
        setIsInstalled(true);
      }

      const handleBeforeInstallPrompt = (e: Event) => {
        e.preventDefault();
        setDeferredPrompt(e as BeforeInstallPromptEvent);
      };

      window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);

      return () => {
        window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      };
    }
  }, []);

  const handleInstallClick = async () => {
    if (!deferredPrompt) return;

    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
    }
    onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Install RETRACE Progressive Web App" maxWidth="lg">
      <div className="space-y-6">
        {/* Header Hero */}
        <div className="flex items-start gap-3.5 p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/25">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
            <Download size={20} />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">Standalone Desktop & Mobile Experience</h3>
            <p className="text-xs text-zinc-300 mt-0.5">
              Install RETRACE for dedicated offline windowing, zero address-bar clutter, and direct launch from your OS dock or taskbar.
            </p>
          </div>
        </div>

        {/* Status: Already Installed vs Install Action */}
        {isInstalled ? (
          <div className="p-4 rounded-xl bg-zinc-900/80 border border-white/5 flex items-center gap-3">
            <CheckCircle2 size={18} className="text-emerald-400 shrink-0" />
            <div className="text-xs">
              <span className="font-semibold text-white">RETRACE is installed in standalone mode.</span>
              <p className="text-zinc-400 mt-0.5">You are already running the PWA shell.</p>
            </div>
          </div>
        ) : deferredPrompt ? (
          <div className="p-4 rounded-xl bg-zinc-900 border border-white/10 flex items-center justify-between">
            <div className="text-xs">
              <span className="font-semibold text-white">Browser prompt ready</span>
              <p className="text-zinc-400 mt-0.5">Click below to install directly onto this machine.</p>
            </div>
            <Button variant="emerald" size="sm" onClick={handleInstallClick}>
              <Download size={14} />
              <span>Install Now</span>
            </Button>
          </div>
        ) : null}

        {/* Browser Guidance Tabs */}
        <div className="space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-white/5">
            <span className="text-xs font-mono font-bold uppercase text-zinc-400">
              Browser-Specific Instructions
            </span>
          </div>

          <div className="flex gap-1.5 p-1 rounded-xl bg-zinc-950 border border-white/5">
            {(
              [
                { id: 'chrome', label: 'Chrome' },
                { id: 'edge', label: 'Edge' },
                { id: 'safari', label: 'Safari' },
                { id: 'firefox', label: 'Firefox' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex-1 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  activeTab === tab.id
                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                    : 'text-zinc-400 hover:text-white hover:bg-white/5'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="p-4 rounded-xl bg-[#090b10] border border-white/5 text-xs text-zinc-300 space-y-2">
            {activeTab === 'chrome' && (
              <>
                <p className="font-semibold text-white">Google Chrome (Desktop / Android):</p>
                <ol className="list-decimal list-inside space-y-1 text-zinc-400">
                  <li>Look for the <strong>Install icon</strong> in the right side of the address bar.</li>
                  <li>Or click the <strong>three dots menu (⋮)</strong> → <em>Cast, Save and Share</em> → <em>Install RETRACE</em>.</li>
                  <li>Click <strong>Install</strong> on the confirmation modal.</li>
                </ol>
              </>
            )}

            {activeTab === 'edge' && (
              <>
                <p className="font-semibold text-white">Microsoft Edge (Windows / Mac):</p>
                <ol className="list-decimal list-inside space-y-1 text-zinc-400">
                  <li>Click the <strong>App available icon</strong> in the right side of the address bar.</li>
                  <li>Or click <strong>Settings and more (...)</strong> → <em>Apps</em> → <em>Install this site as an app</em>.</li>
                  <li>Click <strong>Install</strong> to pin to taskbar or Start menu.</li>
                </ol>
              </>
            )}

            {activeTab === 'safari' && (
              <>
                <p className="font-semibold text-white">Apple Safari (iOS / iPadOS / macOS):</p>
                <ol className="list-decimal list-inside space-y-1 text-zinc-400">
                  <li>On iPhone/iPad: Tap the <strong>Share</strong> button (box with upward arrow).</li>
                  <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
                  <li>On macOS Sonoma+: File menu → <em>Add to Dock...</em>.</li>
                </ol>
              </>
            )}

            {activeTab === 'firefox' && (
              <>
                <p className="font-semibold text-white">Mozilla Firefox:</p>
                <p className="text-zinc-400">
                  Desktop Firefox does not support native PWA installation. You can bookmark the URL <code className="font-mono text-zinc-300">/app</code> or launch RETRACE in Chrome or Edge for standalone desktop app windowing.
                </p>
              </>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex justify-end pt-2 border-t border-white/5">
          <Button variant="secondary" size="sm" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </Modal>
  );
}
