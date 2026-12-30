import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  RaiderIoAchievements,
  RaiderIoRanks,
  RaiderIoStatus,
  WarcraftLogsRaidCard,
} from './ExternalIntegrationCards';
import type { CharacterIntegrationState } from './ExternalIntegrationCards';
import type { RaiderIoData, WarcraftLogsData } from '../../lib/api';

function state<T>(data: T): CharacterIntegrationState<T> {
  return {
    enabled: true,
    loading: false,
    refreshing: false,
    snapshot: { status: 'ok', data, fetched_at: 1 },
    error: null,
  };
}

const raiderIo: RaiderIoData = {
  profile_url: 'https://raider.io/characters/us/aerie-peak/hero',
  name: 'Hero',
  realm: 'Aerie Peak',
  region: 'us',
  score: 2841.5,
  ranks: { world: 1200, region: 340, realm: 12 },
  best_runs: [
    {
      dungeon: 'Ara-Kara',
      level: 15,
      score: 510.2,
      completed_at: '2026-09-02T10:00:00Z',
      url: 'https://raider.io/mythic-plus-runs/season/123',
    },
  ],
  raid_progression: [{ raid: 'Current Raid', summary: '6/8 H', killed: 6, total: 8 }],
  raid_achievements: [
    {
      raid: 'current-raid',
      ahead_of_the_curve_at: '2026-08-21T18:45:03Z',
      cutting_edge_at: null,
    },
  ],
  last_crawled_at: '2026-09-02T11:02:52Z',
};

const warcraftLogs: WarcraftLogsData = {
  profile_url: 'https://www.warcraftlogs.com/character/us/aerie-peak/hero',
  name: 'Hero',
  realm: 'aerie-peak',
  region: 'us',
  reports: [
    {
      code: 'abc123',
      title: 'Raid night',
      zone_name: 'Current Raid',
      start_time: 1700000000000,
      end_time: 1700003600000,
      url: 'https://www.warcraftlogs.com/reports/abc123',
    },
  ],
  ranking: {
    zone_id: 42,
    zone_name: 'Current Raid',
    metric: 'dps',
    best_performance_average: 97.2,
    median_performance_average: 91.1,
    all_stars: 1234,
    average_item_level: 720,
  },
  boss_rankings: [],
};

describe('ExternalIntegrationCards', () => {
  it('lists the Raider.IO ranks it has', () => {
    render(<RaiderIoRanks ranks={{ world: 1200, region: 340, realm: null }} />);

    expect(screen.getByText('World rank').parentElement).toHaveTextContent('1,200');
    expect(screen.getByText('Region rank').parentElement).toHaveTextContent('340');
    expect(screen.queryByText('Realm rank')).not.toBeInTheDocument();
  });

  it('renders Warcraft Logs reports and ranking metrics without a duplicate progression card', () => {
    render(<WarcraftLogsRaidCard warcraftLogs={state(warcraftLogs)} />);

    expect(screen.queryByText('Raider.IO raid progression')).not.toBeInTheDocument();
    expect(screen.getByText('Raid night')).toBeInTheDocument();
    expect(screen.getByText('97.2%')).toBeInTheDocument();
    expect(screen.getByText('91.1%')).toBeInTheDocument();
    expect(screen.getByText('Best parse')).toBeInTheDocument();
    expect(screen.getByText('Median parse')).toBeInTheDocument();
    expect(screen.getByText(/2023/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Raid night/ })).toHaveAttribute(
      'href',
      'https://www.warcraftlogs.com/reports/abc123'
    );
  });

  it('names raid achievements in full', () => {
    render(<RaiderIoAchievements achievements={raiderIo.raid_achievements} />);

    expect(screen.getByText('Ahead of the Curve')).toBeInTheDocument();
    expect(screen.getByText(/^Current Raid, .*2026/)).toBeInTheDocument();
    expect(screen.queryByText('Cutting Edge')).not.toBeInTheDocument();
  });

  it('leaves out achievements from raids that are not shown', () => {
    const { container } = render(
      <RaiderIoAchievements
        achievements={raiderIo.raid_achievements}
        raidNames={['Another Raid']}
      />
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('says how old the Raider.IO data is and refreshes it', () => {
    const onRefresh = vi.fn();
    render(<RaiderIoStatus state={state(raiderIo)} onRefresh={onRefresh} />);

    expect(screen.getByRole('status')).toHaveTextContent(/Raider\.IO data from .*2026/);
    fireEvent.click(screen.getByRole('button', { name: 'Refresh Raider.IO' }));
    expect(onRefresh).toHaveBeenCalledOnce();
  });

  it('says when Raider.IO is updating', () => {
    render(<RaiderIoStatus state={{ ...state(raiderIo), refreshing: true }} />);
    expect(screen.getByRole('status')).toHaveTextContent('Updating Raider.IO');
  });

  it('keeps the Raider.IO source independent when Warcraft Logs is unavailable', () => {
    render(
      <>
        <RaiderIoStatus state={state(raiderIo)} />
        <WarcraftLogsRaidCard
          warcraftLogs={{
            enabled: true,
            loading: false,
            refreshing: false,
            snapshot: { status: 'unavailable', data: null, fetched_at: 1 },
            error: null,
          }}
        />
      </>
    );

    expect(screen.getByText(/Raider\.IO data from/)).toBeInTheDocument();
    expect(screen.getByText('Data unavailable.')).toBeInTheDocument();
  });
});
