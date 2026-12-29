import type { ReactElement } from 'react';
import { render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { useAuthStore } from '../lib/auth';
import { useShellStore } from '../lib/shell';
import type { MemberRole, User, Workspace } from '../lib/types';
import { makeWorkspace, ownerUser, viewerUser } from './fixtures';

export function authenticate(
  role: MemberRole = 'OWNER',
  user: User = role === 'VIEWER' ? viewerUser : ownerUser,
): { workspace: Workspace; user: User } {
  const workspace = makeWorkspace(role);
  useAuthStore.setState({
    status: 'authenticated',
    user,
    workspaces: [workspace],
    activeWorkspaceId: workspace.id,
    demoEnabled: false,
  });
  return { workspace, user };
}

export function resetShellStore(): void {
  useShellStore.setState({ selectedByWorkspace: {} });
}

export function createTestQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  });
}

export function renderWithProviders(
  ui: ReactElement,
  options: { route?: string } = {},
): ReturnType<typeof render> & { queryClient: QueryClient } {
  const queryClient = createTestQueryClient();
  const result = render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter
        initialEntries={[options.route ?? '/app']}
        future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      >
        {ui}
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { ...result, queryClient };
}
