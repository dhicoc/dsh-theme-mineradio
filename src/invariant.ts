/**
 * Package-owned companion stub.
 *
 * DSH v0.2.0-rc.2 removed `@deepseek-ai/dsh-invariants` (and the
 * `<package>/invariant` companion protocol): the source emitters now isolate
 * and log listener failures themselves. The theme layer holds no cross-plugin
 * mutable state — token overrides, the DOM attribute, the ambient layer, and
 * the greeting observer are all owned effects disposed with the plugin fiber —
 * so there is no invariant to register. This module is kept as a no-op `apply`
 * for backwards compatibility with profiles that still reference the
 * `./invariant` subpath; it deliberately injects nothing.
 *
 * @module dsh-theme-mineradio/invariant
 */

/** No required services: the invariant service no longer exists. */
export const inject = []

/** No-op companion; the package owns no cross-plugin invariant. */
export function apply(): void {}
