// What to build: building type, what the designs aim for, floor-to-floor height and the floor area bonus.

import type { ReactNode } from 'react';
import type { Aim, BonusPct, BonusRoute, BuildingType } from '../types';
import { MODEL } from '../rules';
import { fmtM1 } from '../engine/round';
import { useCaseStore } from '../state/store';
import { NumberField } from './controls/NumberField';
import { Segmented } from './controls/Segmented';
import { ProblemNote } from './ProblemNote';

const TYPES = [
  { value: 'condo', label: 'Condominium' },
  { value: 'office', label: 'Office' },
] as const satisfies readonly { value: BuildingType; label: string }[];

const AIMS = (office: boolean) =>
  [
    { value: 'floorArea', label: 'Most floor area' },
    { value: 'sellable', label: office ? 'Most lettable area' : 'Most sellable area' },
  ] as const satisfies readonly { value: Aim; label: string }[];

const BONUSES = [0, 5, 10, 15, 20].map((v) => ({ value: v as BonusPct, label: `${v}%` }));

const ROUTES = [
  { value: 'affordable', label: 'Affordable' },
  { value: 'water', label: 'Water' },
  { value: 'green', label: 'Green' },
] as const satisfies readonly { value: BonusRoute; label: string }[];

const ROUTE_TEXT: Record<BonusRoute, string> = {
  none: 'Not applied yet. How is the bonus earned?',
  affordable: 'Affordable housing in the building.',
  water: 'A rainwater retention tank on the plot.',
  green: 'A certified green building, level 1 to 4.',
};

interface Props {
  /** The bonus route's condition with its number filled in, from the rules engine; null until it runs. */
  bonusCondition: ReactNode | null;
}

export function BuildingSection({ bonusCondition }: Props) {
  const inputs = useCaseStore((s) => s.inputs);
  const set = useCaseStore((s) => s.setSetting);
  return (
    <section className="section" aria-labelledby="building-heading">
      <div className="section-head">
        <h2 id="building-heading" className="section-title">Building</h2>
      </div>
      <Segmented legend="Building type" value={inputs.buildingType} options={TYPES} onChange={(v) => set('buildingType', v)} />
      <Segmented
        legend="Aim for"
        value={inputs.aim}
        options={AIMS(inputs.buildingType === 'office')}
        onChange={(v) => set('aim', v)}
        hint={inputs.aim === 'sellable' ? `Floor more than ${fmtM1(inputs.usefulDepth ?? MODEL.usefulDepth[inputs.buildingType])} from an outside wall does not count. Set the depth in Assumptions.` : undefined}
      />
      <NumberField
        label="Floor-to-floor height"
        value={inputs.floorHeight}
        min={2.8}
        max={4.5}
        step={0.1}
        decimals={1}
        unit="m"
        required
        onChange={(v) => v !== null && set('floorHeight', v)}
      />
      <Segmented
        legend="Floor area bonus"
        value={inputs.bonusPct}
        options={BONUSES}
        onChange={(v) => set('bonusPct', v)}
      />
      {inputs.bonusPct > 0 ? (
        <Segmented
          legend="Bonus route"
          value={inputs.bonusRoute}
          options={ROUTES}
          onChange={(v) => set('bonusRoute', v)}
          hint={
            <>
              {inputs.buildingType === 'office' && inputs.bonusRoute === 'affordable' ? 'Homes for low-income households inside the office building.' : ROUTE_TEXT[inputs.bonusRoute]}
              {bonusCondition ? <> {bonusCondition}</> : null}
            </>
          }
        />
      ) : null}
      <ProblemNote codes={['bonus-route-missing', 'input-out-of-range']} />
    </section>
  );
}
