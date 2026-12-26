import { useLocalSearchParams } from 'expo-router';
import { noteKinds, NoteScreen } from '@/screens/note';

export default function NoteRoute() {
  const p = useLocalSearchParams<{ job: string; kind: string }>();
  const kind = noteKinds.find((k) => k === p.kind) ?? 'dispute';
  return <NoteScreen key={kind} job={p.job} kind={kind} />;
}
