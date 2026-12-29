import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { api } from '../lib/api';
import { EvidencePage } from './EvidencePage';
import {
  SNAPSHOT_ID,
  finding,
  makeEvidenceReport,
  snapshot,
  viewerUser,
} from '../test/fixtures';
import { authenticate, renderWithProviders, resetShellStore } from '../test/testUtils';

describe('EvidencePage', () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetShellStore();
    vi.spyOn(api, 'listSnapshots').mockResolvedValue([snapshot]);
    vi.spyOn(api, 'getEvidence').mockResolvedValue(makeEvidenceReport('VIEWER'));
    URL.createObjectURL = vi.fn(() => 'blob:evidence-test');
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  });

  it('renders the evidence document with findings, proof paths and blast radius', async () => {
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});
    const user = userEvent.setup();
    authenticate('VIEWER', viewerUser);
    renderWithProviders(<EvidencePage />, { route: '/app/evidence' });

    expect(screen.getByRole('heading', { name: 'Evidence pack' })).toBeInTheDocument();
    const document = await screen.findByRole('article', { name: 'Evidence document' });
    expect(api.getEvidence).toHaveBeenCalledWith(SNAPSHOT_ID);
    expect(within(document).getByRole('heading', { name: snapshot.label })).toBeInTheDocument();
    expect(within(document).getByText('Every finding with its proof')).toBeInTheDocument();
    expect(within(document).getByText(finding.title)).toBeInTheDocument();
    expect(within(document).getByText(finding.description)).toBeInTheDocument();
    expect(
      within(document).getByText(
        (_, element) =>
          element?.tagName === 'SPAN' &&
          element.textContent === 'user:alice (Alice) -[ASSUMES]-> role:admin (Admin)',
      ),
    ).toBeInTheDocument();

    expect(
      within(document).getByRole('heading', { name: 'Reachability by identity' }),
    ).toBeInTheDocument();
    const table = within(document).getByRole('table');
    expect(within(table).getByText('Alice')).toBeInTheDocument();
    expect(within(table).getByText('user:alice')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Print view' }));
    expect(printSpy).toHaveBeenCalledTimes(1);
  });

  it('downloads the evidence CSV and reports exported row counts', async () => {
    const user = userEvent.setup();
    const exportCsv = vi.spyOn(api, 'exportEvidenceCsv').mockResolvedValue({
      fileName: 'evidence-pack.csv',
      blob: new Blob(['finding_key,title\n']),
    });
    authenticate('VIEWER', viewerUser);
    renderWithProviders(<EvidencePage />, { route: '/app/evidence' });

    await screen.findByRole('article', { name: 'Evidence document' });
    expect(api.getEvidence).toHaveBeenCalledWith(SNAPSHOT_ID);

    await user.click(screen.getByRole('button', { name: 'Download CSV' }));

    await waitFor(() => expect(exportCsv).toHaveBeenCalledWith(SNAPSHOT_ID));
    expect(await screen.findByText('Evidence CSV downloaded — evidence-pack.csv')).toBeInTheDocument();
    expect(screen.getByText(/Exported 1 finding row with full proof paths/)).toBeInTheDocument();
    expect(URL.createObjectURL).toHaveBeenCalled();
    expect(HTMLAnchorElement.prototype.click).toHaveBeenCalled();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:evidence-test');
  });

  it('shows an error notice when the CSV export fails', async () => {
    const user = userEvent.setup();
    vi.spyOn(api, 'exportEvidenceCsv').mockRejectedValue(new Error('CSV export failed'));
    authenticate('VIEWER', viewerUser);
    renderWithProviders(<EvidencePage />, { route: '/app/evidence' });

    await screen.findByRole('article', { name: 'Evidence document' });
    await user.click(screen.getByRole('button', { name: 'Download CSV' }));

    expect(await screen.findByText('Could not export evidence CSV')).toBeInTheDocument();
    expect(screen.getByText('CSV export failed')).toBeInTheDocument();
    expect(screen.queryByText(/Evidence CSV downloaded/)).not.toBeInTheDocument();
  });

  it('explains the snapshot prerequisite based on write access', async () => {
    vi.spyOn(api, 'listSnapshots').mockResolvedValue([]);
    authenticate('VIEWER', viewerUser);
    renderWithProviders(<EvidencePage />, { route: '/app/evidence' });

    expect(await screen.findByText('Evidence pack needs a snapshot')).toBeInTheDocument();
    expect(
      screen.getByText(/An owner or editor can add one by uploading an export/),
    ).toBeInTheDocument();
  });
});
