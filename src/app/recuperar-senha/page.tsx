import type { Metadata } from 'next';
import EntryLayout from '@/components/EntryLayout';
import { StudentPasswordResetPage } from '@/components/StudentPasswordPages';

export const metadata: Metadata = {
  title: 'Recuperar senha — CaféFlow Lab',
  robots: { index: false, follow: false, noarchive: true }
};

export default function RecoverPasswordPage() {
  return <EntryLayout><StudentPasswordResetPage /></EntryLayout>;
}
