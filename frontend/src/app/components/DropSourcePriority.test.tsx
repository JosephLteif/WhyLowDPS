import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ResultItem, TopGearResult } from '../lib/types';
import DropSourcePriority from './DropSourcePriority';

function item(overrides: Partial<ResultItem>): ResultItem {
  return {
    item_id: 1,
    name: 'Item',
    slot: 'head',
    is_kept: false,
    source_type: 'raid',
    instance_name: 'Test Raid',
    encounter: 'Boss One',
    ...overrides,
  } as ResultItem;
}

function result(delta: number, items: ResultItem[]): TopGearResult {
  return { name: `Result ${delta}`, dps: 1000 + delta, delta, items };
}

describe('DropSourcePriority', () => {
  it('selects a source and exposes a reset action', () => {
    const onSelectSource = vi.fn();
    render(
      <DropSourcePriority
        results={[
          result(500, [item({ item_id: 101, name: 'Raid Helm' })]),
          result(400, [
            item({
              item_id: 201,
              source_type: 'dungeon',
              instance_name: 'Test Dungeon',
              encounter: 'Dungeon Boss',
            }),
          ]),
        ]}
        onSelectSource={onSelectSource}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Show only Boss One raid boss items' }));
    expect(onSelectSource).toHaveBeenCalledWith('raid:boss one');
  });

  it('marks the selected source and clears it from the banner', () => {
    const onSelectSource = vi.fn();
    render(
      <DropSourcePriority
        results={[result(500, [item({ item_id: 101, name: 'Raid Helm' })])]}
        selectedSourceKey="raid:boss one"
        onSelectSource={onSelectSource}
      />
    );

    expect(
      screen.getByText(
        (_, element) =>
          element?.textContent?.replace(/\s+/g, ' ').trim() === 'Showing Boss One only'
      )
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Show all sources' })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Show only Boss One raid boss items' })
    ).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'Show all sources' }));
    expect(onSelectSource).toHaveBeenCalledWith(null);
  });

  const drops = (encounter: string, firstId: number, deltas: number[]) =>
    deltas.map((delta, index) =>
      result(delta, [item({ item_id: firstId + index, encounter, name: `${encounter} item` })])
    );
  const bosses = [
    ...drops('Boss A', 100, [1000, -1, -2, -3]),
    ...drops('Boss B', 200, [250, 250, 250, 250]),
  ];
  const cards = () =>
    screen
      .getAllByRole('button', { name: /^Show only/ })
      .map((card) => card.getAttribute('aria-label'));

  it('says where to go first and why the best drop is from another boss', () => {
    render(<DropSourcePriority results={bosses} onSelectSource={vi.fn()} />);
    expect(
      screen.getByText('Go to Boss B first: +250 on average, 4 in 4 chance of an upgrade.')
    ).toBeInTheDocument();
    expect(screen.getByText(/^The best drop above is from Boss A/)).toBeInTheDocument();
    expect(screen.getAllByText('Based on simmed items only')).toHaveLength(2);
    expect(document.body).not.toHaveTextContent('DPS');
  });

  it('sorts the cards but keeps the advice', () => {
    render(<DropSourcePriority results={bosses} onSelectSource={vi.fn()} />);
    expect(cards()[0]).toContain('Boss B');
    fireEvent.click(screen.getByRole('button', { name: 'Best drop' }));
    expect(cards()[0]).toContain('Boss A');
    expect(screen.getByRole('button', { name: 'Best drop' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.getByText(/^Go to Boss B first/)).toBeInTheDocument();
  });

  it('shows how many items were not simmed', () => {
    const pool = [100, 101, 102].map((id) => ({
      item_id: id,
      ilevels: [],
      source_type: 'raid',
      encounter: 'Boss One',
      encounter_id: 0,
      instance_name: 'Test Raid',
      instance_id: 0,
    }));
    render(
      <DropSourcePriority
        results={[result(300, [item({ item_id: 100 })])]}
        context={{ pool }}
        onSelectSource={vi.fn()}
      />
    );
    expect(screen.getByText('2 not simmed, counted as no gain')).toBeInTheDocument();
    expect(screen.getByText('1 in 3 chance of an upgrade')).toBeInTheDocument();
    expect(screen.queryByText('Based on simmed items only')).not.toBeInTheDocument();
  });

  it('shows only the best item when the player picks it', () => {
    render(
      <DropSourcePriority
        results={[
          result(500, [item({ source_type: 'professionEpic', instance_name: 'Epic Crafting' })]),
        ]}
        onSelectSource={vi.fn()}
      />
    );
    expect(
      screen.getByText('Start with Epic Crafting: its best item gains +500.')
    ).toBeInTheDocument();
    expect(screen.getByText('You choose the item')).toBeInTheDocument();
    expect(screen.queryByText(/on average|chance of an upgrade/)).not.toBeInTheDocument();
  });

  it('says so when nothing is an upgrade', () => {
    render(<DropSourcePriority results={drops('Boss A', 1, [-5, -6])} onSelectSource={vi.fn()} />);
    expect(screen.getByText(/^No source stands out/)).toBeInTheDocument();
  });
});
