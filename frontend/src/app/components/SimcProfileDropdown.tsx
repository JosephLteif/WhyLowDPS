'use client';

import { parseCharacterInfo } from '@/lib/simc-parser';
import { ChevronDown } from 'lucide-react';
import { specDisplayName } from '../lib/types';
import { formatRealmName, resolveClassColor } from '../lib/profile-format';
import type { SavedCharacterProfile } from '../lib/api';
import type { HistoryTab, SelectedProfileMeta } from './useSimcProfileSelector';

function titleCaseWords(value: string | null | undefined): string {
  if (!value) return '';
  return value
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

type SimcProfileDropdownProps = {
  historyDropdownRef: React.RefObject<HTMLDivElement | null>;
  historyDropdownOpen: boolean;
  setHistoryDropdownOpen: (value: boolean) => void;
  selectedProfileMeta: SelectedProfileMeta;
  historyTab: HistoryTab;
  setHistoryTab: (tab: HistoryTab) => void;
  bnetProfiles: SavedCharacterProfile[];
  simcInputHistory: string[];
  selectedSavedId: string | null;
  selectedHistoryIdx: number | null;
  onSelectSavedProfile: (profile: SavedCharacterProfile) => void;
  onRequestDeleteSavedProfile: (id: string) => void;
  onSelectHistoryProfile: (idx: number) => void;
  onDeleteHistoryProfile: (idx: number) => void;
  onClearHistory: () => void;
};

export default function SimcProfileDropdown({
  historyDropdownRef,
  historyDropdownOpen,
  setHistoryDropdownOpen,
  selectedProfileMeta,
  historyTab,
  setHistoryTab,
  bnetProfiles,
  simcInputHistory,
  selectedSavedId,
  selectedHistoryIdx,
  onSelectSavedProfile,
  onRequestDeleteSavedProfile,
  onSelectHistoryProfile,
  onDeleteHistoryProfile,
  onClearHistory,
}: SimcProfileDropdownProps) {
  return (
    <div ref={historyDropdownRef} className="relative">
      <button
        type="button"
        onClick={() => setHistoryDropdownOpen(!historyDropdownOpen)}
        aria-expanded={historyDropdownOpen}
        title={selectedProfileMeta?.realmLabel || 'Saved and recent exports'}
        className="btn-sm max-w-64 min-w-0"
      >
        <div className="min-w-0">
          {selectedProfileMeta?.name && selectedProfileMeta?.classLabel ? (
            <p className="truncate text-xs font-semibold tracking-tight text-zinc-100">
              <span>{selectedProfileMeta.name}</span>
              <span className="text-zinc-100"> - </span>
              <span style={{ color: selectedProfileMeta.classColor || '#f4f4f5' }}>
                {selectedProfileMeta.classLabel}
              </span>
            </p>
          ) : (
            <p className="truncate text-xs font-semibold tracking-tight text-zinc-100">
              {selectedProfileMeta?.combinedLabel || 'Select profile'}
            </p>
          )}
        </div>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-zinc-400 transition-transform duration-200 ${
            historyDropdownOpen ? 'rotate-180' : ''
          }`}
          strokeWidth={2}
        />
      </button>
      {historyDropdownOpen && (
        <div className="border-border bg-surface/95 absolute top-full right-0 z-50 mt-1 w-[min(320px,calc(100vw-2rem))] min-w-0 overflow-hidden rounded-lg border shadow-2xl backdrop-blur">
          <div className="border-border flex border-b">
            <button
              type="button"
              onClick={() => setHistoryTab('saved')}
              className={`text-2xs flex-1 border-b-2 px-3 py-2 font-semibold transition-colors ${
                historyTab === 'saved'
                  ? 'border-gold text-gold'
                  : 'border-transparent text-zinc-400 hover:text-zinc-300'
              }`}
            >
              Saved ({bnetProfiles.length})
            </button>
            <button
              type="button"
              onClick={() => setHistoryTab('history')}
              className={`text-2xs flex-1 border-b-2 px-3 py-2 font-semibold transition-colors ${
                historyTab === 'history'
                  ? 'border-gold text-gold'
                  : 'border-transparent text-zinc-400 hover:text-zinc-300'
              }`}
            >
              History ({simcInputHistory.length})
            </button>
          </div>
          <div className="max-h-[240px] overflow-y-auto">
            {historyTab === 'saved' ? (
              bnetProfiles.length === 0 ? (
                <div className="text-2xs px-3 py-4 text-center text-zinc-400">
                  No saved character profiles
                </div>
              ) : (
                bnetProfiles.map((profile) => (
                  <div
                    key={profile.id}
                    className={`hover:bg-surface-2/70 flex items-stretch pr-3 ${selectedSavedId === profile.id ? 'bg-surface-2/70' : ''}`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectSavedProfile(profile)}
                      className="flex min-w-0 flex-1 items-center justify-between gap-3 py-2.5 pl-3 text-left"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-zinc-100">{profile.name}</div>
                        <div className="text-2xs font-medium text-zinc-100">
                          {formatRealmName(profile.realm)} ({profile.region})
                        </div>
                      </div>
                      <span
                        className="text-2xs shrink-0 font-semibold"
                        style={{ color: resolveClassColor(profile.class) || '#71717a' }}
                      >
                        {[
                          profile.spec ? specDisplayName(profile.spec) : null,
                          titleCaseWords(profile.class),
                        ]
                          .filter(Boolean)
                          .join(' ')}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRequestDeleteSavedProfile(profile.id);
                      }}
                      className="ml-3 inline-flex h-7 w-7 shrink-0 items-center justify-center self-center rounded-md text-rose-400/80 transition-colors hover:bg-rose-500/10 hover:text-rose-300"
                      title="Delete profile"
                      aria-label="Delete profile"
                    >
                      <svg
                        viewBox="0 0 16 16"
                        className="h-4 w-4"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M3.5 5h9" />
                        <path d="M6 2.75h4" />
                        <path d="M5 5v7.25h6V5" />
                        <path d="M7 7.25v3.5" />
                        <path d="M9 7.25v3.5" />
                      </svg>
                    </button>
                  </div>
                ))
              )
            ) : simcInputHistory.length === 0 ? (
              <div className="text-2xs px-3 py-4 text-center text-zinc-400">No history yet</div>
            ) : (
              simcInputHistory.map((profile, idx) => {
                const info = parseCharacterInfo(profile);
                const name = info?.kind === 'character' ? info.name : `Profile ${idx + 1}`;
                const charClass = info?.kind === 'character' ? info.className : null;
                const charSpec = info?.kind === 'character' ? info.spec : null;
                const realm = info?.kind === 'character' ? info.server : null;
                const region = info?.kind === 'character' ? info.region : null;
                return (
                  <div
                    key={idx}
                    className={`hover:bg-surface-2/70 flex items-stretch pr-3 ${
                      selectedHistoryIdx === idx ? 'bg-surface-2/70' : ''
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectHistoryProfile(idx)}
                      className="flex min-w-0 flex-1 items-center justify-between gap-3 py-2 pl-3 text-left"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-zinc-100">{name}</div>
                        {info?.kind === 'character' && (realm || region) && (
                          <div className="text-2xs font-medium text-zinc-100">
                            {formatRealmName(realm)}
                            {region ? ` (${region})` : ''}
                          </div>
                        )}
                      </div>
                      {charClass && (
                        <span
                          className="text-2xs shrink-0 font-semibold"
                          style={{ color: resolveClassColor(charClass) || '#71717a' }}
                        >
                          {[charSpec ? specDisplayName(charSpec) : null, titleCaseWords(charClass)]
                            .filter(Boolean)
                            .join(' ')}
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteHistoryProfile(idx);
                      }}
                      className="ml-3 inline-flex h-7 w-7 shrink-0 items-center justify-center self-center rounded-md text-rose-400/80 transition-colors hover:bg-rose-500/10 hover:text-rose-300"
                      title="Delete profile"
                      aria-label="Delete profile"
                    >
                      <svg
                        viewBox="0 0 16 16"
                        className="h-4 w-4"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M3.5 5h9" />
                        <path d="M6 2.75h4" />
                        <path d="M5 5v7.25h6V5" />
                        <path d="M7 7.25v3.5" />
                        <path d="M9 7.25v3.5" />
                      </svg>
                    </button>
                  </div>
                );
              })
            )}
          </div>
          {historyTab === 'history' && simcInputHistory.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              className="border-border text-2xs w-full border-t px-3 py-2 text-left text-red-400 hover:bg-red-500/10"
            >
              Clear All
            </button>
          )}
        </div>
      )}
    </div>
  );
}
