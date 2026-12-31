/**
 * Connector management: provider configuration storage, encrypted secrets,
 * manual and scheduled sync pipelines, and the connector API.
 *
 * <p>Layering: {@code api}, {@code domain}, {@code repository}, {@code service}.
 * Provider plugins and their package-private helpers live in
 * {@code connector.provider}.
 */
package com.rbacauditor.connector;
