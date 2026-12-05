import { expect } from '@jest/globals';
import { screen } from '@testing-library/react-native';

interface Node {
  type: string;
  props: { testID?: string; accessibilityLabel?: string };
  children: (Node | string)[] | null;
}

/** All the text of a rendered node, in order. */
function textOf(node: Node | string): string {
  if (typeof node === 'string') return node;
  return (node.children ?? []).map(textOf).join('');
}

/** Texts of the rendered tree, skipping plan texts ("3 × 8-12" is series × reps of a plan). */
function collect(node: Node | string | (Node | string)[] | null, out: string[]): void {
  if (node === null || typeof node === 'string') return;
  if (Array.isArray(node)) {
    node.forEach((n) => collect(n, out));
    return;
  }
  if (node.props.testID === 'plan-text') return;
  if (node.type === 'Text') {
    out.push(textOf(node));
    return;
  }
  (node.children ?? []).forEach((c) => collect(c, out));
}

function hasPlan(node: Node | string): boolean {
  if (typeof node === 'string') return false;
  return node.props.testID === 'plan-text' || (node.children ?? []).some(hasPlan);
}

function labels(node: Node | string | (Node | string)[] | null, out: string[]): void {
  if (node === null || typeof node === 'string') return;
  if (Array.isArray(node)) {
    node.forEach((n) => labels(n, out));
    return;
  }
  if (node.props.testID === 'plan-text') return;
  // A label that also reads the plan ("Siguiente: Sentadilla, 3 × 10") is a plan text.
  if (typeof node.props.accessibilityLabel === 'string' && !hasPlan(node))
    out.push(node.props.accessibilityLabel);
  (node.children ?? []).forEach((c) => labels(c, out));
}

/** "10 × 11": a number, ×, a number, with no unit in front. A set always carries its unit. */
const BARE_SET = /\d\s?×\s?\d/;

/**
 * Fails when something on screen shows a set as "<n> × <n>" without a unit (nobody knows which
 * one is the weight). Plan texts are marked `testID="plan-text"` and skipped. The spoken labels
 * are checked too.
 */
export function expectNoBareSets(): void {
  const rendered = screen.toJSON() as unknown as Node | Node[] | null;
  const texts: string[] = [];
  collect(rendered, texts);
  expect(texts.filter((t) => BARE_SET.test(t))).toEqual([]);
  const spoken: string[] = [];
  labels(rendered, spoken);
  expect(spoken.filter((l) => BARE_SET.test(l))).toEqual([]);
}
