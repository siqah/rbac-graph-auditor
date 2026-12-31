package com.rbacauditor.workspace.domain;

/**
 * Workspace roles, ordered from most to least privileged:
 *
 * <ul>
 *   <li>{@link #OWNER}: full access, including managing workspace members.</li>
 *   <li>{@link #EDITOR}: read access plus snapshot uploads, demo seeding, and connector changes.</li>
 *   <li>{@link #VIEWER}: read-only access, including drift, simulation, audit logs, and evidence.</li>
 * </ul>
 */
public enum MemberRole {
    OWNER(3),
    EDITOR(2),
    VIEWER(1);

    private final int rank;

    MemberRole(int rank) {
        this.rank = rank;
    }

    public boolean canWrite() {
        return rank >= EDITOR.rank;
    }

    public boolean canManageMembers() {
        return this == OWNER;
    }
}
