import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { api } from '../lib/api';
import { TeamPage } from './TeamPage';
import { WORKSPACE_ID, members, ownerUser, viewerUser } from '../test/fixtures';
import { authenticate, renderWithProviders, resetShellStore } from '../test/testUtils';

describe('TeamPage', () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetShellStore();
    vi.spyOn(api, 'listSnapshots').mockResolvedValue([]);
    vi.spyOn(api, 'listMembers').mockResolvedValue(members);
    vi.spyOn(api, 'me').mockResolvedValue({
      user: ownerUser,
      workspaces: [{ id: WORKSPACE_ID, name: 'Audit Workspace', role: 'OWNER' }],
    });
  });

  it('renders read-only membership for viewers without management controls', async () => {
    authenticate('VIEWER', viewerUser);
    renderWithProviders(<TeamPage />, { route: '/app/team' });

    expect(screen.getByRole('heading', { name: 'Workspace team' })).toBeInTheDocument();
    expect(screen.getByText('Read-only membership')).toBeInTheDocument();
    expect(await screen.findByText('editor@example.com')).toBeInTheDocument();
    expect(screen.getByText('You')).toBeInTheDocument();
    expect(screen.getByText('Roles and capabilities')).toBeInTheDocument();
    expect(api.listMembers).toHaveBeenCalledWith(WORKSPACE_ID);

    expect(screen.queryByLabelText('Email address')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Remove / })).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: /Role for / })).not.toBeInTheDocument();
  });

  it('lets owners validate and submit new members with the selected role', async () => {
    const user = userEvent.setup();
    const addMember = vi.spyOn(api, 'addMember').mockResolvedValue({
      userId: 'user-new',
      email: 'new.person@example.com',
      displayName: 'New Person',
      role: 'EDITOR',
      joinedAt: '2026-06-20T09:00:00Z',
    });

    authenticate('OWNER', ownerUser);
    renderWithProviders(<TeamPage />, { route: '/app/team' });

    expect(await screen.findByText('editor@example.com')).toBeInTheDocument();
    expect(screen.queryByText('Read-only membership')).not.toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: `Role for ${ownerUser.email}` })).toBeInTheDocument();
    expect(
      screen.getByText(/This workspace currently has a single owner\./),
    ).toBeInTheDocument();

    const emailInput = screen.getByLabelText('Email address');
    const addButton = screen.getByRole('button', { name: 'Add member' });

    await user.click(addButton);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Enter the email address of a registered user.',
    );
    expect(addMember).not.toHaveBeenCalled();

    await user.type(emailInput, 'not-an-email');
    await user.click(addButton);
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a valid email address.');
    expect(addMember).not.toHaveBeenCalled();

    await user.clear(emailInput);
    await user.type(emailInput, 'new.person@example.com');
    await user.selectOptions(screen.getByLabelText('Role'), 'EDITOR');
    await user.click(addButton);

    await waitFor(() =>
      expect(addMember).toHaveBeenCalledWith(WORKSPACE_ID, {
        email: 'new.person@example.com',
        role: 'EDITOR',
      }),
    );
    expect(
      await screen.findByText(
        'new.person@example.com was added as editor (EDITOR).',
      ),
    ).toBeInTheDocument();
    expect(emailInput).toHaveValue('');
    expect(screen.getByLabelText('Role')).toHaveValue('VIEWER');
  });

  it('asks for confirmation before removing a member', async () => {
    const user = userEvent.setup();
    authenticate('OWNER', ownerUser);
    renderWithProviders(<TeamPage />, { route: '/app/team' });

    await screen.findByText('editor@example.com');
    await user.click(screen.getByRole('button', { name: 'Remove editor@example.com' }));
    expect(
      screen.getByRole('button', { name: 'Confirm removing editor@example.com' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel removing editor@example.com' }));
    expect(
      screen.queryByRole('button', { name: 'Confirm removing editor@example.com' }),
    ).not.toBeInTheDocument();
  });
});
