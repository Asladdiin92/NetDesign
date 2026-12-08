import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { BomCategory, BomItemDraft } from '../../domain/models';
import { BOM_CATEGORIES } from '../../domain/models';

interface AddBomItemModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (draft: BomItemDraft) => void;
}

export function AddBomItemModal({ isOpen, onClose, onSave }: AddBomItemModalProps) {
  const [category, setCategory] = useState<BomCategory>('Other');
  const [modelName, setModelName] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [unitPriceUsd, setUnitPriceUsd] = useState('0');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setCategory('Other');
    setModelName('');
    setQuantity('1');
    setUnitPriceUsd('0');
    setNotes('');
    setError(null);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmedName = modelName.trim();
    if (!trimmedName) {
      setError('Equipment or model name is required.');
      return;
    }
    const parsedQty = Math.floor(Number(quantity));
    const parsedPrice = Number(unitPriceUsd);
    if (!Number.isFinite(parsedQty) || parsedQty < 1) {
      setError('Quantity must be at least 1.');
      return;
    }
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      setError('Unit price (USD) must be 0 or greater.');
      return;
    }

    onSave({
      category,
      modelName: trimmedName,
      quantity: parsedQty,
      unitPriceUsd: parsedPrice,
      notes: notes.trim(),
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/70 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-bom-item-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C31] shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 py-4">
          <h2
            id="add-bom-item-title"
            className="text-base font-semibold text-slate-900 dark:text-slate-50"
          >
            Add Custom BOM Line Item
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error ? (
            <p
              role="alert"
              className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-300"
            >
              {error}
            </p>
          ) : null}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label
                htmlFor="bom-new-category"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                Category
              </label>
              <select
                id="bom-new-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as BomCategory)}
                className="mt-1 w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
              >
                {BOM_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="bom-new-model"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                Equipment / Model Name
              </label>
              <input
                id="bom-new-model"
                type="text"
                placeholder="e.g., 10G SFP+ Fiber Transceiver Pair"
                value={modelName}
                onChange={(e) => setModelName(e.target.value)}
                autoFocus
                className="mt-1 w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="bom-new-qty"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                Quantity
              </label>
              <input
                id="bom-new-qty"
                type="number"
                min={1}
                step={1}
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="mt-1 w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none tabular-nums"
              />
            </div>

            <div>
              <label
                htmlFor="bom-new-price"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                Unit Price (USD)
              </label>
              <input
                id="bom-new-price"
                type="number"
                min={0}
                step="0.01"
                value={unitPriceUsd}
                onChange={(e) => setUnitPriceUsd(e.target.value)}
                className="mt-1 w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none tabular-nums"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="bom-new-notes"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400"
            >
              Sizing / Deployment Notes (Optional)
            </label>
            <input
              id="bom-new-notes"
              type="text"
              placeholder="e.g., Fiber uplink between Admin Block MDF and Plant Floor IDF"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="mt-1 w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-sm font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[44px] rounded-lg bg-sky-600 dark:bg-sky-500 px-5 py-2 text-sm font-semibold text-white dark:text-slate-950 hover:bg-sky-500 dark:hover:bg-sky-400 transition-colors"
            >
              Add to BOM
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
