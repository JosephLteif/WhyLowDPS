import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import WowheadHover from './WowheadHover';

it('is a real Wowhead link, which the tooltip script needs', () => {
  render(
    <WowheadHover id={7} data="ilvl=300">
      Flask
    </WowheadHover>
  );
  const link = screen.getByRole('link', { name: 'Flask' });
  expect(link).toHaveAttribute('href', 'https://www.wowhead.com/item=7');
  expect(link).toHaveAttribute('data-wowhead', 'item=7&ilvl=300');
});

it('still clicks the button and ticks the checkbox around it, once', async () => {
  const user = userEvent.setup();
  const onClick = vi.fn();
  const onChange = vi.fn();
  render(
    <>
      <button onClick={onClick}>
        <WowheadHover id={7}>Flask</WowheadHover>
      </button>
      <label>
        <input type="checkbox" onChange={(event) => onChange(event.target.checked)} />
        <WowheadHover kind="spell" id={8}>
          Skyfury
        </WowheadHover>
      </label>
    </>
  );
  await user.click(screen.getByText('Flask'));
  expect(onClick).toHaveBeenCalledOnce();
  expect(screen.getByRole('button')).toHaveFocus();
  await user.click(screen.getByText('Skyfury'));
  expect(onChange.mock.calls).toEqual([[true]]);
  expect(screen.getByRole('checkbox')).toHaveFocus();
  await user.keyboard(' ');
  expect(onChange).toHaveBeenLastCalledWith(false);
});

it('is plain text without an item', () => {
  render(<WowheadHover>Food</WowheadHover>);
  expect(screen.queryByRole('link')).not.toBeInTheDocument();
  expect(screen.getByText('Food')).toBeInTheDocument();
});
