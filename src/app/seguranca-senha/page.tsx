import type { Metadata } from 'next';
import EntryLayout from '@/components/EntryLayout';
import { StudentPasswordSecurityPage } from '@/components/StudentPasswordPages';

export const metadata: Metadata = {
  title: 'Segurança e senha — CaféFlow Lab',
  robots: { index: false, follow: false, noarchive: true }
};

export default function StudentSecurityPage() {
  return <EntryLayout><StudentPasswordSecurityPage /></EntryLayout>;
}
