import type { MemberRole } from './types';

export const ROLE_ORDER: MemberRole[] = ['OWNER', 'EDITOR', 'VIEWER'];

export const ROLE_META: Record<
  MemberRole,
  { label: string; description: string; badgeClass: string }
> = {
  OWNER: {
    label: 'Owner',
    description: 'Full access, including adding, removing and re-roling workspace members.',
    badgeClass: 'border-ink-950 bg-ink-950 text-paper',
  },
  EDITOR: {
    label: 'Editor',
    description: 'Read access plus snapshot uploads, demo datasets and connector changes.',
    badgeClass: 'border-line-strong bg-mist text-ink-900',
  },
  VIEWER: {
    label: 'Viewer',
    description: 'Read-only access to snapshots, findings, drift, audit logs and evidence exports.',
    badgeClass: 'border-line bg-paper text-ink-500',
  },
};

/** Owners and editors can mutate workspace data (snapshots, demo data, connectors). */
export function canWrite(role: MemberRole | null | undefined): boolean {
  return role === 'OWNER' || role === 'EDITOR';
}

/** Only owners can add, re-role or remove workspace members. */
export function canManageMembers(role: MemberRole | null | undefined): boolean {
  return role === 'OWNER';
}

export function roleLabel(role: MemberRole | null | undefined): string {
  if (!role) return 'Viewer';
  return ROLE_META[role]?.label ?? role;
}
