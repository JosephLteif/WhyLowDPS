import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import SetupBar from './shared/SetupBar';
import TalentPicker from './TalentPicker';

const context = vi.hoisted(() => ({
  simcInput: 'monk="A"\nspec=windwalker\ntalents=AAAA\n# Saved Loadout: Raid\n# talents=BBBB\n',
  selectedTalent: '',
  setSelectedTalent: vi.fn(),
  talentBuilds: [],
  setTalentBuilds: vi.fn(),
}));
vi.mock('./SimContext', () => ({ useSimContext: () => context }));
vi.mock('../lib/useTalentTree', () => ({ useTalentTree: () => null }));
vi.mock('./TalentTree', () => ({
  default: ({ talentString }: { talentString: string }) => <p>Tree {talentString}</p>,
}));

it('names the build in the tile, and loads the tree only when opened', () => {
  render(
    <SetupBar header={null}>
      <TalentPicker />
    </SetupBar>
  );
  const tile = screen.getByRole('button', { name: /^Talents/ });
  expect(tile).toHaveTextContent('(equipped)');
  expect(screen.queryByText(/^Tree/)).not.toBeInTheDocument();

  fireEvent.click(tile);
  expect(screen.getByText('Tree AAAA')).toBeInTheDocument();

  fireEvent.change(screen.getByRole('combobox', { name: 'Talent build' }), {
    target: { value: '1' },
  });
  expect(screen.getByText('Tree BBBB')).toBeInTheDocument();
  expect(tile).toHaveTextContent('Raid');
  expect(tile).not.toHaveTextContent('(equipped)');
});
