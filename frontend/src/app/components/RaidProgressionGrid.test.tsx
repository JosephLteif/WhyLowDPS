import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import RaidProgressionGrid, { describeNextBosses } from './RaidProgressionGrid';
import { parseRaidProgressionData } from '../lib/character-panel-utils';
import type { WarcraftLogsData } from '../lib/api';

describe('RaidProgressionGrid', () => {
  it('renders Warcraft Logs guide links for supported bosses', () => {
    render(
      <RaidProgressionGrid
        raids={
          parseRaidProgressionData({
            expansions: [
              {
                name: 'Current expansion',
                instances: [
                  {
                    name: 'Current Raid',
                    modes: [
                      {
                        difficulty: { type: 'heroic' },
                        progress: {
                          encounters: [
                            {
                              encounter: { id: 101, name: 'Rotmire' },
                              completed_count: 1,
                              display_order: 1,
                            },
                            {
                              encounter: { id: 103, name: 'Fallen-King Salhadaar' },
                              completed_count: 1,
                              display_order: 2,
                            },
                            {
                              encounter: { id: 102, name: 'Unknown Boss' },
                              completed_count: 0,
                              display_order: 3,
                            },
                          ],
                        },
                      },
                    ],
                  },
                ],
              },
            ],
          }).raids
        }
      />
    );

    expect(screen.getByRole('link', { name: /warcraft logs guide for rotmire/i })).toHaveAttribute(
      'href',
      'https://www.warcraftlogs.com/guide/rotmire'
    );
    expect(
      screen.getByRole('link', { name: /warcraft logs guide for fallen-king salhadaar/i })
    ).toHaveAttribute('href', 'https://www.warcraftlogs.com/guide/fallen-king-salhadaar');
    expect(
      screen.queryByRole('link', { name: /warcraft logs guide for unknown boss/i })
    ).not.toBeInTheDocument();
  });

  const midnight = parseRaidProgressionData({
    expansions: [
      {
        name: 'Midnight',
        instances: [
          {
            instance: { id: 900, name: 'Current Raid' },
            modes: ['normal', 'heroic'].map((type) => ({
              difficulty: { type },
              progress: {
                encounters: [
                  {
                    encounter: { id: 1, name: 'First Boss' },
                    completed_count: 3,
                    last_kill_timestamp: type === 'normal' ? 2_000 : 1_000,
                  },
                  {
                    encounter: { id: 2, name: 'Last Boss' },
                    completed_count: type === 'normal' ? 1 : 0,
                    last_kill_timestamp: type === 'normal' ? 1_000 : undefined,
                  },
                ],
              },
            })),
          },
        ],
      },
    ],
  }).raids;

  it('shows progress on the hardest difficulty and the best kill per boss', () => {
    render(<RaidProgressionGrid raids={midnight} />);

    expect(screen.getByText('1/2 Heroic')).toBeInTheDocument();
    expect(screen.getByRole('row', { name: /First Boss/ })).toHaveTextContent('Heroic6');
    expect(screen.getByRole('row', { name: /Last Boss/ })).toHaveTextContent('Normal1');
  });

  it('counts only kills since the reset in the weekly view', () => {
    render(<RaidProgressionGrid raids={midnight} viewMode="weekly" weekStart={1_500_000} />);

    expect(screen.getByText('1/2 Normal')).toBeInTheDocument();
    expect(screen.getByRole('row', { name: /First Boss/ })).toHaveTextContent('Normal1');
    expect(screen.getByRole('row', { name: /Last Boss/ })).toHaveTextContent('None0');
  });

  it('names the bosses left on the hardest difficulty', () => {
    expect(describeNextBosses(midnight)).toEqual([
      '1 Heroic boss left in Current Raid: Last Boss.',
    ]);
  });

  it('adds exact public Warcraft Logs parses to matching boss rows', () => {
    const warcraftLogs: WarcraftLogsData = {
      profile_url: 'https://www.warcraftlogs.com/character/us/aerie-peak/hero',
      name: 'Hero',
      realm: 'aerie-peak',
      region: 'us',
      reports: [],
      ranking: null,
      boss_rankings: [
        {
          encounter_id: 103,
          encounter_name: 'Fallen King Salhadaar',
          difficulty: 'heroic',
          rank_percent: 95.4,
          median_percent: 88.2,
          total_kills: 3,
          best_amount: 12345,
          metric: 'dps',
          spec: 'Arcane',
        },
      ],
    };

    render(
      <RaidProgressionGrid
        raids={
          parseRaidProgressionData({
            expansions: [
              {
                name: 'Current expansion',
                instances: [
                  {
                    name: 'Current Raid',
                    modes: [
                      {
                        difficulty: { type: 'heroic' },
                        progress: {
                          encounters: [
                            {
                              encounter: { id: 103, name: 'Fallen-King Salhadaar' },
                              completed_count: 1,
                              display_order: 1,
                            },
                            {
                              encounter: { id: 102, name: 'Unknown Boss' },
                              completed_count: 0,
                              display_order: 2,
                            },
                          ],
                        },
                      },
                    ],
                  },
                ],
              },
            ],
          }).raids
        }
        warcraftLogs={warcraftLogs}
      />
    );

    expect(screen.getByText('Best parse')).toBeInTheDocument();
    expect(screen.getByText('95.4%')).toBeInTheDocument();
    expect(screen.getByText('Median parse')).toBeInTheDocument();
    expect(screen.getByText('88.2%')).toBeInTheDocument();
    const parse = document.querySelector(
      '[aria-label="Warcraft Logs Heroic parses for Fallen King Salhadaar"]'
    );
    expect(parse).toHaveTextContent('3 public kills');
    expect(parse).toHaveTextContent('Best amount');
    expect(parse).toHaveTextContent('12.3k');
    expect(parse).toHaveTextContent('DPS');
    expect(parse).toHaveTextContent('Arcane');
    expect(
      document.querySelector('[aria-label="Warcraft Logs parses for Unknown Boss"]')
    ).not.toBeInTheDocument();
  });

  it('defaults to the boss difficulties the character has cleared and allows an all-difficulty view', () => {
    const warcraftLogs: WarcraftLogsData = {
      profile_url: 'https://www.warcraftlogs.com/character/us/aerie-peak/hero',
      name: 'Hero',
      realm: 'aerie-peak',
      region: 'us',
      reports: [],
      ranking: null,
      boss_rankings: [
        {
          encounter_id: 101,
          encounter_name: 'Rotmire',
          difficulty: 'normal',
          rank_percent: 92,
          median_percent: 80,
          total_kills: 4,
          best_amount: 10000,
          metric: 'dps',
          spec: 'Arcane',
        },
        {
          encounter_id: 101,
          encounter_name: 'Rotmire',
          difficulty: 'mythic',
          rank_percent: 75,
          median_percent: 68,
          total_kills: 2,
          best_amount: 9000,
          metric: 'dps',
          spec: 'Arcane',
        },
      ],
    };

    render(
      <RaidProgressionGrid
        raids={
          parseRaidProgressionData({
            expansions: [
              {
                name: 'Current expansion',
                instances: [
                  {
                    name: 'Current Raid',
                    modes: [
                      {
                        difficulty: { type: 'normal' },
                        progress: {
                          encounters: [
                            {
                              encounter: { id: 101, name: 'Rotmire' },
                              completed_count: 1,
                              display_order: 1,
                            },
                          ],
                        },
                      },
                    ],
                  },
                ],
              },
            ],
          }).raids
        }
        warcraftLogs={warcraftLogs}
      />
    );

    expect(screen.getByLabelText('Warcraft Logs Normal parses for Rotmire')).toBeInTheDocument();
    expect(
      screen.queryByLabelText('Warcraft Logs Mythic parses for Rotmire')
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'All difficulties' }));

    expect(screen.getByLabelText('Warcraft Logs Normal parses for Rotmire')).toBeInTheDocument();
    expect(screen.getByLabelText('Warcraft Logs Mythic parses for Rotmire')).toBeInTheDocument();
  });
});
