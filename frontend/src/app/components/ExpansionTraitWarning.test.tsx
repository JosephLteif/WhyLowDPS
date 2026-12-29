import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import ExpansionTraitWarning from './ExpansionTraitWarning';

describe('ExpansionTraitWarning', () => {
  it.each([
    ['removed', 'This sim ran without Test Folio'],
    ['unknown_choices', 'Some Test Folio choices were left out'],
    ['unsupported_choices', 'Some Test Folio choices were left out'],
    ['unsupported_by_simc', 'This sim ran without Test Folio'],
  ])('explains %s', (kind, title) => {
    render(
      <ExpansionTraitWarning warning={{ kind, name: 'Test Folio', skipped_comparisons: 2 }} />
    );
    expect(screen.getByRole('alert')).toHaveTextContent(title);
    expect(screen.getByText(/2 combinations could not be compared/)).toBeInTheDocument();
  });

  it('shows nothing for old results or a warning it does not know', () => {
    const { container } = render(
      <>
        <ExpansionTraitWarning />
        <ExpansionTraitWarning warning="x" />
        <ExpansionTraitWarning warning={{ kind: 'later' }} />
      </>
    );
    expect(container).toBeEmptyDOMElement();
  });
});
