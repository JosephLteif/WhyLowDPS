import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import SetupBar from './SetupBar';
import SetupSection from './SetupSection';

const fight = (
  <SetupSection
    title="Fight"
    summary="Patchwerk, 5:00, 1 boss"
    actions={<button type="button">Apply defaults</button>}
    dataTour="fight-setup"
  >
    <input aria-label="Fight length" defaultValue="300" />
  </SetupSection>
);
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

describe('SetupSection', () => {
  it('shows one line until it is edited, and keeps what was entered', () => {
    render(fight);

    expect(screen.getByText('Patchwerk, 5:00, 1 boss')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Apply defaults' })).not.toBeInTheDocument();

    click('Edit fight');
    const input = screen.getByRole('textbox', { name: 'Fight length' });
    fireEvent.change(input, { target: { value: '240' } });
    expect(screen.getByRole('button', { name: 'Apply defaults' })).toBeInTheDocument();

    click('Done editing fight');
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    click('Edit fight');
    expect(screen.getByRole('textbox', { name: 'Fight length' })).toHaveValue('240');
  });

  it('opens one tile at a time in a bar, and keeps what was entered', () => {
    render(
      <SetupBar header={null}>
        {fight}
        <SetupSection title="Rotation" summary="Best rotation">
          <p>Rotation choices</p>
        </SetupSection>
      </SetupBar>
    );
    // Closed content is not loaded, so heavy parts such as the talent tree cost nothing.
    expect(screen.queryByLabelText('Fight length')).not.toBeInTheDocument();

    click(/^Fight/);
    expect(screen.getByRole('button', { name: /^Fight/ })).toHaveAttribute('aria-expanded', 'true');
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '240' } });

    click(/^Rotation/);
    expect(screen.getByText('Rotation choices')).toBeVisible();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();

    click(/^Fight/);
    expect(screen.getByRole('textbox')).toHaveValue('240');
    click(/^Fight/);
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });
});
