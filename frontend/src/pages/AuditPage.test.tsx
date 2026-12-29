import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { api } from '../lib/api';
import { AuditPage } from './AuditPage';
import { WORKSPACE_ID, auditEntries, viewerUser } from '../test/fixtures';
import { authenticate, renderWithProviders, resetShellStore } from '../test/testUtils';

describe('AuditPage', () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetShellStore();
    vi.spyOn(api, 'listSnapshots').mockResolvedValue([]);
    vi.spyOn(api, 'listAuditLogs').mockResolvedValue(auditEntries);
  });

  it('renders the audit ledger and refetches when the limit changes', async () => {
    const user = userEvent.setup();
    authenticate('VIEWER', viewerUser);
    renderWithProviders(<AuditPage />, { route: '/app/audit' });

    expect(screen.getByRole('heading', { name: 'Audit log' })).toBeInTheDocument();
    expect(await screen.findByText('Workspace Audit Workspace created')).toBeInTheDocument();
    expect(api.listAuditLogs).toHaveBeenCalledWith(WORKSPACE_ID, 50);

    expect(screen.getByRole('region', { name: 'Audit log entries' })).toBeInTheDocument();
    expect(screen.getByText('2 events')).toBeInTheDocument();
    expect(screen.getByText('append-only ledger · limit 50')).toBeInTheDocument();
    expect(screen.getByText('Workspace created')).toBeInTheDocument();
    expect(screen.getByText('Critical drift detected')).toBeInTheDocument();
    expect(screen.getByText('1 critical drift finding detected')).toBeInTheDocument();
    expect(screen.getByText('automated actor')).toBeInTheDocument();
    expect(screen.getAllByText('owner@example.com').length).toBeGreaterThan(0);
    expect(screen.getByText('snapshotId')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Audit log entries to show'), '100');

    await waitFor(() => expect(api.listAuditLogs).toHaveBeenCalledWith(WORKSPACE_ID, 100));
    expect(await screen.findByText('append-only ledger · limit 100')).toBeInTheDocument();
  });

  it('shows an empty state when no events exist', async () => {
    vi.spyOn(api, 'listAuditLogs').mockResolvedValue([]);
    authenticate('VIEWER', viewerUser);
    renderWithProviders(<AuditPage />, { route: '/app/audit' });

    expect(await screen.findByText('No audit events yet')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Audit log entries' })).not.toBeInTheDocument();
  });
});
