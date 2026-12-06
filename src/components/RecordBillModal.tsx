import { useEffect, useState } from 'react';
import { Plus, Receipt, Trash2, X } from 'lucide-react';
import type { CustomerKhata, SkuItem } from '../types/vaniops';
import { ProductThumbnail } from './ProductThumbnail';

interface BillDraftRow {
  key: string;
  skuId: string; // '' means custom item
  itemName: string;
  unit: string;
  quantity: string;
  unitPrice: string;
  paid: boolean;
}

interface RecordBillModalProps {
  isOpen: boolean;
  customers: CustomerKhata[];
  skus: SkuItem[];
  onClose: () => void;
  onSubmit: (payload: {
    customerId: string;
    items: Array<{
      skuId?: string;
      itemName: string;
      unit: string;
      quantity: number;
      unitPrice: number;
      paid: boolean;
    }>;
    paymentMethod: 'Cash' | 'UPI';
    paidAmountOverride?: number;
    note?: string;
    ownerOverride?: boolean;
  }) => Promise<{ error: string | null; requiresOwnerOverride?: boolean }>;
}

function makeRow(skus: SkuItem[]): BillDraftRow {
  const firstSku = skus[0];
  return {
    key: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    skuId: firstSku?.id ?? '',
    itemName: firstSku?.name ?? '',
    unit: firstSku?.unit ?? 'packet',
    quantity: '1',
    unitPrice: firstSku ? String(firstSku.unitPrice) : '0',
    paid: true,
  };
}

export function RecordBillModal({
  isOpen,
  customers,
  skus,
  onClose,
  onSubmit,
}: RecordBillModalProps) {
  const [customerId, setCustomerId] = useState(customers[0]?.id ?? '');
  const [rows, setRows] = useState<BillDraftRow[]>(() => [makeRow(skus)]);
  const [paymentMethod, setPaymentMethod] = useState<'Cash' | 'UPI'>('Cash');
  const [customPaidDraft, setCustomPaidDraft] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [ownerOverride, setOwnerOverride] = useState(false);
  const [needsOverride, setNeedsOverride] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      if (!customerId || !customers.some((c) => c.id === customerId)) {
        setCustomerId(customers[0]?.id ?? '');
      }
      if (rows.length === 0) {
        setRows([makeRow(skus)]);
      }
      setError(null);
      setNeedsOverride(false);
      setOwnerOverride(false);
    }
  }, [isOpen, customers, skus, customerId, rows.length]);

  if (!isOpen) return null;

  const selectedCustomer = customers.find((c) => c.id === customerId);

  const computedRows = rows.map((row) => {
    const qty = Math.max(0, Math.round(Number(row.quantity) || 0));
    const price = Math.max(0, Math.round((Number(row.unitPrice) || 0) * 100) / 100);
    return {
      ...row,
      qtyNum: qty,
      priceNum: price,
      lineTotal: Math.round(qty * price * 100) / 100,
    };
  });

  const billTotal = Math.round(computedRows.reduce((sum, r) => sum + r.lineTotal, 0) * 100) / 100;
  const paidItemsSum = Math.round(computedRows.reduce((sum, r) => sum + (r.paid ? r.lineTotal : 0), 0) * 100) / 100;
  const effectivePaid =
    customPaidDraft !== null && customPaidDraft.trim() !== ''
      ? Math.max(0, Math.min(billTotal, Math.round((Number(customPaidDraft) || 0) * 100) / 100))
      : paidItemsSum;
  const remainingUnpaid = Math.max(0, Math.round((billTotal - effectivePaid) * 100) / 100);

  const billStatusLabel =
    billTotal === 0
      ? 'Draft'
      : remainingUnpaid === 0
      ? 'Paid'
      : effectivePaid > 0
      ? 'Partial (Paid + Khata)'
      : 'Unpaid (Full Khata)';

  const isValid =
    Boolean(customerId) &&
    computedRows.length > 0 &&
    computedRows.every((r) => r.itemName.trim().length > 0 && r.qtyNum >= 1 && r.priceNum >= 0) &&
    billTotal > 0;

  const updateRow = (key: string, patch: Partial<BillDraftRow>) => {
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  };

  const handleSelectSku = (key: string, nextSkuId: string) => {
    if (nextSkuId === '__custom__') {
      updateRow(key, { skuId: '', itemName: '', unit: 'piece', unitPrice: '' });
      return;
    }
    const found = skus.find((s) => s.id === nextSkuId);
    if (found) {
      updateRow(key, {
        skuId: found.id,
        itemName: found.name,
        unit: found.unit,
        unitPrice: String(found.unitPrice),
      });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!isValid) {
      setError('Please select a customer and enter valid items, quantities, and prices.');
      return;
    }

    setSubmitting(true);
    const res = await onSubmit({
      customerId,
      items: computedRows.map((r) => ({
        skuId: r.skuId || undefined,
        itemName: r.itemName.trim(),
        unit: r.unit.trim() || 'unit',
        quantity: r.qtyNum,
        unitPrice: r.priceNum,
        paid: r.paid,
      })),
      paymentMethod,
      paidAmountOverride: customPaidDraft !== null ? effectivePaid : undefined,
      note: note.trim() || undefined,
      ownerOverride,
    });
    setSubmitting(false);

    if (res.error) {
      setError(res.error);
      if (res.requiresOwnerOverride) {
        setNeedsOverride(true);
      }
      return;
    }

    setRows([makeRow(skus)]);
    setCustomPaidDraft(null);
    setNote('');
    setOwnerOverride(false);
    setNeedsOverride(false);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0B1F3A]/55 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="record-bill-title"
    >
      <div className="w-full max-w-3xl max-h-[92vh] flex flex-col bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-[#0B1F3A] text-white shrink-0">
          <div className="flex items-center gap-2">
            <Receipt className="w-4 h-4 text-[#0F9D58]" />
            <h3 id="record-bill-title" className="text-sm font-semibold">
              Itemized Customer Bill — Paid &amp; Unpaid (Khata) Split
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

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          {/* Customer Selector */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="bill-customer" className="block font-semibold text-[#0B1F3A] mb-1">
                Select Customer (ID / Name) <span className="text-[#DB4437]">*</span>
              </label>
              <select
                id="bill-customer"
                value={customerId}
                onChange={(e) => {
                  setCustomerId(e.target.value);
                  setNeedsOverride(false);
                  setOwnerOverride(false);
                  setError(null);
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-[#0B1F3A] bg-white focus:outline-none focus:border-[#1A73E8]"
              >
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    [{c.id}] {c.name} {c.cashUpiOnly ? '(Cash/UPI Only)' : `(Due ₹${c.pendingDue} / Limit ₹${c.creditLimit})`}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="bill-pay-mode" className="block font-semibold text-[#0B1F3A] mb-1">
                Paid Items Payment Mode
              </label>
              <div className="flex items-center gap-2">
                {(['Cash', 'UPI'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setPaymentMethod(mode)}
                    className={`flex-1 py-2 px-3 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                      paymentMethod === mode
                        ? 'border-[#1A73E8] bg-[#1A73E8]/10 text-[#1A73E8]'
                        : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Line Items Table */}
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <span className="font-semibold text-[#0B1F3A]">
                Items Taken by Customer (Toggle Paid vs Not Paid per item)
              </span>
              <button
                type="button"
                onClick={() => setRows((prev) => [...prev, makeRow(skus)])}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#1A73E8] text-white text-[11px] font-semibold hover:bg-[#155ec2] cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                <span>Add Item</span>
              </button>
            </div>

            <div className="divide-y divide-slate-100">
              {computedRows.map((row) => {
                const matchedSku = row.skuId ? skus.find((s) => s.id === row.skuId) : undefined;
                return (
                <div key={row.key} className="p-3 grid grid-cols-12 gap-2 items-end bg-white">
                  <div className="col-span-12 sm:col-span-4">
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Product / Item
                    </label>
                    <div className="flex items-center gap-2">
                      <ProductThumbnail
                        skuId={matchedSku?.id}
                        name={matchedSku?.name ?? (row.itemName || 'Custom Item')}
                        category={matchedSku?.category ?? 'Kirana'}
                        unit={matchedSku?.unit ?? row.unit}
                        imageUrl={matchedSku?.imageUrl}
                        size="sm"
                      />
                      <select
                        value={row.skuId || '__custom__'}
                        onChange={(e) => handleSelectSku(row.key, e.target.value)}
                        className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs text-[#0B1F3A] bg-white focus:outline-none focus:border-[#1A73E8]"
                      >
                        {skus.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name} (₹{s.unitPrice}/{s.unit})
                          </option>
                        ))}
                        <option value="__custom__">+ Custom / Unlisted Item</option>
                      </select>
                    </div>
                    {!row.skuId && (
                      <input
                        type="text"
                        value={row.itemName}
                        onChange={(e) => updateRow(row.key, { itemName: e.target.value })}
                        placeholder="Enter custom item name..."
                        className="mt-1.5 w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs text-[#0B1F3A] focus:outline-none focus:border-[#1A73E8]"
                      />
                    )}
                  </div>

                  <div className="col-span-4 sm:col-span-2">
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">Qty</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={row.quantity}
                      onChange={(e) => {
                        const v = e.target.value.replace(/\D/g, '');
                        updateRow(row.key, { quantity: v });
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-mono tabular-nums text-[#0B1F3A] focus:outline-none focus:border-[#1A73E8]"
                    />
                  </div>

                  <div className="col-span-4 sm:col-span-2">
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Price (₹)
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={row.unitPrice}
                      onChange={(e) => {
                        const v = e.target.value.replace(/,/g, '');
                        if (v === '' || /^\d*(\.\d{0,2})?$/.test(v)) {
                          updateRow(row.key, { unitPrice: v });
                        }
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-mono tabular-nums text-[#0B1F3A] focus:outline-none focus:border-[#1A73E8]"
                    />
                  </div>

                  <div className="col-span-4 sm:col-span-3">
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Item Bill Status (₹{row.lineTotal.toLocaleString('en-IN')})
                    </label>
                    <button
                      type="button"
                      onClick={() => updateRow(row.key, { paid: !row.paid })}
                      className={`w-full py-1.5 px-2.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                        row.paid
                          ? 'border-[#0F9D58] bg-[#0F9D58]/10 text-[#0F9D58]'
                          : 'border-[#F4B400] bg-[#F4B400]/15 text-[#92400E]'
                      }`}
                    >
                      {row.paid ? 'Paid Now' : 'Not Paid (Khata)'}
                    </button>
                  </div>

                  <div className="col-span-12 sm:col-span-1 flex justify-end">
                    <button
                      type="button"
                      disabled={rows.length <= 1}
                      onClick={() => setRows((prev) => prev.filter((r) => r.key !== row.key))}
                      className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:text-[#DB4437] hover:border-[#DB4437]/40 disabled:opacity-35 cursor-pointer"
                      title="Remove item row"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                );
              })}
            </div>
          </div>

          {/* Partial Paid Amount Override & Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl border border-slate-200 bg-slate-50/70">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label htmlFor="bill-paid-amt" className="font-semibold text-[#0B1F3A]">
                  Amount Paid Now (₹)
                </label>
                {customPaidDraft !== null && (
                  <button
                    type="button"
                    onClick={() => setCustomPaidDraft(null)}
                    className="text-[11px] text-[#1A73E8] hover:underline cursor-pointer"
                  >
                    Sync with Paid items (₹{paidItemsSum})
                  </button>
                )}
              </div>
              <input
                id="bill-paid-amt"
                type="text"
                inputMode="decimal"
                value={customPaidDraft !== null ? customPaidDraft : String(paidItemsSum)}
                onChange={(e) => {
                  const v = e.target.value.replace(/,/g, '');
                  if (v === '' || /^\d*(\.\d{0,2})?$/.test(v)) {
                    setCustomPaidDraft(v);
                  }
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm font-mono tabular-nums font-semibold text-[#0F9D58] focus:outline-none focus:border-[#1A73E8]"
              />
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Optional note (e.g., Paid for medicine, groceries on Khata)..."
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-[#0B1F3A] focus:outline-none focus:border-[#1A73E8]"
              />
            </div>

            <div className="space-y-1.5 p-3 rounded-lg bg-white border border-slate-200">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Total Bill Amount</span>
                <span className="font-mono tabular-nums font-bold text-sm text-[#0B1F3A]">
                  ₹{billTotal.toLocaleString('en-IN')}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Paid Today ({paymentMethod})</span>
                <span className="font-mono tabular-nums font-semibold text-[#0F9D58]">
                  ₹{effectivePaid.toLocaleString('en-IN')}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Unpaid / Added to Khata</span>
                <span className="font-mono tabular-nums font-bold text-[#DB4437]">
                  ₹{remainingUnpaid.toLocaleString('en-IN')}
                </span>
              </div>
              <div className="pt-1.5 mt-1.5 border-t border-slate-100 flex items-center justify-between">
                <span className="text-slate-500">Overall Bill Status</span>
                <span
                  className={`font-semibold ${
                    remainingUnpaid === 0
                      ? 'text-[#0F9D58]'
                      : effectivePaid > 0
                      ? 'text-[#B45309]'
                      : 'text-[#DB4437]'
                  }`}
                >
                  {billStatusLabel}
                </span>
              </div>
              {selectedCustomer && !selectedCustomer.cashUpiOnly && remainingUnpaid > 0 && (
                <div className="text-[11px] text-slate-500 pt-0.5 font-mono tabular-nums">
                  Projected Due: ₹{(selectedCustomer.pendingDue + remainingUnpaid).toLocaleString('en-IN')} / Limit ₹
                  {selectedCustomer.creditLimit.toLocaleString('en-IN')}
                </div>
              )}
            </div>
          </div>

          {(needsOverride || ownerOverride) && (
            <label className="flex items-center gap-2 p-3 rounded-lg border border-[#F4B400]/60 bg-[#F4B400]/10 text-[#0B1F3A] cursor-pointer">
              <input
                type="checkbox"
                checked={ownerOverride}
                onChange={(e) => setOwnerOverride(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span className="font-medium">
                Approve Shopkeeper Credit Limit Override for unpaid Khata amount
              </span>
            </label>
          )}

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
              disabled={!isValid || submitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F9D58] text-white font-semibold hover:bg-[#0c8549] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            >
              <Receipt className="w-3.5 h-3.5" />
              <span>{submitting ? 'Saving Bill...' : 'Save Bill & Update Khata'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
