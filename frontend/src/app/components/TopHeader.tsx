'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRightLeft,
  HelpCircle,
  LogOut,
  Menu,
  MessageCircle,
  MoreHorizontal,
  Search,
  Sparkles,
  UserRound,
  Users,
} from 'lucide-react';
import { DISCORD_INVITE_URL } from '../lib/links';
import { useActiveCharacter } from './ActiveCharacterContext';
import { useAuth } from './AuthContext';
import LoginModal from './LoginModal';
import { API_URL, fetchJsonCached } from '../lib/api';
import {
  defaultSearchRealm,
  defaultSearchRegion,
  type AccountCharacter,
  type CharacterHome,
  type RealmOption,
} from '../lib/character-search-defaults';
import { characterHref } from '../lib/routes';
import { useDismissOnOutside } from '../lib/useDismissOnOutside';
import DesktopWindowTitleBar from './DesktopWindowTitleBar';
import { CHANGELOG_OPEN_EVENT, CHANGELOG_STATUS_EVENT, isChangelogUnread } from './ChangelogPopup';
import { COMMAND_PALETTE_OPEN_EVENT } from './CommandPalette';
import NotificationCenter from './shared/NotificationCenter';
import { useGuidedTour } from './GuidedTour';
import BattleNetIcon from './shared/BattleNetIcon';

type RecentCharacterSearch = {
  name: string;
  realm: string;
  region: string;
  realmName?: string;
};

const CHARACTER_SEARCH_HISTORY_STORAGE_KEY = 'whylowdps_character_search_history_v1';
const MAX_CHARACTER_SEARCH_HISTORY = 8;

function recentCharacterSearchKey(search: RecentCharacterSearch): string {
  return `${search.region}|${search.realm}|${search.name}`.toLowerCase();
}

function parseRecentCharacterSearch(value: unknown): RecentCharacterSearch | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  const name = String(raw.name ?? '').trim();
  const realm = String(raw.realm ?? '')
    .trim()
    .toLowerCase();
  const region = String(raw.region ?? '')
    .trim()
    .toLowerCase();
  const realmName = String(raw.realmName ?? '').trim();
  if (!name || !realm || !region) return null;
  return { name, realm, region, ...(realmName ? { realmName } : {}) };
}

function readRecentCharacterSearches(): RecentCharacterSearch[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CHARACTER_SEARCH_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    const seen = new Set<string>();
    return parsed
      .map(parseRecentCharacterSearch)
      .filter((search): search is RecentCharacterSearch => {
        if (!search) return false;
        const key = recentCharacterSearchKey(search);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, MAX_CHARACTER_SEARCH_HISTORY);
  } catch {
    return [];
  }
}

function writeRecentCharacterSearches(searches: RecentCharacterSearch[]): void {
  try {
    window.localStorage.setItem(
      CHARACTER_SEARCH_HISTORY_STORAGE_KEY,
      JSON.stringify(searches.slice(0, MAX_CHARACTER_SEARCH_HISTORY))
    );
  } catch {
    // Storage can be unavailable in privacy-restricted webviews.
  }
}

function RecentCharacterSearchDropdown({
  searches,
  query,
  onSelect,
}: {
  searches: RecentCharacterSearch[];
  query: string;
  onSelect: (search: RecentCharacterSearch) => void;
}) {
  const normalizedQuery = query.trim().toLowerCase();
  const visibleSearches = searches.filter((search) => {
    if (!normalizedQuery) return true;
    return `${search.name} ${search.realm} ${search.realmName || ''}`
      .toLowerCase()
      .includes(normalizedQuery);
  });

  if (visibleSearches.length === 0) return null;

  return (
    <div className="border-border bg-surface-2 absolute top-full right-0 left-0 z-50 mt-2 overflow-hidden rounded-lg border shadow-2xl">
      <div className="border-border text-2xs border-b px-3 py-2 font-semibold text-zinc-400">
        Recent characters
      </div>
      <div className="p-1">
        {visibleSearches.map((search) => (
          <button
            key={recentCharacterSearchKey(search)}
            type="button"
            onClick={() => onSelect(search)}
            className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-white/10"
            aria-label={`Go to ${search.name} on ${search.realmName || search.realm} (${search.region.toUpperCase()})`}
          >
            <span className="min-w-0 truncate text-xs font-medium text-zinc-200">
              {search.name}
            </span>
            <span className="text-2xs ml-3 shrink-0 text-zinc-400">
              {search.realmName || search.realm} · {search.region.toUpperCase()}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

export default function TopHeader() {
  const router = useRouter();
  const { user, loading, lightMode, disableLightMode, login, logout, checkCredentialsStatus } =
    useAuth();
  const { currentTour, startCurrentTour, closeTour } = useGuidedTour();
  const headerRef = useRef<HTMLElement | null>(null);
  const accountMenuRef = useRef<HTMLDivElement | null>(null);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [characterName, setCharacterName] = useState('');
  const { character: activeCharacter } = useActiveCharacter();
  const [lastPlayedCharacter, setLastPlayedCharacter] = useState<CharacterHome | null>(null);
  const lastCharacter = lastPlayedCharacter ?? activeCharacter;
  const [accountCharacters, setAccountCharacters] = useState<AccountCharacter[]>([]);
  const [loadedRealms, setLoadedRealms] = useState<{ region: string; realms: RealmOption[] }>({
    region: '',
    realms: [],
  });
  // Empty until something is picked; the defaults apply until then.
  const [pickedRegion, setPickedRegion] = useState('');
  const [pickedRealm, setPickedRealm] = useState<CharacterHome | null>(null);
  const characterRegion = pickedRegion || defaultSearchRegion(lastCharacter, accountCharacters);
  const realmOptions = loadedRealms.region === characterRegion ? loadedRealms.realms : [];
  const characterRealm =
    pickedRealm?.region === characterRegion
      ? pickedRealm.realm
      : defaultSearchRealm(characterRegion, realmOptions, lastCharacter, accountCharacters);
  const pickRealm = (region: string, realm: string) => {
    setPickedRegion(region);
    setPickedRealm({ region, realm });
  };
  const typeCharacterName = (name: string) => {
    setCharacterName(name);
    // Keep the realm on screen, so a default that loads later cannot change the search.
    if (name && characterRealm) pickRealm(characterRegion, characterRealm);
  };
  const [recentCharacterSearches, setRecentCharacterSearches] = useState<RecentCharacterSearch[]>(
    []
  );
  const [isRecentSearchOpen, setIsRecentSearchOpen] = useState(false);
  const [isAccountMenuOpen, setIsAccountMenuOpen] = useState(false);
  const [isActionsOpen, setIsActionsOpen] = useState(false);
  const [hasUnreadChangelog, setHasUnreadChangelog] = useState(false);

  useDismissOnOutside(headerRef, isRecentSearchOpen, () => setIsRecentSearchOpen(false));
  useDismissOnOutside(accountMenuRef, isAccountMenuOpen, () => setIsAccountMenuOpen(false));
  useDismissOnOutside(headerRef, isActionsOpen, () => setIsActionsOpen(false));

  useEffect(() => {
    setRecentCharacterSearches(readRecentCharacterSearches());
  }, []);

  useEffect(() => {
    const updateChangelogStatus = () => setHasUnreadChangelog(isChangelogUnread());
    updateChangelogStatus();
    window.addEventListener(CHANGELOG_STATUS_EVENT, updateChangelogStatus);
    return () => window.removeEventListener(CHANGELOG_STATUS_EVENT, updateChangelogStatus);
  }, []);

  const handleLoginClick = async () => {
    const status = await checkCredentialsStatus();
    if (status.globally_configured) login();
    else setIsModalOpen(true);
  };

  const handleModalConfirm = (clientId: string, clientSecret: string, credentialId?: string) => {
    setIsModalOpen(false);
    login(clientId, clientSecret, credentialId);
  };

  const handleBack = () => {
    if (typeof window !== 'undefined' && window.history.length > 1) {
      router.back();
      return;
    }
    router.push('/');
  };

  const handleSidebarToggle = () => {
    window.dispatchEvent(new Event('whylowdps:toggle-sidebar'));
  };

  const handleWhatsNew = () => {
    setIsActionsOpen(false);
    setIsAccountMenuOpen(false);
    closeTour();
    window.dispatchEvent(new Event(CHANGELOG_OPEN_EVENT));
  };

  const handleCommandPaletteOpen = () => {
    setIsActionsOpen(false);
    setIsAccountMenuOpen(false);
    closeTour();
    window.dispatchEvent(new Event(COMMAND_PALETTE_OPEN_EVENT));
  };

  const handlePageTourOpen = () => {
    startCurrentTour();
  };

  useEffect(() => {
    let cancelled = false;
    const loadAccountCharacters = async () => {
      if (lightMode) return;
      try {
        const res = await fetchJsonCached<{ characters?: AccountCharacter[] }>(
          `${API_URL}/api/bnet/user/characters`,
          { ttl: 600000 }
        );
        if (cancelled) return;
        setAccountCharacters(Array.isArray(res?.characters) ? res.characters : []);
      } catch {}
    };
    const loadLastPlayedCharacter = async () => {
      if (lightMode) return;
      try {
        const res = await fetchJsonCached<{ character?: CharacterHome | null }>(
          `${API_URL}/api/bnet/user/last-played`,
          // Asks Blizzard about every character, so it takes longer than most requests.
          { ttl: 600000, init: { timeoutMs: 30000 } }
        );
        if (!cancelled) setLastPlayedCharacter(res?.character ?? null);
      } catch {}
    };
    void loadAccountCharacters();
    void loadLastPlayedCharacter();
    return () => {
      cancelled = true;
    };
  }, [lightMode]);

  useEffect(() => {
    let cancelled = false;
    const loadRealmOptions = async () => {
      const setRealms = (realms: RealmOption[]) =>
        setLoadedRealms({ region: characterRegion, realms });
      if (lightMode) {
        setRealms([]);
        return;
      }
      try {
        const res = await fetchJsonCached<{ realms?: RealmOption[] }>(
          `${API_URL}/api/blizzard/realms?region=${encodeURIComponent(characterRegion)}`,
          { ttl: 86400000 }
        );
        if (cancelled) return;
        setRealms(Array.isArray(res?.realms) ? res.realms : []);
      } catch {
        if (!cancelled) setRealms([]);
      }
    };
    void loadRealmOptions();
    return () => {
      cancelled = true;
    };
  }, [characterRegion, lightMode]);

  useLayoutEffect(() => {
    const applyHeaderHeight = () => {
      const headerHeight = headerRef.current?.offsetHeight;
      if (!headerHeight) return;
      document.body.style.setProperty('--app-header-height', `${headerHeight}px`);
      window.dispatchEvent(new Event('whylowdps:layout-updated'));
    };

    applyHeaderHeight();

    const header = headerRef.current;
    const observer =
      header && typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            applyHeaderHeight();
          })
        : null;

    if (header && observer) {
      observer.observe(header);
    }

    window.addEventListener('resize', applyHeaderHeight);

    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', applyHeaderHeight);
      document.body.style.setProperty('--app-header-height', '3rem');
    };
  }, []);

  const handleCharacterSearch = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmedName = characterName.trim();
    const trimmedRealm = characterRealm.trim();
    if (!trimmedName || !trimmedRealm) return;

    const search = {
      name: trimmedName,
      realm: trimmedRealm,
      region: characterRegion,
      realmName:
        realmOptions.find((realm) => realm.slug.toLowerCase() === trimmedRealm.toLowerCase())
          ?.name || trimmedRealm,
    };
    const nextSearches = [
      search,
      ...recentCharacterSearches.filter(
        (recentSearch) =>
          recentCharacterSearchKey(recentSearch) !== recentCharacterSearchKey(search)
      ),
    ].slice(0, MAX_CHARACTER_SEARCH_HISTORY);
    setRecentCharacterSearches(nextSearches);
    writeRecentCharacterSearches(nextSearches);
    setIsRecentSearchOpen(false);
    router.push(characterHref(characterRegion, trimmedRealm, trimmedName));
  };

  const handleRecentCharacterSearch = (search: RecentCharacterSearch) => {
    setCharacterName(search.name);
    pickRealm(search.region, search.realm);
    setIsRecentSearchOpen(false);
    router.push(characterHref(search.region, search.realm, search.name));
  };

  return (
    <>
      <header
        ref={headerRef}
        className="app-header-safe-area bg-bg/90 fixed top-0 z-50 w-full border-b border-white/5 backdrop-blur-xl"
      >
        <DesktopWindowTitleBar />

        {/* Lines up with the page below (MainScrollShell), and from xl on the left with the sidebar. */}
        <div className="grid h-12 grid-cols-[auto_1fr_auto] items-center gap-2 px-3 max-[400px]:gap-1 sm:gap-3 md:px-4 xl:pr-10 xl:pl-3 2xl:pr-16">
          <div className="flex items-center gap-2 max-[400px]:gap-1">
            <button
              data-tauri-drag-region="false"
              type="button"
              onClick={handleSidebarToggle}
              className="header-btn xl:hidden"
              title="Toggle sidebar"
              aria-label="Toggle sidebar"
            >
              <Menu className="h-4 w-4" strokeWidth={2} />
            </button>
            <button
              data-tauri-drag-region="false"
              type="button"
              onClick={handleBack}
              className="header-btn px-2.5"
              title="Go back"
              aria-label="Go back"
            >
              <ArrowLeft className="h-3.5 w-3.5" strokeWidth={2} />
              <span className="hidden sm:inline">Back</span>
            </button>
          </div>

          <Link
            href="/"
            className="inline-flex min-w-0 items-center justify-center gap-1.5 text-center text-xs font-semibold tracking-tight text-zinc-200 sm:text-sm xl:hidden"
          >
            <img src="/icon.png" alt="WhyLowDps" className="h-6 w-6 shrink-0 object-contain" />
            <span className="hidden min-[400px]:inline">WhyLowDps</span>
          </Link>

          {!lightMode && (
            <form
              data-tauri-drag-region="false"
              data-tour="character-search"
              onSubmit={handleCharacterSearch}
              className="relative mx-auto hidden w-full max-w-[560px] items-center gap-1.5 xl:flex"
            >
              <input
                type="text"
                value={characterName}
                onChange={(e) => typeCharacterName(e.target.value)}
                onFocus={() => setIsRecentSearchOpen(true)}
                placeholder="Character"
                className="field-sm flex-1"
                aria-label="Character name"
              />
              <select
                value={characterRegion}
                onChange={(e) => setPickedRegion(e.target.value)}
                className="field-sm w-16"
                aria-label="Character region"
              >
                <option value="us">US</option>
                <option value="eu">EU</option>
                <option value="kr">KR</option>
                <option value="tw">TW</option>
              </select>
              <select
                value={characterRealm}
                onChange={(e) => pickRealm(characterRegion, e.target.value)}
                className="field-sm w-40"
                aria-label="Character realm"
              >
                {realmOptions.length === 0 ? (
                  <option value="">Realm</option>
                ) : (
                  realmOptions.map((realm) => (
                    <option key={realm.slug} value={realm.slug}>
                      {realm.name}
                    </option>
                  ))
                )}
              </select>
              <button type="submit" className="header-btn px-3">
                Go
              </button>
              {isRecentSearchOpen && (
                <RecentCharacterSearchDropdown
                  searches={recentCharacterSearches}
                  query={characterName}
                  onSelect={handleRecentCharacterSearch}
                />
              )}
            </form>
          )}

          <div
            data-tauri-drag-region="false"
            className="col-start-3 flex items-center gap-1.5 justify-self-end max-[400px]:gap-1 sm:gap-2"
          >
            <div className="hidden items-center gap-2 md:flex">
              <button
                type="button"
                onClick={handleCommandPaletteOpen}
                data-tour="app-search"
                className="header-btn px-2.5"
                title="Search app commands (Ctrl K)"
                aria-label="Search app commands (Ctrl K)"
                aria-keyshortcuts="Control+K Meta+K"
              >
                <Search className="h-3.5 w-3.5" strokeWidth={2} />
                <span className="hidden md:inline">App search</span>
                <kbd className="text-2xs hidden font-sans font-medium text-zinc-400 xl:inline">
                  Ctrl K
                </kbd>
              </button>
            </div>
            <div className="relative md:hidden">
              <button
                type="button"
                onClick={() => {
                  setIsAccountMenuOpen(false);
                  setIsActionsOpen((open) => !open);
                }}
                className="header-btn"
                title="More actions"
                aria-label="More header actions"
                aria-expanded={isActionsOpen}
                aria-haspopup="menu"
              >
                <MoreHorizontal className="h-4 w-4" strokeWidth={2} />
              </button>
              {isActionsOpen ? (
                <div
                  role="menu"
                  aria-label="More header actions"
                  className="border-border bg-surface absolute top-full right-0 z-[150] mt-2 w-48 overflow-hidden rounded-xl border p-1 shadow-2xl shadow-black/50"
                >
                  <div className="md:hidden">
                    <button
                      type="button"
                      role="menuitem"
                      data-tour="app-search"
                      onClick={() => {
                        setIsActionsOpen(false);
                        handleCommandPaletteOpen();
                      }}
                      className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm text-zinc-200 transition-colors hover:bg-white/[0.07] hover:text-white"
                    >
                      <Search className="h-4 w-4 text-zinc-400" strokeWidth={2} />
                      App search
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
            {currentTour ? (
              <button
                type="button"
                onClick={handlePageTourOpen}
                data-tour="guided-tour-trigger"
                className="header-btn"
                title={`Start the ${currentTour.label} tour`}
                aria-label={`Start the ${currentTour.label} tour`}
              >
                <HelpCircle className="h-4 w-4" strokeWidth={2} />
                <span className="sr-only">Page tour</span>
              </button>
            ) : null}
            <NotificationCenter />
            {!loading &&
              (lightMode ? (
                <button
                  type="button"
                  onClick={disableLightMode}
                  aria-label="Connect Battle.net"
                  title="Connect to see your characters and the vault. Sims work without it."
                  className="header-btn px-3 whitespace-nowrap"
                >
                  <BattleNetIcon className="h-4 w-4 text-[#148eff]" />
                  <span>
                    Connect<span className="hidden sm:inline"> Battle.net</span>
                  </span>
                </button>
              ) : user ? (
                <div ref={accountMenuRef} className="relative flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIsActionsOpen(false);
                      setIsAccountMenuOpen((open) => !open);
                    }}
                    className="group inline-flex h-10 w-10 items-center justify-center rounded-full focus-visible:outline-none sm:h-8 sm:w-8"
                    aria-label={`Account menu for ${user.battletag}`}
                    title={`Account menu for ${user.battletag}`}
                    data-tour="profile-menu"
                    aria-expanded={isAccountMenuOpen}
                    aria-haspopup="menu"
                  >
                    <span className="bg-gold/20 text-gold ring-gold/30 group-hover:bg-gold/30 group-hover:ring-gold/60 group-focus-visible:ring-gold flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold ring-1 transition-colors group-focus-visible:ring-2">
                      {user.battletag.trim().charAt(0).toUpperCase() || '?'}
                    </span>
                    <span className="sr-only">{user.battletag}</span>
                  </button>

                  {isAccountMenuOpen ? (
                    <div
                      role="menu"
                      aria-label="Account menu"
                      className="border-border bg-surface absolute top-full right-0 z-[150] mt-2 w-[min(18rem,calc(100vw-1.5rem))] overflow-hidden rounded-xl border shadow-2xl shadow-black/50"
                    >
                      <div className="border-border border-b px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div className="bg-gold/20 text-gold ring-gold/30 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold ring-1">
                            {user.battletag.trim().charAt(0).toUpperCase() || '?'}
                          </div>
                          <div className="min-w-0">
                            <p className="text-2xs font-semibold text-zinc-400">BattleTag</p>
                            <p className="truncate text-sm font-semibold text-zinc-100">
                              {user.battletag}
                            </p>
                          </div>
                        </div>
                      </div>
                      <div className="p-1">
                        <Link
                          href="/characters"
                          role="menuitem"
                          onClick={() => setIsAccountMenuOpen(false)}
                          className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-zinc-200 transition-colors hover:bg-white/[0.07] hover:text-white"
                        >
                          <UserRound className="h-4 w-4 text-zinc-400" strokeWidth={2} />
                          My Characters
                        </Link>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={handleWhatsNew}
                          className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm text-zinc-200 transition-colors hover:bg-white/[0.07] hover:text-white"
                        >
                          <span className="relative inline-flex">
                            <Sparkles className="h-4 w-4 text-zinc-400" strokeWidth={2} />
                            {hasUnreadChangelog ? (
                              <span
                                aria-hidden="true"
                                className="bg-gold absolute -top-1 -right-1 h-1.5 w-1.5 rounded-full ring-2 ring-[#15161b]"
                              />
                            ) : null}
                          </span>
                          What&apos;s new
                          {hasUnreadChangelog ? <span className="sr-only"> (unread)</span> : null}
                        </button>
                        <a
                          href={DISCORD_INVITE_URL}
                          target="_blank"
                          rel="noreferrer"
                          role="menuitem"
                          onClick={() => setIsAccountMenuOpen(false)}
                          className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-zinc-200 transition-colors hover:bg-white/[0.07] hover:text-white"
                        >
                          <MessageCircle className="h-4 w-4 text-zinc-400" strokeWidth={2} />
                          Join our Discord
                        </a>
                        {user.role === 'admin' ? (
                          <Link
                            href="/admin/users"
                            role="menuitem"
                            onClick={() => setIsAccountMenuOpen(false)}
                            className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-zinc-200 transition-colors hover:bg-white/[0.07] hover:text-white"
                          >
                            <Users className="h-4 w-4 text-zinc-400" strokeWidth={2} />
                            Manage Users
                          </Link>
                        ) : null}
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setIsAccountMenuOpen(false);
                            logout(true);
                          }}
                          className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm text-zinc-200 transition-colors hover:bg-white/[0.07] hover:text-white"
                        >
                          <ArrowRightLeft className="h-4 w-4 text-zinc-400" strokeWidth={2} />
                          Switch account
                        </button>
                        <div className="border-border my-1 border-t" />
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setIsAccountMenuOpen(false);
                            logout(false);
                          }}
                          className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm text-zinc-400 transition-colors hover:bg-red-500/10 hover:text-red-300"
                        >
                          <LogOut className="h-4 w-4" strokeWidth={2} />
                          Log out
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : (
                <button onClick={handleLoginClick} className="header-btn px-3 whitespace-nowrap">
                  <BattleNetIcon className="h-4 w-4 text-[#148eff]" />
                  Sign in with Battle.net
                </button>
              ))}
          </div>
        </div>
        {!lightMode && (
          <form
            data-tauri-drag-region="false"
            data-tour="character-search"
            onSubmit={handleCharacterSearch}
            className="relative flex items-center gap-1.5 border-t border-white/5 px-3 py-2 md:px-4 xl:hidden"
          >
            <input
              type="text"
              value={characterName}
              onChange={(e) => typeCharacterName(e.target.value)}
              onFocus={() => setIsRecentSearchOpen(true)}
              placeholder="Character"
              className="field-sm flex-1"
              aria-label="Character name"
            />
            <select
              value={characterRegion}
              onChange={(e) => setPickedRegion(e.target.value)}
              className="field-sm w-16"
              aria-label="Character region"
            >
              <option value="us">US</option>
              <option value="eu">EU</option>
              <option value="kr">KR</option>
              <option value="tw">TW</option>
            </select>
            <select
              value={characterRealm}
              onChange={(e) => pickRealm(characterRegion, e.target.value)}
              className="field-sm w-24 sm:w-28"
              aria-label="Character realm"
            >
              {realmOptions.length === 0 ? (
                <option value="">Realm</option>
              ) : (
                realmOptions.map((realm) => (
                  <option key={realm.slug} value={realm.slug}>
                    {realm.name}
                  </option>
                ))
              )}
            </select>
            <button type="submit" className="header-btn px-3">
              Go
            </button>
            {isRecentSearchOpen && (
              <RecentCharacterSearchDropdown
                searches={recentCharacterSearches}
                query={characterName}
                onSelect={handleRecentCharacterSearch}
              />
            )}
          </form>
        )}
      </header>

      <LoginModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onConfirm={handleModalConfirm}
      />
    </>
  );
}
