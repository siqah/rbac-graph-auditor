/**
 * Workspaces and tenant access control: workspace membership, roles
 * ({@code OWNER > EDITOR > VIEWER}), and the shared authorization checks used
 * by every workspace-scoped feature.
 *
 * <p>Layering: {@code api}, {@code domain}, {@code repository}, {@code service}.
 */
package com.rbacauditor.workspace;
