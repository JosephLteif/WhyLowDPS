import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import GearItemRow from './GearItemRow';

it('looks for a missing icon elsewhere before it shows the question mark', () => {
  render(<GearItemRow icon="new_bracer" name="Shackles" nameColor="#fff" />);
  const seen = [];
  for (let i = 0; i < 4; i++) {
    const image = screen.getByAltText('Shackles');
    seen.push(new URL(image.getAttribute('src')!).host);
    fireEvent.error(image);
  }
  expect(seen).toEqual([
    'wow.zamimg.com',
    'render.worldofwarcraft.com',
    'www.raidbots.com',
    'wow.zamimg.com',
  ]);
  expect(screen.getByAltText('Shackles')).toHaveAttribute(
    'src',
    expect.stringContaining('questionmark')
  );
});
