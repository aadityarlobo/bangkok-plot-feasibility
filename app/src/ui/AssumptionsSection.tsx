// The less-used inputs, folded away: shares, useful floor depth, unit size, roof allowance, parking and fire lane.

import { MODEL } from '../rules';
import { useCaseStore } from '../state/store';
import { NumberField } from './controls/NumberField';
import { Switch } from './controls/Switch';
import { ChevronIcon } from './icons';

export function AssumptionsSection() {
  const inputs = useCaseStore((s) => s.inputs);
  const set = useCaseStore((s) => s.setSetting);
  const office = inputs.buildingType === 'office';
  return (
    <details className="section disclosure">
      <summary className="disclosure-summary">
        <h2 className="section-title">Assumptions</h2>
        <ChevronIcon />
      </summary>
      <div className="disclosure-body">
        <NumberField
          label={office ? 'Lettable share' : 'Sellable share'}
          value={Math.round(inputs.sellableShare * 100)}
          min={50}
          max={90}
          step={1}
          decimals={0}
          unit="%"
          required
          onChange={(v) => v !== null && set('sellableShare', v / 100)}
          hint="Share of floor area."
        />
        <NumberField
          label="Useful floor depth"
          value={inputs.usefulDepth ?? MODEL.usefulDepth[inputs.buildingType]}
          min={MODEL.usefulDepthMin}
          max={MODEL.usefulDepthMax}
          step={0.5}
          decimals={1}
          unit="m"
          required
          // The type's own default is stored as none, so it follows the building type and stays out of the link.
          onChange={(v) => v !== null && set('usefulDepth', v === MODEL.usefulDepth[inputs.buildingType] ? null : v)}
          hint={office ? `The full depth from the outside wall to the core wall, not a daylight limit. Assumed: ${MODEL.usefulDepth.office} m by default, from six Bangkok office towers.` : `The full unit depth from the outside wall to the corridor wall, not a daylight limit. Assumed: ${MODEL.usefulDepth.condo} m by default, from one Sukhumvit project measured by eye.`}
        />
        {office ? null : (
          <NumberField
            label="Average unit size"
            value={inputs.avgUnit}
            min={25}
            max={200}
            step={5}
            decimals={0}
            unit="sq m"
            required
            onChange={(v) => v !== null && set('avgUnit', v)}
            hint="Used for the unit and parking counts only."
          />
        )}
        <NumberField
          label="Roof allowance"
          value={inputs.roofAllowance}
          min={0}
          max={6}
          step={0.1}
          decimals={1}
          unit="m"
          required
          onChange={(v) => v !== null && set('roofAllowance', v)}
          hint="Parapet and roof structures above the top floor. Counts for the height slope only."
        />
        <Switch
          label="Count parking in floor area"
          checked={inputs.countParking}
          onChange={(v) => set('countParking', v)}
          hint={inputs.countParking ? 'Parking sits inside the floor area and comes off the sellable area.' : 'Parking is assumed in basements, outside the floor area.'}
        />
        <Switch
          label="Fire lane counts as planted"
          checked={inputs.fireLanePlanted}
          onChange={(v) => set('fireLanePlanted', v)}
          hint="Usually paved, so not planted."
        />
        <p className="field-hint">
          Narrowest part of a floor: {2 * MODEL.openingRadiusLowrise} m for a low-rise building, the width of one shophouse bay, and {2 * MODEL.openingRadius} m for a tower. Not law: no legal minimum was found.
        </p>
      </div>
    </details>
  );
}
