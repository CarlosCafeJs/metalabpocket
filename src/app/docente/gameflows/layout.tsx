import type { ReactNode } from 'react';
import GameFlowsRetroFrame from '@/components/GameFlowsRetroFrame';

export default function TeacherGameFlowsLayout({ children }: { children: ReactNode }) {
  return <GameFlowsRetroFrame>{children}</GameFlowsRetroFrame>;
}
