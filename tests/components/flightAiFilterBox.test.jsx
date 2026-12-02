import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The AI filter box on the results page: a sentence in, the filters it asks
 * for handed to the page, and a plain message whenever it cannot help.
 */

vi.mock('../../frontend/src/Pages/Common/flights/aiFilters.js', async (importOriginal) => ({
  ...(await importOriginal()),
  readAiFilters: vi.fn(),
}));

const { readAiFilters, AI_FAILURE_COPY, AI_RATE_LIMIT_COPY } = await import('../../frontend/src/Pages/Common/flights/aiFilters.js');
const { default: FlightAiFilterBox } = await import('../../frontend/src/Pages/Common/flights/FlightAiFilterBox.jsx');

const context = { currency: 'USD', airlines: ['IndiGo'], departDate: '2026-12-17', today: '2026-12-02' };
const reply = (extra = {}) => ({ filters: {}, sort: null, notes: [], newSearch: null, ...extra });

const setup = () => {
  const onApply = vi.fn();
  const onSearchDate = vi.fn();
  render(<FlightAiFilterBox context={context} onApply={onApply} onSearchDate={onSearchDate} />);
  const input = screen.getByRole('textbox', { name: /describe the flight you want/i });
  const apply = screen.getByRole('button', { name: 'Apply' });
  return { onApply, onSearchDate, input, apply };
};

beforeEach(() => {
  readAiFilters.mockReset();
});

describe('FlightAiFilterBox', () => {
  it('applies what the AI understood', async () => {
    const answer = reply({ filters: { stops: [0] } });
    readAiFilters.mockResolvedValue(answer);
    const { onApply, input, apply } = setup();

    fireEvent.change(input, { target: { value: 'nonstop under $600' } });
    fireEvent.click(apply);

    await waitFor(() => expect(onApply).toHaveBeenCalledWith(answer));
    expect(readAiFilters).toHaveBeenCalledWith('nonstop under $600', context);
  });

  it('applies on Enter too', async () => {
    readAiFilters.mockResolvedValue(reply({ sort: 'price' }));
    const { onApply, input } = setup();

    fireEvent.change(input, { target: { value: 'cheapest' } });
    fireEvent.submit(input.closest('form'));

    await waitFor(() => expect(onApply).toHaveBeenCalled());
  });

  it('shows the notes', async () => {
    readAiFilters.mockResolvedValue(reply({ notes: ['No Emirates flights in these results.'] }));
    const { input, apply } = setup();

    fireEvent.change(input, { target: { value: 'Emirates only' } });
    fireEvent.click(apply);

    expect(await screen.findByText('No Emirates flights in these results.')).toBeTruthy();
  });

  it('shows the failure copy and changes nothing when the request fails', async () => {
    readAiFilters.mockRejectedValue(new Error(AI_FAILURE_COPY));
    const { onApply, input, apply } = setup();

    fireEvent.change(input, { target: { value: 'nonstop' } });
    fireEvent.click(apply);

    expect(await screen.findByText(AI_FAILURE_COPY)).toBeTruthy();
    expect(onApply).not.toHaveBeenCalled();
  });

  it('shows the failure copy when nothing was understood', async () => {
    readAiFilters.mockResolvedValue(reply());
    const { onApply, input, apply } = setup();

    fireEvent.change(input, { target: { value: 'hello there' } });
    fireEvent.click(apply);

    expect(await screen.findByText(AI_FAILURE_COPY)).toBeTruthy();
    expect(onApply).not.toHaveBeenCalled();
  });

  it('says to wait when there are too many requests', async () => {
    readAiFilters.mockRejectedValue(new Error(AI_RATE_LIMIT_COPY));
    const { input, apply } = setup();

    fireEvent.change(input, { target: { value: 'nonstop' } });
    fireEvent.click(apply);

    expect(await screen.findByText(AI_RATE_LIMIT_COPY)).toBeTruthy();
  });

  it('offers a search for a new date', async () => {
    readAiFilters.mockResolvedValue(reply({ newSearch: { departDate: '2026-12-18' } }));
    const { onSearchDate, input, apply } = setup();

    fireEvent.change(input, { target: { value: 'same flight on Friday' } });
    fireEvent.click(apply);

    fireEvent.click(await screen.findByRole('button', { name: 'Search again for Fri, 18 Dec' }));
    expect(onSearchDate).toHaveBeenCalledWith('2026-12-18');
  });

  it('points at the search bar for a new date when it cannot search again', async () => {
    readAiFilters.mockResolvedValue(reply({ newSearch: { departDate: '2026-12-18' } }));
    render(<FlightAiFilterBox context={context} onApply={vi.fn()} />);

    fireEvent.change(screen.getByRole('textbox', { name: /describe the flight you want/i }), { target: { value: 'on Friday' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));

    expect(await screen.findByText('To change the date, change the search above.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /search again/i })).toBeNull();
  });

  it('keeps Apply off with no text, and takes at most 300 characters', () => {
    const { input, apply } = setup();

    expect(apply.disabled).toBe(true);
    fireEvent.change(input, { target: { value: '   ' } });
    expect(apply.disabled).toBe(true);
    expect(input.maxLength).toBe(300);
  });
});
