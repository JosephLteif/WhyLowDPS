import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import SetupSection from './SetupSection';

function Harness() {
  const [open, setOpen] = useState(false);
  return (
    <SetupSection
      title="Fight"
      summary="Patchwerk, 5:00, 1 boss"
      open={open}
      onToggle={() => setOpen((value) => !value)}
      actions={<button type="button">Apply defaults</button>}
      dataTour="fight-setup"
    >
      <input aria-label="Fight length" defaultValue="300" />
    </SetupSection>
  );
}

describe('SetupSection', () => {
  it('shows one line until it is edited, and keeps what was entered', () => {
    render(<Harness />);

    expect(screen.getByText('Patchwerk, 5:00, 1 boss')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Apply defaults' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Edit fight' }));
    const input = screen.getByRole('textbox', { name: 'Fight length' });
    fireEvent.change(input, { target: { value: '240' } });
    expect(screen.getByRole('button', { name: 'Apply defaults' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Done editing fight' }));
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Edit fight' }));
    expect(screen.getByRole('textbox', { name: 'Fight length' })).toHaveValue('240');
  });
});
