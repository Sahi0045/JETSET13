import React from 'react';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { HOME_FAQS, HomeFAQ, HowItWorks, MoreFromJetsetters, RewardsBand } from '../../frontend/src/Pages/Common/flights/HomeExtras.jsx';

const source = readFileSync(path.resolve(process.cwd(), 'frontend/src/Pages/Common/flights/HomeExtras.jsx'), 'utf8');

describe('the home page extra sections', () => {
  it('render their headings and links', () => {
    render(<MemoryRouter><HowItWorks /><RewardsBand /><MoreFromJetsetters /><HomeFAQ /></MemoryRouter>);
    expect(screen.getByRole('heading', { name: 'Three steps to your seat' })).toBeTruthy();
    expect(screen.getByRole('link', { name: /See membership plans/ }).getAttribute('href')).toBe('/membership');
    expect(screen.getByRole('link', { name: /Request a quote/ }).getAttribute('href')).toBe('/request');
    expect(screen.getAllByText('Coming soon')).toHaveLength(2);
    expect(screen.getAllByRole('group')).toHaveLength(HOME_FAQS.length);
  });

  it('promise nothing the site does not do', () => {
    expect(source).not.toMatch(/insurance|paypal|apple pay|seat selection|choose your seat|lowest|cheapest|best price|price match|no hidden fees|reviews?|rated|\d+\+? (customers|travellers)/i);
  });

  it('state the real coin rate and membership discount', () => {
    expect(source).toMatch(/Earn 1 coin for every \$1 you pay for flights/);
    expect(source).toMatch(/100 Jet Coins = \$1/);
    expect(source).toMatch(/5–10% off our service fee/);
  });
});
