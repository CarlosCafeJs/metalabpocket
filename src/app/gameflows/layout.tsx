import type { ReactNode } from 'react';
import { AppShell } from '@/components/AppShell';

export default function GameFlowsLayout({ children }: { children: ReactNode }) {
  return <AppShell gameFlowsMode>{children}</AppShell>;
}
