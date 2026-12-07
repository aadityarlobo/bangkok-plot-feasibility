// The engine's sentence for a problem, shown next to the control that fixes it.

import type { Problem, ProblemCode } from '../engine';
import { useResultsStore } from '../state/results';
import { AlertIcon } from './icons';

interface Props {
  codes: readonly ProblemCode[];
  /** Only problems on these edges (input order), when given. */
  edges?: readonly number[];
}

export function ProblemNote({ codes, edges }: Props) {
  const problems = useResultsStore((s) => s.problems);
  const list = problems.filter((p: Problem) => codes.includes(p.code) && (!edges || (p.edgeIndex !== undefined && edges.includes(p.edgeIndex))));
  if (!list.length) return null;
  const messages = [...new Set(list.map((p) => p.message))];
  return (
    <p className="message is-fail" role="alert">
      <AlertIcon />
      <span>{messages.join(' ')}</span>
    </p>
  );
}
