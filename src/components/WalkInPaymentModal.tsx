import { useEffect, useState } from 'react';
import { IndianRupee, PlusCircle, Wallet, X } from 'lucide-react';
import type { CustomerKhata } from '../types/vaniops';

interface WalkInPaymentModalProps {
  isOpen: boolean;
  walkInCustomer: CustomerKhata | null;
  onClose: () => void;
  onSubmit: (payload: {
    amount: number;
    paymentMethod: 'Cash' | 'UPI';
    note?: string;
  }) => Promise<string | null>;
}

const QUICK_AMOUNTS = [100, 250, 500, 1000] as const;

export function WalkInPaymentModal({
  isOpen,
  walkInCustomer,
  onClose,
  onSubmit,
}: WalkInPaymentModalProps) {
  const [amountDraft, setAmountDraft] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'Cash' | 'UPI'>('Cash');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setAmountDraft('');
      setPaymentMethod('Cash');
      setNote('');
      setError(null);
      setSubmitting(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const parsedAmount = Number(amountDraft);
  const isValidAmount =
    amountDraft.trim() !== '' &&
    Number.isFinite(parsedAmount) &&
    parsedAmount > 0 &&
    parsedAmount <= 10_000_000;

  const currentCredited = walkInCustomer?.totalCredited ?? 0;
  const projectedCredited = isValidAmount ? currentCredited + parsedAmount : currentCredited;

  const handleAmountChange = (val: string) => {
    if (val === '' || /^\d*(\.\d{0,2})?$/.test(val)) {
      setAmountDraft(val);
      if (error) setError(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!isValidAmount) {
      setError('Enter a valid amount greater than ₹0 (up to ₹1,00,00,000).');
      return;
    }

    setSubmitting(true);
    const errMsg = await onSubmit({
      amount: Math.round(parsedAmount * 100) / 100,
      paymentMethod,
      note: note.trim() || undefined,
    });
    setSubmitting(false);

    if (errMsg) {
      setError(errMsg);
      return;
    }

    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0B1F3A]/50 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="walkin-credit-title"
    >
      <div className="w-full max-w-md flex flex-col bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-[#0B1F3A] text-white">
          <div className="flex items-center gap-2">
            <Wallet className="w-4 h-4 text-[#0F9D58]" />
            <h3 id="walkin-credit-title" className="text-sm font-semibold">
              Add Walk-in Customer Payment ({walkInCustomer?.id ?? 'CUST-100'})
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-300 hover:text-white cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          {/* Current Walk-in Credited Summary */}
          <div className="p-3 rounded-lg border border-[#0F9D58]/30 bg-[#0F9D58]/[0.05] flex items-center justify-between gap-3">
            <div>
              <div className="text-[11px] font-medium text-slate-600">
                {walkInCustomer?.name ?? 'Walk-in Counter'} · Cash/UPI Pool
              </div>
              <div className="text-xs font-semibold text-[#0B1F3A] mt-0.5">
                Walk-in Total Credited
              </div>
            </div>
            <div className="text-right font-mono tabular-nums">
              <div className="text-sm font-bold text-[#0F9D58]">
                ₹{currentCredited.toLocaleString('en-IN')}
              </div>
              {isValidAmount && (
                <div className="text-[11px] font-semibold text-[#0B1F3A]">
                  New: ₹{projectedCredited.toLocaleString('en-IN')}
                </div>
              )}
            </div>
          </div>

          {/* Amount Input + Quick Presets */}
          <div className="space-y-2">
            <label htmlFor="walkin-amount-input" className="block font-semibold text-[#0B1F3A]">
              Amount Paid via Walk-in Customer (₹) <span className="text-[#DB4437]">*</span>
            </label>
            <div className="relative">
              <IndianRupee className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="walkin-amount-input"
                type="text"
                inputMode="decimal"
                autoFocus
                required
                value={amountDraft}
                onChange={(e) => handleAmountChange(e.target.value)}
                placeholder="e.g. 250 or 1450"
                className="w-full pl-8 pr-3 py-2.5 rounded-lg border border-slate-300 text-sm font-mono tabular-nums text-[#0B1F3A] focus:outline-none focus:border-[#1A73E8]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-slate-500 mr-1">Quick fill:</span>
              {QUICK_AMOUNTS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setAmountDraft(String(preset));
                    if (error) setError(null);
                  }}
                  className="px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 text-[11px] font-mono tabular-nums font-medium text-[#0B1F3A] hover:border-[#0F9D58] hover:text-[#0F9D58] transition-colors cursor-pointer whitespace-nowrap"
                >
                  ₹{preset.toLocaleString('en-IN')}
                </button>
              ))}
            </div>
          </div>

          {/* Payment Method Segmented Toggle */}
          <div className="space-y-1.5">
            <span className="block font-semibold text-[#0B1F3A]">Payment Mode</span>
            <div className="grid grid-cols-2 gap-2" role="group" aria-label="Payment Mode">
              {(['Cash', 'UPI'] as const).map((method) => (
                <button
                  key={method}
                  type="button"
                  onClick={() => setPaymentMethod(method)}
                  className={`py-2 px-3 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                    paymentMethod === method
                      ? 'border-[#0F9D58] bg-[#0F9D58]/10 text-[#0F9D58]'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {method}
                </button>
              ))}
            </div>
          </div>

          {/* Optional Counter Note */}
          <div>
            <label htmlFor="walkin-note-input" className="block font-semibold text-[#0B1F3A] mb-1">
              Receipt Note (Optional)
            </label>
            <input
              id="walkin-note-input"
              type="text"
              maxLength={140}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Counter quick sale / Walk-in UPI receipt"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs text-[#0B1F3A] focus:outline-none focus:border-[#1A73E8]"
            />
          </div>

          {error && (
            <div className="p-2.5 rounded-lg border border-[#DB4437]/40 bg-[#DB4437]/5 text-[#991B1B]">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-300 bg-white font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!isValidAmount || submitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F9D58] text-white font-semibold hover:bg-[#0c8549] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>{submitting ? 'Crediting...' : 'Credit Walk-in Amount'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
