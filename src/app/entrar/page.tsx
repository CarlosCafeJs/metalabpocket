import type { Metadata } from 'next';
import EntryLayout from '@/components/EntryLayout';
import { StudentEntry } from '@/components/StudentEntry';

export const metadata: Metadata = { title: 'Entrar — CaféFlow Lab' };

export default function LoginPage() {
  return (
    <EntryLayout>
      <StudentEntry key="login" initialMode="login" />
    </EntryLayout>
  );
}
