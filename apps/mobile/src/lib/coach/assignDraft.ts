/** A student picked in AssignSheet, carried to AssignReview (in memory: nothing is persisted). */
export interface AssignStudent {
  userId: string;
  displayName: string;
  email: string;
  /** What the coach already assigned them (the latest program's name), when anything. */
  programName?: string;
  /** They already have a copy of THIS routine (a re-assignment). */
  hasThisProgram: boolean;
}

let picked: AssignStudent[] = [];

export const assignDraft = {
  get(): AssignStudent[] {
    return picked;
  },
  set(students: AssignStudent[]): void {
    picked = students;
  },
  clear(): void {
    picked = [];
  },
};

/** "Juan y Tomás", "Juan, Tomás y Ana", "3 alumnos" past three: the line of the result. */
export function namesLine(names: string[]): string {
  const firsts = names.map((n) => n.trim().split(/\s+/)[0] ?? n);
  if (firsts.length === 1) return firsts[0] ?? '';
  if (firsts.length <= 3) return `${firsts.slice(0, -1).join(', ')} y ${firsts[firsts.length - 1]}`;
  return `${firsts.length} alumnos`;
}
