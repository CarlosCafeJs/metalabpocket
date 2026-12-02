import EntryLayout from '@/components/EntryLayout';
import { StudentEntry } from '@/components/StudentEntry';

export default function HomePage() {
  return (
    <EntryLayout home>
      <StudentEntry key="choice" initialMode="choice" />
    </EntryLayout>
  );
}
