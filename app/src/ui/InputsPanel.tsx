// Everything the user sets, in the order they set it.

import { useResultsStore } from '../state/results';
import { AssumptionsSection } from './AssumptionsSection';
import { BuildingSection } from './BuildingSection';
import { EdgesSection } from './EdgesSection';
import { PlotSection } from './PlotSection';
import { RoadsSection } from './RoadsSection';
import { bonusCondition } from './view/model';

export function InputsPanel({ ready }: { ready: boolean }) {
  const condition = useResultsStore((s) => bonusCondition(s.result));
  return (
    <>
      <PlotSection ready={ready} />
      <EdgesSection />
      <RoadsSection />
      <BuildingSection bonusCondition={condition} />
      <AssumptionsSection />
    </>
  );
}
