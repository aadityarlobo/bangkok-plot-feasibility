// Everything the user sets, in the order they set it.

import { useResultsStore } from '../state/results';
import { AssumptionsSection } from './AssumptionsSection';
import { BuildingSection } from './BuildingSection';
import { EdgesSection } from './EdgesSection';
import { PlotSection } from './PlotSection';
import { RoadsSection } from './RoadsSection';
import { bonusCondition } from './view/model';

export function InputsPanel() {
  const condition = useResultsStore((s) => bonusCondition(s.result));
  return (
    <>
      <PlotSection />
      <EdgesSection />
      <RoadsSection />
      <BuildingSection bonusCondition={condition} />
      <AssumptionsSection />
    </>
  );
}
