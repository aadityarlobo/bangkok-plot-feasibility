// Everything the user sets, in the order they set it.

import { AssumptionsSection } from './AssumptionsSection';
import { BuildingSection } from './BuildingSection';
import { EdgesSection } from './EdgesSection';
import { PlotSection } from './PlotSection';
import { RoadsSection } from './RoadsSection';

export function InputsPanel() {
  return (
    <>
      <PlotSection />
      <EdgesSection />
      <RoadsSection />
      <BuildingSection bonusCondition={null} />
      <AssumptionsSection />
    </>
  );
}
