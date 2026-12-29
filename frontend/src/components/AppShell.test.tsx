import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { api } from '../lib/api';
import { AppShell } from './AppShell';
import { authenticate, renderWithProviders, resetShellStore } from '../test/testUtils';

function renderShell(role: 'OWNER' | 'VIEWER') {
  authenticate(role);
  return renderWithProviders(
    <Routes>
      <Route element={<AppShell />}>
        <Route path="/app" element={<h2>Overview content</h2>} />
        <Route path="/app/team" element={<h2>Team content</h2>} />
      </Route>
    </Routes>,
    { route: '/app/team' },
  );
}

describe('AppShell', () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetShellStore();
    vi.spyOn(api, 'listSnapshots').mockResolvedValue([]);
    vi.spyOn(api, 'getAnalysis').mockRejectedValue(new Error('should not be called without snapshots'));
  });

  it('renders workspace navigation and upload actions for owners', async () => {
    renderShell('OWNER');

    expect(await screen.findByRole('heading', { name: 'Team content' })).toBeInTheDocument();
    expect(screen.getAllByText('Audit Workspace').length).toBeGreaterThan(0);
    expect(screen.getByText('OWNER')).toBeInTheDocument();
    expect(screen.getByText('Olivia Owner')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Upload a snapshot' })).toHaveAttribute(
      'href',
      '/app/snapshots#upload',
    );

    const nav = screen.getByRole('navigation', { name: 'Primary' });
    for (const [label, href] of [
      ['Overview', '/app'],
      ['Graph explorer', '/app/graph'],
      ['Findings', '/app/findings'],
      ['Snapshot drift', '/app/drift'],
      ['Snapshots', '/app/snapshots'],
      ['Connectors', '/app/connectors'],
      ['Evidence pack', '/app/evidence'],
      ['Audit log', '/app/audit'],
      ['Team', '/app/team'],
    ]) {
      expect(within(nav).getByRole('link', { name: label })).toHaveAttribute('href', href);
    }
  });

  it('hides write-only upload actions from viewers', async () => {
    renderShell('VIEWER');

    expect(await screen.findByRole('heading', { name: 'Team content' })).toBeInTheDocument();
    expect(screen.getByText('VIEWER')).toBeInTheDocument();
    expect(screen.getByText('Victor Viewer')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Upload a snapshot' })).not.toBeInTheDocument();
    expect(screen.getByText('No snapshots yet')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Primary' })).toBeInTheDocument();
  });
});
