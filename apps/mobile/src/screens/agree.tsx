import { View } from 'react-native';
import { iconSize, space } from '@illdoit/shared';
import ExternalLink from 'lucide-react-native/icons/external-link';
import { openSite } from '@/lib/site';
import { Choice, Choices } from '@/ui/controls';
import { ListRow } from '@/ui/surfaces';
import { useTheme } from '@/ui/theme';

const pages = {
  terms: 'Terms of use',
  privacy: 'Privacy policy',
  'worker-agreement': 'Worker agreement',
  cancellation: 'Cancellation policy',
} as const;
export type LegalPage = keyof typeof pages;

/** Opens each document, in plain rows. */
export function LegalLinks({ show }: { show: LegalPage[] }) {
  const theme = useTheme();
  return (
    <View>
      {show.map((page) => (
        <ListRow
          key={page}
          title={pages[page]}
          label={`Read the ${pages[page]}`}
          trailing={<ExternalLink size={iconSize.inline} color={theme.muted} />}
          onPress={() => openSite(page)}
        />
      ))}
    </View>
  );
}

/** Something to read, then a box to tick. The box is never ticked for them. */
export function Agree({
  show,
  label,
  agreed,
  onChange,
}: {
  show: LegalPage[];
  label: string;
  agreed: boolean;
  onChange: (agreed: boolean) => void;
}) {
  return (
    <View style={{ gap: space.s }}>
      <LegalLinks show={show} />
      <Choices many label="Agreement">
        <Choice label={label} selected={agreed} onPress={() => onChange(!agreed)} />
      </Choices>
    </View>
  );
}
