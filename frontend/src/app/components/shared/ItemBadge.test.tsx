import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import ItemBadge from './ItemBadge';

describe('ItemBadge', () => {
  it('looks for the picture elsewhere instead of hiding it', () => {
    const { container } = render(<ItemBadge text="Arcanoweave Lining" icon="violet_cloth" />);
    const src = () => container.querySelector('img')?.getAttribute('src') ?? '';
    const seen = [src()];
    for (let i = 0; i < 3; i += 1) {
      fireEvent.error(container.querySelector('img')!);
      seen.push(src());
    }
    expect(seen[0]).toContain('zamimg.com');
    expect(seen[2]).toBe('https://www.raidbots.com/static/images/icons/56/violet_cloth.png');
    expect(seen[3]).toContain('inv_misc_questionmark');
  });

  it('has no picture when there is no icon', () => {
    const { container } = render(<ItemBadge text="Leech" />);
    expect(container.querySelector('img')).toBeNull();
  });
});
