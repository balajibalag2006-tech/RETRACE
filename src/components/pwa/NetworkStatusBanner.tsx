'use client';

import React, { useState, useEffect } from 'react';
import { WifiOff, RefreshCw } from 'lucide-react';
import { useNetworkStatus } from '@/lib/hooks/useNetworkStatus';

export function NetworkStatusBanner() {
  const [mounted, setMounted] = useState(false);
  const { isOnline, isReconnecting } = useNetworkStatus();

  useEffect(() => {
    setMounted(true);
  }, []);

  // Guarantee identical SSR and first client hydration markup
  if (!mounted) {
    return null;
  }

  if (isOnline && !isReconnecting) {
    return null;
  }

  if (isReconnecting) {
    return (
      <div className="flex items-center gap-2 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 text-xs font-mono animate-in fade-in duration-200">
        <RefreshCw size={12} className="animate-spin text-emerald-400" />
        <span className="hidden sm:inline">Network Resumed: Local Sync Active</span>
        <span className="sm:hidden">Online</span>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2 px-2.5 py-1 rounded-full bg-amber-500/10 border border-amber-500/25 text-amber-300 text-xs font-mono animate-in fade-in duration-200">
      <WifiOff size={12} className="text-amber-400" />
      <span className="hidden sm:inline">Offline Mode: Local Vault Active</span>
      <span className="sm:hidden">Offline</span>
    </div>
  );
}
