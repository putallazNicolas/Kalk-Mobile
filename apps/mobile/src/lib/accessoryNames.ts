/**
 * Names of a set's accessories, in accessory order (`names` is built in that order, from
 * `repos.accessories.list`); unknown ids are skipped.
 */
export function accessoryNames(
  ids: readonly string[] | undefined,
  names: Readonly<Record<string, string>>,
): string[] {
  if (!ids || ids.length === 0) return [];
  return Object.keys(names)
    .filter((id) => ids.includes(id))
    .map((id) => names[id]!);
}
