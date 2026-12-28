import React from 'react';
import type { Metadata } from 'next';
import { AppLayoutShell } from '@/components/layout/AppLayoutShell';

export const metadata: Metadata = {
  title: 'Workspace — RETRACE Intelligence Platform',
  description: 'Digital forensics workspace, timeline reconstruction, relationship graphs, and evidence vaults.',
};

export default function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <AppLayoutShell>{children}</AppLayoutShell>;
}
