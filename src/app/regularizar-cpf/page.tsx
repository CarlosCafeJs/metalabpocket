import type { Metadata } from 'next';
import CpfRegularizationForm from './CpfRegularizationForm';

export const metadata: Metadata = {
  title: 'Regularizar CPF',
  robots: { index: false, follow: false, noarchive: true }
};

export default function RegularizeCpfPage() {
  return <CpfRegularizationForm />;
}
