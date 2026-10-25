import type { Role, TapHoldBinding } from "./types.ts";

/**
 * The Role a `match` gives a Binding, by the rule {@link Role.match} sets
 * out. It ignores the Binding's own `role`, which wins over any match.
 */
export function matchedRole(binding: TapHoldBinding, roles: readonly Role[]): string | undefined {
  // validate makes sure a Binding has a tap or a hold.
  const first = binding.tap ?? binding.hold!;
  if (typeof first !== "string") return undefined;
  return roles.find((role) => role.match?.includes(first))?.id;
}
