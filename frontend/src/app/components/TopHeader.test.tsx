import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  character: null as { region: string; realm: string; name: string } | null,
  lastPlayed: null as unknown,
}));

const nothing = vi.hoisted(() => () => ({ default: () => null }));

vi.mock('next/navigation', () => ({
  usePathname: () => '/',
  useRouter: () => ({ push: mocks.push, back: vi.fn() }),
}));
vi.mock('./AuthContext', () => ({
  useAuth: () => ({ user: { battletag: 'User#1234' }, loading: false, lightMode: false }),
}));
vi.mock('./GuidedTour', () => ({ useGuidedTour: () => ({ currentTour: null }) }));
vi.mock('./ActiveCharacterContext', () => ({
  useActiveCharacter: () => ({ character: mocks.character, hydrated: true }),
}));
vi.mock('./LoginModal', nothing);
vi.mock('./DesktopWindowTitleBar', nothing);
vi.mock('./shared/NotificationCenter', nothing);
vi.mock('./ChangelogPopup', () => ({
  CHANGELOG_OPEN_EVENT: 'open',
  CHANGELOG_STATUS_EVENT: 'status',
  isChangelogUnread: () => false,
}));
vi.mock('./CommandPalette', () => ({ COMMAND_PALETTE_OPEN_EVENT: 'palette' }));
vi.mock('../lib/api', () => ({
  API_URL: '',
  fetchJsonCached: async (url: string) => {
    if (url.includes('/user/last-played')) return { character: await mocks.lastPlayed };
    if (url.includes('/user/characters')) {
      return {
        characters: [
          { region: 'us', realm: 'illidan', level: 10 },
          { region: 'eu', realm: 'kazzak', level: 90 },
        ],
      };
    }
    return url.endsWith('region=eu')
      ? { realms: ['aegwynn', 'draenor', 'kazzak'].map((slug) => ({ slug, name: slug })) }
      : { realms: ['au2a3-inst', 'illidan'].map((slug) => ({ slug, name: slug })) };
  },
}));

import TopHeader from './TopHeader';

const region = () => screen.getAllByLabelText('Character region')[0];
const realm = () => screen.getAllByLabelText('Character realm')[0];

describe('TopHeader character search', () => {
  beforeEach(() => {
    localStorage.clear();
    mocks.push.mockReset();
    mocks.character = null;
    mocks.lastPlayed = null;
  });

  it('starts on the character played last in game, not the one last opened in the app', async () => {
    mocks.character = { region: 'us', realm: 'illidan', name: 'Opened' };
    mocks.lastPlayed = { region: 'eu', realm: 'draenor', name: 'Played' };
    render(<TopHeader />);

    await waitFor(() => expect(realm()).toHaveValue('draenor'));
    expect(region()).toHaveValue('eu');
  });

  it('uses the last active character when the last played one is unknown', async () => {
    mocks.character = { region: 'eu', realm: 'draenor', name: 'Someone' };
    render(<TopHeader />);

    await waitFor(() => expect(realm()).toHaveValue('draenor'));
    expect(region()).toHaveValue('eu');
  });

  it('starts on the account home when there is no active character', async () => {
    render(<TopHeader />);

    await waitFor(() => expect(realm()).toHaveValue('kazzak'));
    expect(region()).toHaveValue('eu');
  });

  it('keeps the realm once a name is typed, even when the last played one arrives later', async () => {
    const user = userEvent.setup();
    let arrive: (character: unknown) => void = () => {};
    mocks.lastPlayed = new Promise((resolve) => (arrive = resolve));
    render(<TopHeader />);
    await waitFor(() => expect(realm()).toHaveValue('kazzak'));

    await user.type(screen.getAllByLabelText('Character name')[0], 'Some');
    await act(async () => arrive({ region: 'us', realm: 'illidan', name: 'Played' }));

    expect(region()).toHaveValue('eu');
    expect(realm()).toHaveValue('kazzak');
  });

  it('searches a realm from the region that was picked', async () => {
    const user = userEvent.setup();
    render(<TopHeader />);
    await waitFor(() => expect(realm()).toHaveValue('kazzak'));

    await user.selectOptions(region(), 'us');
    await waitFor(() => expect(realm()).toHaveValue('illidan'));
    await user.type(screen.getAllByLabelText('Character name')[0], 'Someone{Enter}');

    expect(mocks.push).toHaveBeenCalledWith(expect.stringMatching(/us.*illidan/i));
  });
});
