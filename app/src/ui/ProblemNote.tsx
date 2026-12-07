// The one error on screen (see firstProblem), shown next to the control that fixes it.

import type { ProblemCode } from '../engine';
import { useResultsStore } from '../state/results';
import { AlertIcon } from './icons';
import { firstProblem, problemSentence } from './view/model';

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
    <p className="message is-fail" role="alert">
      <AlertIcon />
      <span>{problemSentence(first)}</span>
    </p>
  );
}
