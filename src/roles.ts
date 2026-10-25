import type { Role, TapHoldBinding } from "./types.ts";

/**
 * The Role a `match` gives a Binding: the first Role whose `match` lists the
 * first Label the Binding shows, its tap's or, for a Binding that only
 * holds, its hold's. A Layer action shows its Layer's name, not a Label of
 * its own, so no `match` reaches it. This ignores the Binding's own `role`,
 * which wins over any match.
 */
export function matchedRole(binding: TapHoldBinding, roles: readonly Role[]): string | undefined {
  // validate makes sure a Binding has a tap or a hold.
  const first = binding.tap ?? binding.hold!;
  if (typeof first !== "string") return undefined;
  return roles.find((role) => role.match?.includes(first))?.id;
}
