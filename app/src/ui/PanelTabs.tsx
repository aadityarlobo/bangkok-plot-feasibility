// Inputs and Results as tabs, where there is room for only one panel.

import { useId, useState, type ReactNode } from 'react';

type Tab = 'inputs' | 'results';

export function PanelTabs({ inputs, results, hasResults }: { inputs: ReactNode; results: ReactNode; hasResults: boolean }) {
  const [picked, setTab] = useState<Tab>('inputs');
  const tab = hasResults ? picked : 'inputs';
  const id = useId();
  const tabs: { key: Tab; label: string }[] = [
    { key: 'inputs', label: 'Inputs' },
    { key: 'results', label: 'Rules and designs' },
  ];
  return (
    <>
      {hasResults ? (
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
      ) : null}
      {tabs.map((t) => (
        <div key={t.key} role={hasResults ? 'tabpanel' : undefined} id={`${id}-${t.key}-panel`} aria-labelledby={hasResults ? `${id}-${t.key}` : undefined} hidden={tab !== t.key} className="tab-panel">
          {t.key === 'inputs' ? inputs : results}
        </div>
      ))}
    </>
  );
}
