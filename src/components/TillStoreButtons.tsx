import React, { useState } from 'react';
import type { TillStore } from '../utils/voucherList';
import { formatPLN, getStorePreset } from '../utils/voucherParser';

const SHOWN_AT_FIRST = 4;

/** One tap at the till: opens the first code of the chosen store on the full screen. */
export const TillStoreButtons: React.FC<{ stores: TillStore[]; onOpen: (store: TillStore) => void }> = ({
  stores,
  onOpen,
}) => {
  const [showAll, setShowAll] = useState(false);
  if (stores.length === 0) return null;
  const hiddenCount = showAll ? 0 : Math.max(0, stores.length - SHOWN_AT_FIRST);

  return (
    <section aria-labelledby="till-stores" className="space-y-2">
      <h2 id="till-stores" className="px-1 text-sm font-medium text-muted">
        Pokaż przy kasie
      </h2>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        {stores.slice(0, stores.length - hiddenCount).map((item) => {
          const preset = getStorePreset(item.store);
          return (
            <button
              key={item.store}
              type="button"
              onClick={() => onOpen(item)}
              aria-label={`Pokaż kod przy kasie: ${item.store}, ${formatPLN(item.amount)}, kupony: ${item.count}`}
              className={`min-h-[56px] px-3 py-2 flex items-center gap-2.5 rounded-xl border border-line-strong bg-surface text-left hover:bg-surface-hover active:scale-[0.98] transition-all ${
                stores.length === 1 ? 'col-span-2' : ''
              }`}
            >
              <span
                aria-hidden="true"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[11px] font-bold shrink-0"
                style={{ backgroundColor: preset.accentBg, color: preset.accentText }}
              >
                {preset.short}
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-ink truncate">{item.store}</span>
                <span className="block text-xs text-muted tabular-nums whitespace-nowrap">
                  {formatPLN(item.amount)} ({item.count})
                </span>
              </span>
            </button>
          );
        })}
      </div>
      {hiddenCount > 0 && (
        <button
          type="button"
          onClick={() => setShowAll(true)}
          className="min-h-[44px] px-1 text-sm font-medium text-brand-ink"
        >
          Pokaż pozostałe sklepy ({hiddenCount})
        </button>
      )}
    </section>
  );
};
