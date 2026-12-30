import { KeyRound, Swords, UserRound, Vault, type LucideIcon } from 'lucide-react';

export type CharacterPageTab = 'profile' | 'raiding' | 'mythic' | 'vault';

type CharacterPageTabsProps = {
  value: CharacterPageTab;
  onChange: (tab: CharacterPageTab) => void;
  /** A short live value shown under each tab name. */
  details: Record<CharacterPageTab, string>;
};

const TABS: Array<{ key: CharacterPageTab; label: string; icon: LucideIcon }> = [
  { key: 'profile', label: 'Profile', icon: UserRound },
  { key: 'raiding', label: 'Raiding', icon: Swords },
  { key: 'mythic', label: 'Mythic+', icon: KeyRound },
  { key: 'vault', label: 'Vault', icon: Vault },
];

export default function CharacterPageTabs({ value, onChange, details }: CharacterPageTabsProps) {
  return (
    <nav aria-label="Character pages" className="border-border grid grid-cols-4 border-b">
      {TABS.map(({ key, label, icon: Icon }) => {
        const active = value === key;
        return (
          <button
            key={key}
            type="button"
            aria-current={active ? 'page' : undefined}
            onClick={() => onChange(key)}
            className={`-mb-px flex min-w-0 flex-col items-center gap-1 rounded-t-lg border-b-2 px-2 py-3 text-center transition-colors sm:flex-row sm:gap-3 sm:px-4 sm:text-left ${
              active
                ? 'border-gold from-gold/5 to-gold/15 bg-gradient-to-b'
                : 'border-transparent hover:bg-white/5'
            }`}
          >
            <Icon
              className={`h-5 w-5 shrink-0 sm:h-6 sm:w-6 ${active ? 'text-gold' : 'text-zinc-400'}`}
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span className="min-w-0">
              <span
                className={`block text-sm font-semibold sm:text-base ${active ? 'text-white' : 'text-zinc-300'}`}
              >
                {label}
              </span>
              <span
                className={`hidden truncate text-xs tabular-nums sm:block ${active ? 'text-gold-light' : 'text-zinc-400'}`}
              >
                {details[key]}
              </span>
            </span>
          </button>
        );
      })}
    </nav>
  );
}
