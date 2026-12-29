import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Button,
  EmptyState,
  ErrorBlock,
  LoadingBlock,
  Notice,
  PageHeader,
  TextInput,
  buttonClass,
  selectClass,
} from '../components/ui';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { ROLE_META, ROLE_ORDER, canManageMembers, roleLabel } from '../lib/permissions';
import { useShell } from '../lib/shell';
import type { Member, MemberRole } from '../lib/types';
import { cn, errorMessage, formatDate, initials, pluralize } from '../lib/utils';

const EMPTY_MEMBERS: Member[] = [];

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function TeamPage() {
  const { user, refreshSession } = useAuth();
  const { workspace } = useShell();
  const queryClient = useQueryClient();

  const canManage = canManageMembers(workspace.role);

  const [email, setEmail] = useState('');
  const [addRole, setAddRole] = useState<MemberRole>('VIEWER');
  const [addError, setAddError] = useState<string | null>(null);
  const [addedMessage, setAddedMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<{ title: string; message: string } | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);

  useEffect(() => {
    setEmail('');
    setAddRole('VIEWER');
    setAddError(null);
    setAddedMessage(null);
    setActionError(null);
    setConfirmRemoveId(null);
  }, [workspace.id]);

  const membersQuery = useQuery({
    queryKey: ['members', workspace.id],
    queryFn: () => api.listMembers(workspace.id),
  });
  const members = membersQuery.data ?? EMPTY_MEMBERS;
  const ownerCount = members.filter((member) => member.role === 'OWNER').length;

  const refreshRelated = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['members', workspace.id] }),
      queryClient.invalidateQueries({ queryKey: ['audit', workspace.id] }),
      refreshSession(),
    ]);
  };

  const addMutation = useMutation({
    mutationFn: (input: { email: string; role: MemberRole }) => api.addMember(workspace.id, input),
    onMutate: () => {
      setAddError(null);
      setAddedMessage(null);
      setActionError(null);
    },
    onSuccess: async (member) => {
      setAddedMessage(`${member.email} was added as ${roleLabel(member.role).toLowerCase()} (${member.role}).`);
      setEmail('');
      setAddRole('VIEWER');
      await refreshRelated();
    },
    onError: (error) => {
      setAddError(errorMessage(error));
    },
  });

  const roleMutation = useMutation({
    mutationFn: (input: { userId: string; role: MemberRole }) =>
      api.updateMemberRole(workspace.id, input.userId, input.role),
    onMutate: () => {
      setActionError(null);
      setConfirmRemoveId(null);
      setAddedMessage(null);
    },
    onSuccess: async () => {
      await refreshRelated();
    },
    onError: (error, variables) => {
      const member = members.find((item) => item.userId === variables.userId);
      setActionError({
        title: `Could not change ${member ? member.email : 'the member'}'s role`,
        message: errorMessage(error),
      });
    },
  });

  const removeMutation = useMutation({
    mutationFn: (member: Member) => api.removeMember(workspace.id, member.userId),
    onMutate: () => {
      setActionError(null);
      setAddedMessage(null);
    },
    onSuccess: async () => {
      setConfirmRemoveId(null);
      await refreshRelated();
    },
    onError: (error, member) => {
      setConfirmRemoveId(null);
      setActionError({
        title: `Could not remove ${member.email}`,
        message: errorMessage(error),
      });
    },
  });

  const handleAdd = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = email.trim();
    if (!trimmed) {
      setAddError('Enter the email address of a registered user.');
      return;
    }
    if (!EMAIL_PATTERN.test(trimmed)) {
      setAddError('Enter a valid email address.');
      return;
    }
    setAddError(null);
    addMutation.mutate({ email: trimmed, role: addRole });
  };

  const handleRoleChange = (member: Member, nextRole: MemberRole) => {
    if (nextRole === member.role) return;
    setActionError(null);
    setAddedMessage(null);
    roleMutation.mutate({ userId: member.userId, role: nextRole });
  };

  const rolesPanel = (
    <section className="panel p-5 sm:p-6">
      <div className="border-b border-line pb-4">
        <div className="eyebrow">Access model</div>
        <h2 className="mt-1.5 text-[15px] font-semibold tracking-[-0.015em] text-ink-950">
          Roles and capabilities
        </h2>
        <p className="mt-1 text-[12.5px] leading-relaxed text-ink-500">
          Three fixed roles separate reading, writing and member management. A workspace must keep at least one
          owner.
        </p>
      </div>
      <div className="mt-2 divide-y divide-line">
        {ROLE_ORDER.map((role) => {
          const meta = ROLE_META[role];
          return (
            <div
              key={role}
              className="grid gap-1.5 py-3 sm:grid-cols-[84px_minmax(0,1fr)] sm:items-baseline sm:gap-4"
            >
              <span
                className={cn(
                  'w-fit border px-1.5 py-0.5 font-mono text-[9px] font-medium uppercase tracking-[0.1em]',
                  meta.badgeClass,
                )}
              >
                {role}
              </span>
              <div className="min-w-0">
                <div className="text-[13px] font-medium text-ink-950">{meta.label}</div>
                <p className="mt-0.5 text-[12px] leading-relaxed text-ink-500">{meta.description}</p>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={`Team · ${workspace.name}`}
        title="Workspace team"
        description="Everyone listed here can open this workspace and review its snapshots, findings, drift and evidence. Owners control who belongs and which role they hold."
        actions={
          <Link to="/app/audit" className={buttonClass('secondary', 'sm')}>
            Audit log
          </Link>
        }
      />

      {!canManage ? (
        <Notice tone="info" title="Read-only membership">
          Only workspace owners can add, remove or change member roles. You can review the current team and what
          each role allows on this page.
        </Notice>
      ) : null}

      <section className="panel p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-ink-950">Workspace members</h2>
            <p className="mt-1 text-[12.5px] leading-relaxed text-ink-500">
              Membership changes take effect immediately and are recorded in the workspace audit log.
            </p>
          </div>
          <span className="rounded-sm border border-line bg-canvas px-2.5 py-1 font-mono text-[10.5px] text-ink-700">
            {pluralize(members.length, 'member')}
          </span>
        </div>

        {actionError ? (
          <Notice
            tone="error"
            className="mt-4"
            title={actionError.title}
            action={
              <button
                type="button"
                onClick={() => setActionError(null)}
                className="rounded-sm px-1.5 py-0.5 font-mono text-[11px] text-ink-400 transition-colors hover:bg-mist hover:text-ink-800"
                aria-label="Dismiss team error"
              >
                ×
              </button>
            }
          >
            {actionError.message}
          </Notice>
        ) : null}

        {membersQuery.isLoading ? (
          <LoadingBlock label="Loading workspace members…" className="mt-5" />
        ) : membersQuery.isError ? (
          <ErrorBlock
            className="mt-5"
            title="Could not load workspace members"
            message={errorMessage(membersQuery.error)}
            onRetry={() => void membersQuery.refetch()}
          />
        ) : members.length === 0 ? (
          <EmptyState
            title="No members found"
            description="This workspace has no listed members yet."
            className="mt-5 border-0 bg-transparent py-8"
          />
        ) : (
          <div className="mt-5">
            <div
              className={cn(
                'hidden gap-3 border-b border-line px-1 pb-2 font-mono text-[9.5px] uppercase tracking-[0.16em] text-ink-400 md:grid',
                canManage
                  ? 'md:grid-cols-[minmax(0,1fr)_150px_150px_auto]'
                  : 'md:grid-cols-[minmax(0,1fr)_150px_150px]',
              )}
            >
              <span>Member</span>
              <span>Role</span>
              <span>Joined</span>
              {canManage ? <span className="w-[104px] text-right">Actions</span> : null}
            </div>
            <div className="border-t border-line md:border-t-0">
              {members.map((member) => {
                const isSelf = member.userId === user?.id;
                const isLastOwner = member.role === 'OWNER' && ownerCount <= 1;
                const roleSaving =
                  roleMutation.isPending && roleMutation.variables?.userId === member.userId;
                const removing =
                  removeMutation.isPending && removeMutation.variables?.userId === member.userId;
                const busy = roleMutation.isPending || removeMutation.isPending;
                const confirming = confirmRemoveId === member.userId;
                return (
                  <div
                    key={member.userId}
                    className={cn(
                      'flex flex-col gap-3 border-b border-line px-1 py-3.5 md:grid md:items-center md:gap-3',
                      canManage
                        ? 'md:grid-cols-[minmax(0,1fr)_150px_150px_auto]'
                        : 'md:grid-cols-[minmax(0,1fr)_150px_150px]',
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div
                        className="flex h-8 w-8 shrink-0 items-center justify-center border border-ink-950 bg-ink-950 font-mono text-[10px] font-medium text-paper"
                        aria-hidden="true"
                      >
                        {initials(member.displayName || member.email)}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-[13.5px] font-medium text-ink-950">
                            {member.displayName || member.email}
                          </span>
                          {isSelf ? (
                            <span className="rounded-sm border border-line bg-canvas px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.08em] text-ink-500">
                              You
                            </span>
                          ) : null}
                        </div>
                        <div className="truncate font-mono text-[10.5px] text-ink-400">{member.email}</div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 md:block">
                      <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-ink-400 md:hidden">
                        Role
                      </span>
                      {canManage ? (
                        <div className="min-w-0">
                          <select
                            aria-label={`Role for ${member.email}`}
                            value={member.role}
                            disabled={busy}
                            title={ROLE_META[member.role]?.description}
                            onChange={(event) => {
                              const nextRole = event.target.value as MemberRole;
                              // Keep the controlled value aligned with server state until the PATCH succeeds.
                              event.target.value = member.role;
                              handleRoleChange(member, nextRole);
                            }}
                            className={cn(
                              selectClass,
                              'h-8 w-full min-w-[128px] cursor-pointer px-2 pr-7 font-mono text-[10.5px] uppercase tracking-[0.06em] disabled:cursor-not-allowed disabled:opacity-55',
                            )}
                          >
                            {ROLE_ORDER.map((role) => (
                              <option key={role} value={role}>
                                {role}
                              </option>
                            ))}
                          </select>
                          {roleSaving ? (
                            <div className="mt-1 font-mono text-[9.5px] text-ink-400">Updating…</div>
                          ) : null}
                        </div>
                      ) : (
                        <span
                          className={cn(
                            'inline-flex items-center border px-1.5 py-0.5 font-mono text-[9.5px] font-medium uppercase tracking-[0.1em]',
                            ROLE_META[member.role]?.badgeClass ?? ROLE_META.VIEWER.badgeClass,
                          )}
                        >
                          {member.role}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 md:block">
                      <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-ink-400 md:hidden">
                        Joined
                      </span>
                      <span
                        className="font-mono text-[10.5px] text-ink-500"
                        title={member.joinedAt}
                      >
                        {formatDate(member.joinedAt)}
                      </span>
                    </div>

                    {canManage ? (
                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        {confirming ? (
                          <>
                            <Button
                              variant="danger"
                              size="sm"
                              loading={removing}
                              disabled={removeMutation.isPending}
                              onClick={() => removeMutation.mutate(member)}
                              aria-label={`Confirm removing ${member.email}`}
                            >
                              Confirm remove
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={removeMutation.isPending}
                              onClick={() => setConfirmRemoveId(null)}
                              aria-label={`Cancel removing ${member.email}`}
                            >
                              Cancel
                            </Button>
                          </>
                        ) : (
                          <Button
                            variant="danger"
                            size="sm"
                            disabled={busy}
                            onClick={() => {
                              setActionError(null);
                              setAddedMessage(null);
                              setConfirmRemoveId(member.userId);
                            }}
                            aria-label={`Remove ${member.email}`}
                          >
                            Remove
                          </Button>
                        )}
                        {isLastOwner && !confirming ? (
                          <span
                            className="hidden font-mono text-[9px] uppercase tracking-[0.08em] text-ink-400 lg:inline"
                            title="A workspace must have at least one owner."
                          >
                            Last owner
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
            {canManage && ownerCount <= 1 ? (
              <p className="mt-3 text-[11.5px] leading-relaxed text-ink-400">
                This workspace currently has a single owner. Promote another member before changing or removing the
                last owner.
              </p>
            ) : null}
          </div>
        )}
      </section>

      {canManage ? (
        <div className="grid items-start gap-5 lg:grid-cols-12">
          <section className="panel p-5 sm:p-6 lg:col-span-7">
            <div className="border-b border-line pb-4">
              <div className="eyebrow">Add member</div>
              <h2 className="mt-1.5 text-[15px] font-semibold tracking-[-0.015em] text-ink-950">
                Add someone to this workspace
              </h2>
              <p className="mt-1 text-[12.5px] leading-relaxed text-ink-500">
                Enter the email of an existing account. The workspace appears in their switcher on their next sign-in
                or session refresh.
              </p>
            </div>

            <form onSubmit={handleAdd} className="mt-5 space-y-4" noValidate>
              <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_170px]">
                <div>
                  <label htmlFor="member-email" className="mb-1.5 block text-[12.5px] font-medium text-ink-800">
                    Email address
                  </label>
                  <TextInput
                    id="member-email"
                    type="email"
                    value={email}
                    onChange={(event) => {
                      setEmail(event.target.value);
                      setAddError(null);
                      setAddedMessage(null);
                    }}
                    placeholder="teammate@example.com"
                    autoComplete="off"
                    spellCheck={false}
                    maxLength={254}
                    aria-invalid={addError ? true : undefined}
                    aria-describedby={addError ? 'member-email-error' : undefined}
                    className={addError ? 'border-accent-600 focus:border-accent-600' : undefined}
                  />
                </div>
                <div>
                  <label htmlFor="member-role" className="mb-1.5 block text-[12.5px] font-medium text-ink-800">
                    Role
                  </label>
                  <select
                    id="member-role"
                    value={addRole}
                    onChange={(event) => {
                      setAddRole(event.target.value as MemberRole);
                      setAddError(null);
                    }}
                    className={cn(selectClass, 'w-full')}
                  >
                    {ROLE_ORDER.map((role) => (
                      <option key={role} value={role}>
                        {role}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <p className="text-[11.5px] leading-relaxed text-ink-400">{ROLE_META[addRole].description}</p>

              {addError ? (
                <p id="member-email-error" className="text-[11.5px] leading-relaxed text-accent-700" role="alert">
                  {addError}
                </p>
              ) : null}
              {addedMessage ? <Notice tone="success">{addedMessage}</Notice> : null}

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Button type="submit" size="lg" loading={addMutation.isPending}>
                  {addMutation.isPending ? 'Adding member…' : 'Add member'}
                </Button>
                <span className="text-[11.5px] leading-relaxed text-ink-400">
                  Owners can add, re-role or remove members at any time.
                </span>
              </div>
            </form>
          </section>
          <div className="lg:col-span-5">{rolesPanel}</div>
        </div>
      ) : (
        rolesPanel
      )}
    </div>
  );
}
