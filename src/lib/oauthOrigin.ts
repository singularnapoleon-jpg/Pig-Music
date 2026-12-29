/**
 * Strict exact-origin verification for OAuth popup postMessage events.
 * Never allow wildcards (*.run.app, *.ai.studio, or arbitrary localhost origins).
 */
export function isTrustedOAuthOrigin(origin: string): boolean {
  return origin === window.location.origin;
}
