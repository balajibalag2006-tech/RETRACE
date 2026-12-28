'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Search, Compass, GitBranch, Layers, Shield, Radio, Settings, Plus, CornerDownLeft } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenAddTrace?: () => void;
}

interface CommandItem {
  id: string;
  category: 'Navigation' | 'Actions' | 'Forensics';
  title: string;
  subtitle?: string;
  icon: React.ElementType;
  action: () => void;
  shortcut?: string;
}

export function CommandPalette({ isOpen, onClose, onOpenAddTrace }: CommandPaletteProps) {
  const [search, setSearch] = useState('');
  const router = useRouter();

  const commands: CommandItem[] = [
    {
      id: 'cmd-add-trace',
      category: 'Actions',
      title: 'Add Digital Trace',
      subtitle: 'Upload file, paste URL, or connect source',
      icon: Plus,
      shortcut: 'A',
      action: () => {
        onClose();
        if (onOpenAddTrace) onOpenAddTrace();
      },
    },
    {
      id: 'cmd-nav-overview',
      category: 'Navigation',
      title: 'Workspace Overview',
      subtitle: 'Main intelligence dashboard & empty state',
      icon: Compass,
      shortcut: '1',
      action: () => {
        router.push('/app');
        onClose();
      },
    },
    {
      id: 'cmd-nav-trace',
      category: 'Navigation',
      title: 'Trace Investigation Panel',
      subtitle: 'Inspect object, trace states, and linked evidence',
      icon: GitBranch,
      shortcut: '2',
      action: () => {
        router.push('/app/trace');
        onClose();
      },
    },
    {
      id: 'cmd-nav-timeline',
      category: 'Navigation',
      title: 'Timeline Reconstruction',
      subtitle: 'Horizontal & vertical chronological event chain',
      icon: Layers,
      shortcut: '3',
      action: () => {
        router.push('/app/timeline');
        onClose();
      },
    },
    {
      id: 'cmd-nav-graph',
      category: 'Navigation',
      title: 'Relationship Graph',
      subtitle: 'Topological node-edge intelligence graph',
      icon: GitBranch,
      shortcut: '4',
      action: () => {
        router.push('/app/graph');
        onClose();
      },
    },
    {
      id: 'cmd-nav-evidence',
      category: 'Navigation',
      title: 'Evidence Vault',
      subtitle: 'Cryptographic hashes, raw payloads, and signatures',
      icon: Shield,
      shortcut: '5',
      action: () => {
        router.push('/app/evidence');
        onClose();
      },
    },
    {
      id: 'cmd-nav-sources',
      category: 'Navigation',
      title: 'Connected Sources',
      subtitle: 'Permission-first authorized source controls',
      icon: Radio,
      shortcut: '6',
      action: () => {
        router.push('/app/sources');
        onClose();
      },
    },
    {
      id: 'cmd-nav-settings',
      category: 'Navigation',
      title: 'Settings & Privacy',
      subtitle: 'Retention policies, keys, and zero-telemetry rules',
      icon: Settings,
      shortcut: 'S',
      action: () => {
        router.push('/app/settings');
        onClose();
      },
    },
  ];

  const filtered = commands.filter((c) =>
    `${c.title} ${c.subtitle || ''} ${c.category}`.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <Modal isOpen={isOpen} onClose={onClose} maxWidth="xl" className="p-0 overflow-hidden">
      <div className="flex items-center px-4 py-3.5 border-b border-white/10 bg-zinc-950">
        <Search size={18} className="text-zinc-400 mr-3 shrink-0" />
        <input
          type="text"
          autoFocus
          placeholder="Type a command or jump to workspace..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full bg-transparent text-sm text-white placeholder-zinc-500 focus:outline-none font-mono"
        />
        <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] font-mono text-zinc-400 bg-zinc-800/80 rounded border border-white/10">
          ESC
        </kbd>
      </div>

      <div className="max-h-[380px] overflow-y-auto p-2 space-y-1">
        {filtered.length === 0 ? (
          <div className="p-6 text-center text-xs text-zinc-500 font-mono">
            No matching intelligence commands found.
          </div>
        ) : (
          filtered.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                onClick={item.action}
                className="w-full flex items-center justify-between p-2.5 rounded-xl hover:bg-white/5 transition-colors text-left group"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-zinc-900 border border-white/5 flex items-center justify-center text-zinc-400 group-hover:text-emerald-400 group-hover:border-emerald-500/30 transition-colors shrink-0">
                    <Icon size={16} />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-zinc-200 group-hover:text-white transition-colors truncate">
                      {item.title}
                    </div>
                    {item.subtitle && (
                      <div className="text-[11px] text-zinc-500 truncate">{item.subtitle}</div>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {item.shortcut && (
                    <kbd className="px-1.5 py-0.5 text-[10px] font-mono text-zinc-500 bg-zinc-900 rounded border border-white/5">
                      {item.shortcut}
                    </kbd>
                  )}
                  <CornerDownLeft size={13} className="text-zinc-600 group-hover:text-emerald-400 transition-colors" />
                </div>
              </button>
            );
          })
        )}
      </div>

      <div className="p-3 bg-zinc-950/80 border-t border-white/5 text-[11px] font-mono text-zinc-500 flex items-center justify-between px-4">
        <span>RETRACE Command Engine</span>
        <span>Strict Provenance Standard</span>
      </div>
    </Modal>
  );
}
