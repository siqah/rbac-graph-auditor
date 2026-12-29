import { describe, expect, it } from 'vitest';
import { ROLE_META, ROLE_ORDER, canManageMembers, canWrite, roleLabel } from './permissions';
import type { MemberRole } from './types';

describe('workspace permissions', () => {
  it('allows writes for owners and editors only', () => {
    expect(canWrite('OWNER')).toBe(true);
    expect(canWrite('EDITOR')).toBe(true);
    expect(canWrite('VIEWER')).toBe(false);
    expect(canWrite(null)).toBe(false);
    expect(canWrite(undefined)).toBe(false);
  });

  it('limits member management to owners', () => {
    expect(canManageMembers('OWNER')).toBe(true);
    expect(canManageMembers('EDITOR')).toBe(false);
    expect(canManageMembers('VIEWER')).toBe(false);
    expect(canManageMembers(null)).toBe(false);
    expect(canManageMembers(undefined)).toBe(false);
  });

  it('exposes labels and fallbacks for every role', () => {
    expect(ROLE_ORDER).toEqual(['OWNER', 'EDITOR', 'VIEWER']);
    for (const role of ROLE_ORDER) {
      expect(ROLE_META[role].label).toBe(roleLabel(role));
      expect(ROLE_META[role].description).not.toBe('');
      expect(ROLE_META[role].badgeClass).not.toBe('');
    }
    expect(roleLabel(null)).toBe('Viewer');
    expect(roleLabel(undefined)).toBe('Viewer');
    expect(roleLabel('AUDITOR' as MemberRole)).toBe('AUDITOR');
  });
});
