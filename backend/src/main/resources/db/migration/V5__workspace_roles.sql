-- Consolidate workspace roles into OWNER / EDITOR / VIEWER.
-- Legacy ADMIN and ANALYST memberships both map to EDITOR (read + write, no member management).
UPDATE workspace_members SET member_role = 'EDITOR' WHERE member_role IN ('ADMIN', 'ANALYST');

ALTER TABLE workspace_members
    ADD CONSTRAINT ck_workspace_members_role
        CHECK (member_role IN ('OWNER', 'EDITOR', 'VIEWER'));
