import { useLocalSearchParams } from 'expo-router';
import { reportAbout, ReportScreen } from '@/screens/report';

export default function ReportRoute() {
  const p = useLocalSearchParams<{
    about: string;
    name?: string;
    member?: string;
    job?: string;
    item?: string;
  }>();
  return (
    <ReportScreen
      about={reportAbout.find((a) => a === p.about) ?? 'person'}
      name={p.name ?? 'them'}
      member={p.member}
      job={p.job}
      item={p.item}
    />
  );
}
