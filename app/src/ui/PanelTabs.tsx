// Inputs and Results as tabs, where there is room for only one panel.

import { useId, useState, type ReactNode } from 'react';

type Tab = 'inputs' | 'results';

export function PanelTabs({ inputs, results }: { inputs: ReactNode; results: ReactNode }) {
  const [tab, setTab] = useState<Tab>('inputs');
  const id = useId();
  const tabs: { key: Tab; label: string }[] = [
    { key: 'inputs', label: 'Inputs' },
    { key: 'results', label: 'Rules and designs' },
  ];
  return (
    <>
      <div className="tabs" role="tablist" aria-label="Panel">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            id={`${id}-${t.key}`}
            aria-selected={tab === t.key}
            aria-controls={`${id}-${t.key}-panel`}
            className="tab"
            onClick={() => setTab(t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tabs.map((t) => (
        <div key={t.key} role="tabpanel" id={`${id}-${t.key}-panel`} aria-labelledby={`${id}-${t.key}`} hidden={tab !== t.key} className="tab-panel">
          {t.key === 'inputs' ? inputs : results}
        </div>
      ))}
    </>
  );
}
