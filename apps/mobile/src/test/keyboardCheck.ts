import { screen } from '@testing-library/react-native';

type JsonNode = {
  type: string;
  props: Record<string, unknown>;
  children: (JsonNode | string)[] | null;
};

/**
 * Rendered numeric fields that set `returnKeyType`. On iOS, React Native adds a toolbar with a
 * second return button ("Next") to a number or decimal pad that has one, on top of our own
 * "Listo / Siguiente" bar, so this must stay empty (docs/DECISIONS.md, 2026-12-02).
 */
export function numericFieldsWithReturnKey(): string[] {
  const fields: JsonNode[] = [];
  const walk = (node: JsonNode | string) => {
    if (typeof node === 'string') return;
    if (node.type === 'TextInput' && node.props.keyboardType !== undefined) fields.push(node);
    for (const child of node.children ?? []) walk(child);
  };
  const tree = screen.toJSON() as JsonNode | JsonNode[] | null;
  for (const root of Array.isArray(tree) ? tree : tree ? [tree] : []) walk(root);
  if (fields.length === 0) throw new Error('No numeric field rendered.');
  return fields
    .filter((n) => n.props.returnKeyType !== undefined)
    .map((n) => String(n.props.accessibilityLabel));
}
