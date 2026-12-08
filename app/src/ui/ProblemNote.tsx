// Marks the control that fixes the one error on screen (see firstProblem). The reason itself is said once,
// in the headline (Headline.tsx), so here it is only a pointer.

import type { ProblemCode } from '../engine';
import { useResultsStore } from '../state/results';
import { AlertIcon } from './icons';
import { firstProblem } from './view/model';

export const FIX_HERE = 'Change this to get a result.';

interface Props {
  codes: readonly ProblemCode[];
  /** Only a problem on one of these edges (input order), when given. */
  edges?: readonly number[];
}

export function ProblemNote({ codes, edges }: Props) {
  const first = useResultsStore((s) => firstProblem(s.problems));
  if (!first || !codes.includes(first.code)) return null;
  if (edges && (first.edgeIndex === undefined || !edges.includes(first.edgeIndex))) return null;
  return (
    <p className="message is-fail">
      <AlertIcon />
      <span>{FIX_HERE}</span>
    </p>
  );
}
