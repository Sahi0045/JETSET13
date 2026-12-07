import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../../frontend/src/contexts/SupabaseAuthContext', () => ({
  useSupabaseAuth: () => ({ user: null, isAuthenticated: false, signOut: vi.fn() }),
}));
vi.mock('../../frontend/src/Components/CurrencySelector', () => ({ default: () => null }));
vi.mock('../../frontend/src/Components/Breadcrumbs', () => ({ default: () => null }));

import Navbar from '../../frontend/src/Pages/Common/Navbar';

describe('Navbar phone login button', () => {
  it('says "Log in" in words and shows a person icon, not the arrow-into-door icon', () => {
    const { container } = render(
      <MemoryRouter>
        <Navbar />
      </MemoryRouter>
    );

    const button = container.querySelector('.mobile-profile-icon');
    expect(button).not.toBeNull();
    expect(button.textContent.trim()).toBe('Log in');
    expect(screen.getByRole('button', { name: 'Log in' })).toBe(button);
    expect(button.querySelector('circle')).not.toBeNull();
    expect(button.querySelector('polyline')).toBeNull();
  });
});
