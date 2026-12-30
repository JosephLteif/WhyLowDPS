import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import InstanceImage from './InstanceImage';

const src = () => document.querySelector('img')?.getAttribute('src');

describe('InstanceImage', () => {
  it('does not ask again for an address that failed while another one worked', () => {
    const sources = ['https://a.test/missing.jpg', 'https://a.test/works.jpg'];
    const first = render(<InstanceImage sources={sources} />);
    expect(src()).toBe(sources[0]);
    fireEvent.error(document.querySelector('img')!);
    expect(src()).toBe(sources[1]);
    fireEvent.load(document.querySelector('img')!);
    first.unmount();

    render(<InstanceImage sources={sources} />);
    expect(src()).toBe(sources[1]);
  });

  it('tries again on the next visit when nothing loaded, as after a lost connection', () => {
    const sources = ['https://b.test/only.jpg'];
    const first = render(<InstanceImage sources={sources} fallback={<p>No picture</p>} />);
    fireEvent.error(document.querySelector('img')!);
    expect(screen.getByText('No picture')).toBeInTheDocument();
    first.unmount();

    render(<InstanceImage sources={sources} />);
    expect(src()).toBe(sources[0]);
  });
});
