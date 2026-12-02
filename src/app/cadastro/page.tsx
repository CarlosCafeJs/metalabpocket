import type { Metadata } from 'next';
import EntryLayout from '@/components/EntryLayout';
import { StudentEntry } from '@/components/StudentEntry';

export const metadata: Metadata = { title: 'Cadastro — CaféFlow Lab' };

export default function RegistrationPage() {
  return (
    <EntryLayout>
      <StudentEntry key="register" initialMode="register" />
    </EntryLayout>
  );
}
