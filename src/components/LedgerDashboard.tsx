import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Database,
  Download,
  FileSpreadsheet,
  FileText,
  IndianRupee,
  MessageSquare,
  Package,
  PackagePlus,
  Pencil,
  Plus,
  Receipt,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type { CustomerKhata, LedgerStatus, SkuItem, VaniOpsState } from '../types/vaniops';
import {
  CustomerAvatar,
  hasCustomCustomerPhoto,
  resolveCustomerImageSrc,
} from './CustomerAvatar';
import { ProductThumbnail, resolveProductImageSrc } from './ProductThumbnail';

const ITEMS_PER_PAGE = 10;

type DashboardTab = 'ledger' | 'catalog' | 'khata' | 'audit';

interface LedgerDashboardProps {
  state: VaniOpsState;
  onPreviewWhatsApp: (customer: CustomerKhata) => void;
  onRestockSku: (skuId: string, quantity?: number) => Promise<void> | void;
  onOpenAddCustomer: () => void;
  onOpenAddProduct: () => void;
  onOpenRecordBill: () => void;
  onOpenWalkInCredit: () => void;
  onUpdateCustomerLimit: (customerId: string, creditLimit: number) => Promise<void>;
  onUpdateCustomerDue: (customerId: string, pendingDue: number) => Promise<void>;
  onUpdateSkuPrice: (skuId: string, unitPrice: number) => Promise<void>;
}

function renderLedgerStatus(status: LedgerStatus) {
  if (status === 'Synced') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#0F9D58]">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span>Synced</span>
      </span>
    );
  }
  if (status === 'Guardrail Blocked') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#DB4437]">
        <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
        <span>Guardrail Blocked</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
      <RotateCcw className="w-3.5 h-3.5 shrink-0" />
      <span>Undone</span>
    </span>
  );
}

function PaginationBar({
  currentPage,
  totalItems,
  pageSize,
  itemLabel,
  onPageChange,
}: {
  currentPage: number;
  totalItems: number;
  pageSize: number;
  itemLabel: string;
  onPageChange: (page: number) => void;
}) {
  if (totalItems === 0) return null;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const startIdx = (currentPage - 1) * pageSize + 1;
  const endIdx = Math.min(totalItems, currentPage * pageSize);

  return (
    <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 text-xs">
      <span className="text-slate-600 font-mono tabular-nums">
        Showing {startIdx}–{endIdx} of {totalItems} {itemLabel}
      </span>
      <div
        className="flex items-center gap-1"
        role="navigation"
        aria-label={`${itemLabel} pagination`}
      >
        <button
          type="button"
          disabled={currentPage <= 1}
          onClick={() => onPageChange(currentPage - 1)}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 bg-white text-slate-700 hover:border-[#1A73E8] hover:text-[#1A73E8] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
          <span>Prev</span>
        </button>
        {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((pageNum) => (
          <button
            key={pageNum}
            type="button"
            onClick={() => onPageChange(pageNum)}
            aria-current={pageNum === currentPage ? 'page' : undefined}
            className={`min-w-[28px] px-2 py-1 rounded-md font-mono tabular-nums font-medium transition-colors cursor-pointer ${
              pageNum === currentPage
                ? 'bg-[#1A73E8] text-white'
                : 'border border-slate-200 bg-white text-slate-700 hover:border-[#1A73E8] hover:text-[#1A73E8]'
            }`}
          >
            {pageNum}
          </button>
        ))}
        <button
          type="button"
          disabled={currentPage >= totalPages}
          onClick={() => onPageChange(currentPage + 1)}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 bg-white text-slate-700 hover:border-[#1A73E8] hover:text-[#1A73E8] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
        >
          <span>Next</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

export function LedgerDashboard({
  state,
  onPreviewWhatsApp,
  onRestockSku,
  onOpenAddCustomer,
  onOpenAddProduct,
  onOpenRecordBill,
  onOpenWalkInCredit,
  onUpdateCustomerLimit,
  onUpdateCustomerDue,
  onUpdateSkuPrice,
}: LedgerDashboardProps) {
  const [activeTab, setActiveTab] = useState<DashboardTab>('ledger');
  const [ledgerFilter, setLedgerFilter] = useState('');
  const [skuSearch, setSkuSearch] = useState('');
  const [skuPage, setSkuPage] = useState(1);
  const [customerSearch, setCustomerSearch] = useState('');
  const [customerPage, setCustomerPage] = useState(1);
  const [customerCategoryFilter, setCustomerCategoryFilter] = useState<
    'all' | 'due' | 'overdue' | 'cleared'
  >('all');
  const [editingLimitId, setEditingLimitId] = useState<string | null>(null);
  const [limitDraft, setLimitDraft] = useState('');
  const [editingDueId, setEditingDueId] = useState<string | null>(null);
  const [dueDraft, setDueDraft] = useState('');
  const [editingPriceSkuId, setEditingPriceSkuId] = useState<string | null>(null);
  const [priceDraft, setPriceDraft] = useState('');
  const [editingRestockSkuId, setEditingRestockSkuId] = useState<string | null>(null);
  const [restockDraft, setRestockDraft] = useState('');
  const [auditView, setAuditView] = useState<'excel' | 'tools'>('excel');
  const [isDownloadingExcel, setIsDownloadingExcel] = useState(false);
  const [excelDownloadError, setExcelDownloadError] = useState<string | null>(null);
  const [previewSku, setPreviewSku] = useState<SkuItem | null>(null);
  const [previewCustomer, setPreviewCustomer] = useState<CustomerKhata | null>(null);

  const handleDownloadExcel = async () => {
    setExcelDownloadError(null);
    setIsDownloadingExcel(true);
    try {
      const res = await fetch('/api/audit/excel?format=base64', { cache: 'no-store' });
      const data = (await res.json()) as {
        filename?: string;
        mimeType?: string;
        base64?: string;
        error?: string;
      };
      if (!res.ok || !data.base64) {
        throw new Error(data.error || 'Could not generate Excel workbook.');
      }

      const binaryStr = window.atob(data.base64);
      const bytes = new Uint8Array(binaryStr.length);
      for (let i = 0; i < binaryStr.length; i += 1) {
        bytes[i] = binaryStr.charCodeAt(i);
      }

      // Verify OOXML ZIP magic header (PK\x03\x04) before saving
      if (bytes.length < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b || bytes[2] !== 0x03 || bytes[3] !== 0x04) {
        throw new Error('Downloaded workbook failed Excel ZIP format verification.');
      }

      const blob = new Blob([bytes], {
        type:
          data.mimeType ||
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = data.filename || 'vaniops-audit-history.xlsx';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
    } catch (err) {
      setExcelDownloadError(
        err instanceof Error ? err.message : 'Excel download failed. Please retry.'
      );
    } finally {
      setIsDownloadingExcel(false);
    }
  };

  const totalPendingKhata = useMemo(
    () => state.customers.reduce((acc, c) => acc + c.pendingDue, 0),
    [state.customers]
  );

  const lowStockCount = useMemo(
    () => state.skus.filter((s) => s.stock <= s.minThreshold).length,
    [state.skus]
  );

  const walkInCustomer = useMemo(
    () => state.customers.find((c) => c.cashUpiOnly) ?? null,
    [state.customers]
  );

  const filteredLedger = useMemo(() => {
    const q = ledgerFilter.trim().toLowerCase();
    if (!q) return state.ledger;
    return state.ledger.filter(
      (row) =>
        row.customerId.toLowerCase().includes(q) ||
        row.customerName.toLowerCase().includes(q) ||
        row.itemsSummary.toLowerCase().includes(q) ||
        row.mode.toLowerCase().includes(q) ||
        row.status.toLowerCase().includes(q)
    );
  }, [state.ledger, ledgerFilter]);

  const filteredSkus = useMemo(() => {
    const q = skuSearch.trim().toLowerCase();
    if (!q) return state.skus;
    return state.skus.filter(
      (sku) =>
        sku.name.toLowerCase().includes(q) ||
        sku.category.toLowerCase().includes(q) ||
        sku.unit.toLowerCase().includes(q)
    );
  }, [state.skus, skuSearch]);

  const customerCategoryCounts = useMemo(() => {
    let due = 0;
    let overdue = 0;
    let cleared = 0;
    for (const cust of state.customers) {
      if (cust.cashUpiOnly) continue;
      if (cust.pendingDue > 0) due += 1;
      if (cust.creditLimit > 0 && cust.pendingDue > cust.creditLimit) overdue += 1;
      if (cust.pendingDue === 0) cleared += 1;
    }
    return {
      all: state.customers.length,
      due,
      overdue,
      cleared,
    };
  }, [state.customers]);

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    const compactQ = q.replace(/[\s-]/g, '');
    return state.customers.filter((cust) => {
      if (customerCategoryFilter === 'due' && (cust.cashUpiOnly || cust.pendingDue <= 0)) {
        return false;
      }
      if (
        customerCategoryFilter === 'overdue' &&
        (cust.cashUpiOnly || cust.creditLimit <= 0 || cust.pendingDue <= cust.creditLimit)
      ) {
        return false;
      }
      if (customerCategoryFilter === 'cleared' && (cust.cashUpiOnly || cust.pendingDue !== 0)) {
        return false;
      }
      if (!q) return true;
      return (
        cust.id.toLowerCase().includes(q) ||
        cust.id.toLowerCase().replace(/[\s-]/g, '').includes(compactQ) ||
        cust.name.toLowerCase().includes(q) ||
        cust.phone.toLowerCase().includes(q)
      );
    });
  }, [state.customers, customerSearch, customerCategoryFilter]);

  const totalSkuPages = Math.max(1, Math.ceil(filteredSkus.length / ITEMS_PER_PAGE));
  const safeSkuPage = Math.min(skuPage, totalSkuPages);
  const paginatedSkus = useMemo(
    () =>
      filteredSkus.slice(
        (safeSkuPage - 1) * ITEMS_PER_PAGE,
        safeSkuPage * ITEMS_PER_PAGE
      ),
    [filteredSkus, safeSkuPage]
  );

  const totalCustomerPages = Math.max(1, Math.ceil(filteredCustomers.length / ITEMS_PER_PAGE));
  const safeCustomerPage = Math.min(customerPage, totalCustomerPages);
  const paginatedCustomers = useMemo(
    () =>
      filteredCustomers.slice(
        (safeCustomerPage - 1) * ITEMS_PER_PAGE,
        safeCustomerPage * ITEMS_PER_PAGE
      ),
    [filteredCustomers, safeCustomerPage]
  );

  return (
    <section
      aria-label="Live Enterprise Ledger and Inventory Dashboard"
      className="flex flex-col gap-4 h-full"
    >
      {/* Top 4 KPI Cards */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Today&apos;s Cash / UPI</span>
            <IndianRupee className="w-4 h-4 text-[#0F9D58]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-[#0B1F3A] font-mono tabular-nums">
            ₹{state.todaysCashUpiSales.toLocaleString('en-IN')}
          </div>
          <div className="mt-1 text-[11px] text-[#0F9D58] font-medium">
            Verified counter &amp; field receipts
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Total Pending Khata</span>
            <Users className="w-4 h-4 text-[#1A73E8]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-[#0B1F3A] font-mono tabular-nums">
            ₹{totalPendingKhata.toLocaleString('en-IN')}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            Across {state.customers.filter((c) => c.pendingDue > 0).length} active accounts
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Low-Stock Alerts</span>
            <AlertTriangle
              className={`w-4 h-4 ${lowStockCount > 0 ? 'text-[#D97706]' : 'text-[#0F9D58]'}`}
            />
          </div>
          <div
            className={`mt-2 text-2xl font-bold font-mono tabular-nums ${
              lowStockCount > 0 ? 'text-[#B45309]' : 'text-[#0B1F3A]'
            }`}
          >
            {lowStockCount}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            {lowStockCount > 0 ? 'Reorder alerts queued' : 'All SKUs above threshold'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Grounded SKUs Active</span>
            <Database className="w-4 h-4 text-[#1A73E8]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-[#0B1F3A] font-mono tabular-nums">
            {state.skus.length}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            Pharmacy &amp; Kirana catalog synced
          </div>
        </div>
      </div>

      {/* Tabbed Enterprise Workspace */}
      <div className="flex-1 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
        {/* Tab Bar */}
        <div className="px-4 pt-3 border-b border-slate-200 bg-slate-50/70 flex items-center gap-1 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('ledger')}
            className={`inline-flex items-center gap-2 px-3.5 py-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'ledger'
                ? 'border-[#1A73E8] text-[#1A73E8] bg-white rounded-t-lg'
                : 'border-transparent text-slate-600 hover:text-[#0B1F3A]'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Live Transaction &amp; Khata Ledger</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('catalog')}
            className={`inline-flex items-center gap-2 px-3.5 py-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'catalog'
                ? 'border-[#1A73E8] text-[#1A73E8] bg-white rounded-t-lg'
                : 'border-transparent text-slate-600 hover:text-[#0B1F3A]'
            }`}
          >
            <Package className="w-3.5 h-3.5" />
            <span>Grounded SKU Catalog &amp; Stock</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('khata')}
            className={`inline-flex items-center gap-2 px-3.5 py-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'khata'
                ? 'border-[#1A73E8] text-[#1A73E8] bg-white rounded-t-lg'
                : 'border-transparent text-slate-600 hover:text-[#0B1F3A]'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Customer Khata &amp; Credit Rules</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('audit')}
            className={`inline-flex items-center gap-2 px-3.5 py-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'audit'
                ? 'border-[#1A73E8] text-[#1A73E8] bg-white rounded-t-lg'
                : 'border-transparent text-slate-600 hover:text-[#0B1F3A]'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Gemini Enterprise Grounding &amp; Audit Log</span>
          </button>
        </div>

        {/* Tab 1: Live Transaction & Khata Ledger */}
        {activeTab === 'ledger' && (
          <div className="flex-1 flex flex-col">
            <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[200px] max-w-xs">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={ledgerFilter}
                  onChange={(e) => setLedgerFilter(e.target.value)}
                  placeholder="Filter by party, SKU, or mode..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-[#1A73E8]"
                />
              </div>
              <div className="flex items-center gap-3">
                <span className="text-xs text-slate-500 font-mono tabular-nums">
                  {filteredLedger.length} entries
                </span>
                <button
                  type="button"
                  onClick={onOpenRecordBill}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F9D58] text-white text-xs font-semibold hover:bg-[#0c8549] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Receipt className="w-3.5 h-3.5" />
                  <span>New Itemized Bill</span>
                </button>
              </div>
            </div>

            <div className="overflow-x-auto flex-1">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 px-4">Timestamp</th>
                    <th className="py-2.5 px-3">Customer / Party</th>
                    <th className="py-2.5 px-3">Items &amp; Qty</th>
                    <th className="py-2.5 px-3">Mode</th>
                    <th className="py-2.5 px-3 text-right">Amount (₹)</th>
                    <th className="py-2.5 px-3 text-right">New Balance (₹)</th>
                    <th className="py-2.5 px-4 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredLedger.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-slate-500">
                        No ledger transactions match &ldquo;{ledgerFilter}&rdquo;.
                      </td>
                    </tr>
                  ) : (
                    filteredLedger.map((row) => (
                      <tr
                        key={row.id}
                        className={`hover:bg-slate-50/80 transition-colors ${
                          row.status === 'Undone' ? 'opacity-55' : ''
                        } ${row.status === 'Guardrail Blocked' ? 'bg-[#DB4437]/[0.03]' : ''}`}
                      >
                        <td className="py-3 px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                          {row.timestamp}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className="font-medium text-[#0B1F3A]">{row.customerName}</div>
                          <div className="text-[11px] font-mono text-slate-500">{row.customerId}</div>
                        </td>
                        <td className="py-3 px-3 text-slate-700">
                          <div>{row.itemsSummary}</div>
                          {row.note && (
                            <div className="text-[11px] text-slate-500 mt-0.5">{row.note}</div>
                          )}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className="font-medium text-slate-700">{row.mode}</div>
                          {row.billStatus && (
                            <div
                              className={`text-[11px] font-semibold ${
                                row.billStatus === 'Paid'
                                  ? 'text-[#0F9D58]'
                                  : row.billStatus === 'Partial'
                                  ? 'text-[#B45309]'
                                  : 'text-[#DB4437]'
                              }`}
                            >
                              {row.billStatus}
                              {row.billStatus === 'Partial' &&
                              row.paidAmount !== undefined &&
                              row.unpaidAmount !== undefined
                                ? ` (₹${row.paidAmount} / Due ₹${row.unpaidAmount})`
                                : ''}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-[#0B1F3A] whitespace-nowrap">
                          {row.amount > 0 ? `₹${row.amount.toLocaleString('en-IN')}` : '—'}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          ₹{row.newBalance.toLocaleString('en-IN')}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {renderLedgerStatus(row.status)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Tab 2: Grounded SKU Catalog & Stock */}
        {activeTab === 'catalog' && (
          <div className="flex-1 flex flex-col">
            <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[200px] max-w-xs">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={skuSearch}
                  onChange={(e) => {
                    setSkuSearch(e.target.value);
                    setSkuPage(1);
                  }}
                  placeholder="Filter by product, category, or unit..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-[#1A73E8]"
                />
              </div>
              <div className="flex items-center gap-3">
                <span className="text-xs text-slate-500 font-mono tabular-nums">
                  {filteredSkus.length} items
                </span>
                <button
                  type="button"
                  onClick={onOpenAddProduct}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1A73E8] text-white text-xs font-semibold hover:bg-[#155ec2] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <PackagePlus className="w-3.5 h-3.5" />
                  <span>Add Product</span>
                </button>
              </div>
            </div>

            <div className="overflow-x-auto flex-1">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 px-4">SKU Item</th>
                    <th className="py-2.5 px-3">Unit</th>
                    <th className="py-2.5 px-3 text-right">Unit Price (₹)</th>
                    <th className="py-2.5 px-3 text-right">Current Stock</th>
                    <th className="py-2.5 px-3 text-right">Reorder Threshold</th>
                    <th className="py-2.5 px-4 text-right">Stock Health / Restock</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredSkus.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-slate-500">
                        No products match &ldquo;{skuSearch}&rdquo;.
                      </td>
                    </tr>
                  ) : (
                    paginatedSkus.map((sku) => {
                      const isLow = sku.stock <= sku.minThreshold;
                      const isEditingRestock = editingRestockSkuId === sku.id;
                      const isEditingPrice = editingPriceSkuId === sku.id;
                      const submitCustomRestock = async () => {
                        const qty = Math.round(Number(restockDraft));
                        if (Number.isFinite(qty) && qty >= 1 && qty <= 10_000) {
                          await onRestockSku(sku.id, qty);
                        }
                        setEditingRestockSkuId(null);
                      };
                      const submitPriceEdit = async () => {
                        const nextPrice = Number(priceDraft);
                        if (Number.isFinite(nextPrice) && nextPrice > 0 && nextPrice <= 1_000_000) {
                          await onUpdateSkuPrice(sku.id, Math.round(nextPrice * 100) / 100);
                        }
                        setEditingPriceSkuId(null);
                      };

                      return (
                        <tr
                          key={sku.id}
                          className={`hover:bg-slate-50/80 transition-colors ${
                            isLow ? 'bg-[#F4B400]/[0.06]' : ''
                          }`}
                        >
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-3">
                              <ProductThumbnail
                                skuId={sku.id}
                                name={sku.name}
                                category={sku.category}
                                unit={sku.unit}
                                imageUrl={sku.imageUrl}
                                size="md"
                                onClick={() => setPreviewSku(sku)}
                              />
                              <div>
                                <div className="font-semibold text-[#0B1F3A]">{sku.name}</div>
                                <div className="text-[11px] text-slate-500">{sku.category}</div>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-3 text-slate-600">{sku.unit}</td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums font-medium text-[#0B1F3A] whitespace-nowrap">
                            {isEditingPrice ? (
                              <div className="inline-flex items-center justify-end gap-1">
                                <span className="text-[11px] font-mono text-slate-500">₹</span>
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  autoFocus
                                  value={priceDraft}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    if (val === '' || /^\d*(\.\d{0,2})?$/.test(val)) {
                                      setPriceDraft(val);
                                    }
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      void submitPriceEdit();
                                    } else if (e.key === 'Escape') {
                                      setEditingPriceSkuId(null);
                                    }
                                  }}
                                  className="w-20 px-2 py-1 text-xs font-mono tabular-nums border border-[#1A73E8] rounded bg-white text-[#0B1F3A] focus:outline-none text-right"
                                  aria-label={`Edit unit price for ${sku.name}`}
                                />
                                <button
                                  type="button"
                                  onClick={() => void submitPriceEdit()}
                                  className="p-1 rounded bg-[#0F9D58] text-white hover:bg-[#0c8549] cursor-pointer"
                                  title={`Save unit price for ${sku.name}`}
                                >
                                  <Check className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingPriceSkuId(null)}
                                  className="p-1 rounded border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 cursor-pointer"
                                  title="Cancel"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center justify-end gap-1.5">
                                <span>₹{sku.unitPrice.toLocaleString('en-IN')}</span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingPriceSkuId(sku.id);
                                    setPriceDraft(String(sku.unitPrice));
                                  }}
                                  className="p-1 rounded text-slate-400 hover:text-[#1A73E8] hover:bg-slate-100 transition-colors cursor-pointer"
                                  title={`Edit daily unit price for ${sku.name}`}
                                  aria-label={`Edit daily unit price for ${sku.name}`}
                                >
                                  <Pencil className="w-3 h-3" />
                                </button>
                              </div>
                            )}
                          </td>
                          <td
                            className={`py-3 px-3 text-right font-mono tabular-nums font-bold ${
                              isLow ? 'text-[#B45309]' : 'text-[#0B1F3A]'
                            }`}
                          >
                            {sku.stock} {sku.unit}s
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-500">
                            {sku.minThreshold}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-2">
                              {isLow || sku.reorderQueued ? (
                                <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#B45309]">
                                  <AlertTriangle className="w-3.5 h-3.5 text-[#F4B400]" />
                                  <span>Reorder Alert Queued</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-xs font-medium text-[#0F9D58]">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>Healthy</span>
                                </span>
                              )}

                              {isEditingRestock ? (
                                <div className="inline-flex items-center gap-1">
                                  <span className="text-[11px] font-mono font-semibold text-[#1A73E8]">
                                    +
                                  </span>
                                  <input
                                    type="number"
                                    min={1}
                                    max={10000}
                                    step={1}
                                    autoFocus
                                    value={restockDraft}
                                    onChange={(e) => setRestockDraft(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.preventDefault();
                                        void submitCustomRestock();
                                      } else if (e.key === 'Escape') {
                                        setEditingRestockSkuId(null);
                                      }
                                    }}
                                    className="w-16 px-2 py-1 text-xs font-mono tabular-nums border border-[#1A73E8] rounded bg-white text-[#0B1F3A] focus:outline-none"
                                    aria-label={`Restock quantity to add for ${sku.name}`}
                                    placeholder="Qty"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => void submitCustomRestock()}
                                    className="p-1 rounded bg-[#0F9D58] text-white hover:bg-[#0c8549] cursor-pointer"
                                    title={`Add restock count to ${sku.name}`}
                                  >
                                    <Check className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingRestockSkuId(null)}
                                    className="p-1 rounded border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 cursor-pointer"
                                    title="Cancel"
                                  >
                                    <X className="w-3 h-3" />
                                  </button>
                                </div>
                              ) : (
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => void onRestockSku(sku.id, 10)}
                                    className="inline-flex items-center gap-0.5 px-2 py-1 rounded border border-slate-200 bg-white text-[11px] font-medium font-mono tabular-nums text-[#0B1F3A] hover:border-[#1A73E8] hover:text-[#1A73E8] transition-colors cursor-pointer"
                                    title={`Quick restock +10 ${sku.unit}s`}
                                  >
                                    <Plus className="w-3 h-3" />
                                    <span>10</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingRestockSkuId(sku.id);
                                      setRestockDraft('10');
                                    }}
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 bg-white text-[11px] font-medium text-[#1A73E8] hover:border-[#1A73E8] hover:bg-[#1A73E8]/[0.04] transition-colors cursor-pointer"
                                    title={`Edit restock count for ${sku.name}`}
                                    aria-label={`Edit restock count for ${sku.name}`}
                                  >
                                    <Pencil className="w-3 h-3" />
                                    <span>Edit</span>
                                  </button>
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            <PaginationBar
              currentPage={safeSkuPage}
              totalItems={filteredSkus.length}
              pageSize={ITEMS_PER_PAGE}
              itemLabel="items"
              onPageChange={setSkuPage}
            />
          </div>
        )}

        {/* Tab 3: Customer Khata & Credit Rules */}
        {activeTab === 'khata' && (
          <div className="flex-1 flex flex-col">
            <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[240px]">
                <div className="relative flex-1 min-w-[200px] max-w-xs">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={customerSearch}
                    onChange={(e) => {
                      setCustomerSearch(e.target.value);
                      setCustomerPage(1);
                    }}
                    placeholder="Search ID (CUST-104) or name..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-[#1A73E8]"
                  />
                </div>

                <div
                  className="flex items-center gap-1 p-1 rounded-lg bg-slate-100"
                  role="group"
                  aria-label="Filter Khata customers by status"
                >
                  {(
                    [
                      { id: 'all', label: `All (${customerCategoryCounts.all})` },
                      { id: 'due', label: `Due (${customerCategoryCounts.due})` },
                      { id: 'overdue', label: `Overdue (${customerCategoryCounts.overdue})` },
                      { id: 'cleared', label: `Cleared (${customerCategoryCounts.cleared})` },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setCustomerCategoryFilter(item.id);
                        setCustomerPage(1);
                      }}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        customerCategoryFilter === item.id
                          ? 'bg-white text-[#0B1F3A] shadow-xs'
                          : 'text-slate-600 hover:text-[#0B1F3A]'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={onOpenAddCustomer}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1A73E8] text-white text-xs font-semibold hover:bg-[#155ec2] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Add Customer</span>
              </button>
            </div>

            {/* Walk-in Customer Credit Section (Always visible across filters/pagination) */}
            <div className="px-4 py-2.5 border-b border-slate-100 bg-[#0F9D58]/[0.05] flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Wallet className="w-4 h-4 text-[#0F9D58] shrink-0" />
                <span className="font-semibold text-[#0B1F3A]">
                  Walk-in Customer ({walkInCustomer?.id ?? 'CUST-100'})
                </span>
                <span className="text-slate-400" aria-hidden="true">·</span>
                <span className="text-slate-600">Credited Receipts:</span>
                <span className="font-mono tabular-nums font-bold text-[#0F9D58]">
                  ₹{(walkInCustomer?.totalCredited ?? 0).toLocaleString('en-IN')}
                </span>
              </div>
              <button
                type="button"
                onClick={onOpenWalkInCredit}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F9D58] text-white text-xs font-semibold hover:bg-[#0c8549] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Walk-in Amount</span>
              </button>
            </div>

            <div className="overflow-x-auto flex-1">
              <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-4">Customer ID</th>
                  <th className="py-2.5 px-3">Customer / Party</th>
                  <th className="py-2.5 px-3 text-right">Pending Due (₹)</th>
                  <th className="py-2.5 px-3 text-right">Credit Limit (₹)</th>
                  <th className="py-2.5 px-3">Utilization</th>
                  <th className="py-2.5 px-3">Last Payment</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredCustomers.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-500">
                      No customers match &ldquo;{customerSearch}&rdquo;.
                    </td>
                  </tr>
                ) : (
                  paginatedCustomers.map((cust) => {
                    const rawPct =
                      cust.creditLimit > 0
                        ? Math.round((cust.pendingDue / cust.creditLimit) * 100)
                        : 0;
                    const barWidthPct = Math.min(100, Math.max(0, rawPct));
                    const isOverdue =
                      !cust.cashUpiOnly &&
                      cust.creditLimit > 0 &&
                      cust.pendingDue > cust.creditLimit;
                    const isCleared = !cust.cashUpiOnly && cust.pendingDue === 0;
                    const nearLimit = !isOverdue && rawPct >= 80;
                    const isEditing = editingLimitId === cust.id;
                    return (
                      <tr key={cust.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-4 font-mono tabular-nums font-semibold text-[#1A73E8] whitespace-nowrap">
                          {cust.id}
                        </td>
                        <td className="py-3 px-3">
                          <div className="flex items-center gap-2.5">
                            <CustomerAvatar
                              customerId={cust.id}
                              name={cust.name}
                              imageUrl={cust.imageUrl}
                              cashUpiOnly={cust.cashUpiOnly}
                              size="md"
                              onClick={() => setPreviewCustomer(cust)}
                            />
                            <div className="min-w-0">
                              <div className="font-semibold text-[#0B1F3A]">{cust.name}</div>
                              <div className="text-[11px] text-slate-500">
                                <span className="font-mono">{cust.phone}</span>
                                <span className="mx-1.5" aria-hidden="true">·</span>
                                <span>{cust.preferredLang}</span>
                              </div>
                            </div>
                          </div>
                        </td>
                        <td
                          className={`py-3 px-3 text-right font-mono tabular-nums font-bold whitespace-nowrap ${
                            isOverdue || nearLimit
                              ? 'text-[#DB4437]'
                              : isCleared
                              ? 'text-[#0F9D58]'
                              : 'text-[#0B1F3A]'
                          }`}
                        >
                          {cust.cashUpiOnly ? (
                            <div className="text-right">
                              <div className="text-[#0F9D58] font-bold">
                                Credited ₹{(cust.totalCredited ?? 0).toLocaleString('en-IN')}
                              </div>
                              <div className="text-[11px] font-normal text-slate-500">
                                ₹0 Khata due
                              </div>
                            </div>
                          ) : editingDueId === cust.id ? (
                            <div className="inline-flex items-center justify-end gap-1">
                              <input
                                type="number"
                                min={0}
                                step={10}
                                value={dueDraft}
                                onChange={(e) => setDueDraft(e.target.value)}
                                className="w-20 px-2 py-1 text-xs font-mono tabular-nums border border-[#1A73E8] rounded bg-white text-[#0B1F3A] focus:outline-none"
                                aria-label={`Update pending due for ${cust.id}`}
                              />
                              <button
                                type="button"
                                onClick={async () => {
                                  const nextVal = Number(dueDraft);
                                  if (Number.isFinite(nextVal) && nextVal >= 0) {
                                    await onUpdateCustomerDue(cust.id, nextVal);
                                  }
                                  setEditingDueId(null);
                                }}
                                className="p-1 rounded bg-[#0F9D58] text-white hover:bg-[#0c8549] cursor-pointer"
                                title="Save pending due"
                              >
                                <Check className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingDueId(null)}
                                className="p-1 rounded border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 cursor-pointer"
                                title="Cancel"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <span>₹{cust.pendingDue.toLocaleString('en-IN')}</span>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingDueId(cust.id);
                                  setDueDraft(String(cust.pendingDue));
                                }}
                                className="p-1 rounded text-slate-400 hover:text-[#1A73E8] hover:bg-slate-100 transition-colors cursor-pointer"
                                title={`Update pending due for ${cust.id}`}
                                aria-label={`Update pending due for ${cust.id}`}
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          {cust.cashUpiOnly ? (
                            'Cash/UPI Only'
                          ) : isEditing ? (
                            <div className="inline-flex items-center justify-end gap-1">
                              <input
                                type="number"
                                min={0}
                                step={100}
                                value={limitDraft}
                                onChange={(e) => setLimitDraft(e.target.value)}
                                className="w-20 px-2 py-1 text-xs font-mono tabular-nums border border-[#1A73E8] rounded bg-white text-[#0B1F3A] focus:outline-none"
                                aria-label={`New credit limit for ${cust.id}`}
                              />
                              <button
                                type="button"
                                onClick={async () => {
                                  const nextVal = Number(limitDraft);
                                  if (Number.isFinite(nextVal) && nextVal >= 0) {
                                    await onUpdateCustomerLimit(cust.id, nextVal);
                                  }
                                  setEditingLimitId(null);
                                }}
                                className="p-1 rounded bg-[#0F9D58] text-white hover:bg-[#0c8549] cursor-pointer"
                                title="Save credit limit"
                              >
                                <Check className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingLimitId(null)}
                                className="p-1 rounded border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 cursor-pointer"
                                title="Cancel"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <span>₹{cust.creditLimit.toLocaleString('en-IN')}</span>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingLimitId(cust.id);
                                  setLimitDraft(String(cust.creditLimit));
                                }}
                                className="p-1 rounded text-slate-400 hover:text-[#1A73E8] hover:bg-slate-100 transition-colors cursor-pointer"
                                title={`Edit limit for ${cust.id}`}
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 min-w-[140px]">
                          {cust.cashUpiOnly ? (
                            <span className="text-[11px] font-medium text-[#0F9D58]">
                              Walk-in Pool · Cash/UPI
                            </span>
                          ) : (
                            <div className="space-y-1">
                              <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${
                                    isOverdue || rawPct >= 95
                                      ? 'bg-[#DB4437]'
                                      : rawPct >= 75
                                      ? 'bg-[#F4B400]'
                                      : 'bg-[#0F9D58]'
                                  }`}
                                  style={{ width: `${barWidthPct}%` }}
                                />
                              </div>
                              <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
                                <span
                                  className={`font-sans font-semibold ${
                                    isOverdue
                                      ? 'text-[#DB4437]'
                                      : nearLimit
                                      ? 'text-[#B45309]'
                                      : isCleared
                                      ? 'text-[#0F9D58]'
                                      : 'text-[#0B1F3A]'
                                  }`}
                                >
                                  {isOverdue
                                    ? 'Overdue'
                                    : nearLimit
                                    ? 'Near Limit'
                                    : isCleared
                                    ? 'Cleared'
                                    : 'Active Due'}
                                </span>
                                <span className="text-slate-500">{rawPct}% used</span>
                              </div>
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                          {cust.lastPaymentDate}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {cust.cashUpiOnly ? (
                            <button
                              type="button"
                              onClick={onOpenWalkInCredit}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#0F9D58]/40 bg-[#0F9D58]/[0.06] text-xs font-semibold text-[#0F9D58] hover:bg-[#0F9D58] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>Add Amount</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onPreviewWhatsApp(cust)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-[#1A73E8] hover:border-[#1A73E8] hover:bg-[#1A73E8]/[0.04] transition-colors cursor-pointer whitespace-nowrap"
                            >
                              <MessageSquare className="w-3.5 h-3.5" />
                              <span>WhatsApp UPI</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
            </div>
            <PaginationBar
              currentPage={safeCustomerPage}
              totalItems={filteredCustomers.length}
              pageSize={ITEMS_PER_PAGE}
              itemLabel="customers"
              onPageChange={setCustomerPage}
            />
          </div>
        )}

        {/* Tab 4: Gemini Enterprise Grounding & Excel Audit Log */}
        {activeTab === 'audit' && (
          <div className="flex-1 flex flex-col overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-slate-50/40">
              <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100">
                <button
                  type="button"
                  onClick={() => setAuditView('excel')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                    auditView === 'excel'
                      ? 'bg-white text-[#0B1F3A] shadow-xs'
                      : 'text-slate-600 hover:text-[#0B1F3A]'
                  }`}
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-[#0F9D58]" />
                  <span>Excel Audit History ({state.excelAuditRows.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAuditView('tools')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                    auditView === 'tools'
                      ? 'bg-white text-[#0B1F3A] shadow-xs'
                      : 'text-slate-600 hover:text-[#0B1F3A]'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-[#1A73E8]" />
                  <span>Agent Tool Calls ({state.auditLog.length})</span>
                </button>
              </div>

              <button
                type="button"
                onClick={handleDownloadExcel}
                disabled={isDownloadingExcel}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F9D58] text-white text-xs font-semibold hover:bg-[#0c8549] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isDownloadingExcel ? 'Preparing .xlsx...' : 'Download Excel Audit (.xlsx)'}</span>
              </button>
            </div>

            {excelDownloadError && (
              <div className="px-4 py-2 bg-[#DB4437]/10 border-b border-[#DB4437]/30 text-xs text-[#B3261E] flex items-center justify-between gap-2">
                <span>{excelDownloadError}</span>
                <button
                  type="button"
                  onClick={() => setExcelDownloadError(null)}
                  className="text-xs font-semibold underline cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            )}

            {auditView === 'excel' ? (
              <div className="flex-1 overflow-auto">
                <div className="px-4 py-2 bg-slate-50/70 border-b border-slate-100 text-[11px] text-slate-600 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Synced to Excel workbook for <strong className="text-[#0B1F3A]">{state.shopProfile.shopName}</strong> ({state.shopProfile.shopkeeperName})
                  </span>
                  <span className="font-mono text-slate-500">
                    Logs transactions, new customers, limit edits, dues &amp; stock updates
                  </span>
                </div>

                {state.excelAuditRows.length === 0 ? (
                  <div className="py-12 text-center space-y-2 px-4">
                    <FileSpreadsheet className="w-8 h-8 text-slate-300 mx-auto" />
                    <div className="text-sm font-medium text-[#0B1F3A]">
                      No audit events logged yet in this session
                    </div>
                    <p className="text-xs text-slate-500 max-w-md mx-auto">
                      Every transaction, new customer registration, credit limit edit, dues update, or product addition is automatically stored in the Excel audit workbook.
                    </p>
                  </div>
                ) : (
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                        <th className="py-2.5 px-4">Time</th>
                        <th className="py-2.5 px-3">Event Type</th>
                        <th className="py-2.5 px-3">Customer / Target</th>
                        <th className="py-2.5 px-3">Details</th>
                        <th className="py-2.5 px-3">Status</th>
                        <th className="py-2.5 px-3 text-right">Prev → New</th>
                        <th className="py-2.5 px-4 text-right">Shopkeeper</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {state.excelAuditRows.map((row) => (
                        <tr key={row.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                            {row.timestamp}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <div className="font-semibold text-[#0B1F3A]">{row.eventType}</div>
                            <div className="text-[11px] text-slate-500">{row.source}</div>
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <div className="font-medium text-[#0B1F3A]">{row.customerName}</div>
                            <div className="text-[11px] font-mono text-slate-500">{row.customerId}</div>
                          </td>
                          <td className="py-2.5 px-3 text-slate-700 max-w-xs">{row.details}</td>
                          <td className="py-2.5 px-3 whitespace-nowrap font-medium text-slate-700">
                            {row.paymentStatus}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                            {row.previousValue} → {row.newValue}
                          </td>
                          <td className="py-2.5 px-4 text-right text-slate-600 whitespace-nowrap">
                            <div>{row.shopkeeperName}</div>
                            <div className="text-[11px] text-slate-400">{row.shopName}</div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {state.auditLog.length === 0 ? (
                  <div className="py-12 text-center space-y-2">
                    <ShieldCheck className="w-8 h-8 text-slate-300 mx-auto" />
                    <div className="text-sm font-medium text-[#0B1F3A]">
                      No agent tool calls recorded yet
                    </div>
                    <p className="text-xs text-slate-500 max-w-md mx-auto">
                      Start a Gemini Live voice session or run one of the Quick Demo Test Commands on the
                      left to inspect grounded SKU checks, credit limit guardrails, and ledger writes.
                    </p>
                  </div>
                ) : (
                  state.auditLog.map((entry) => (
                    <div
                      key={entry.id}
                      className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs">
                          <code className="font-mono font-semibold text-[#1A73E8]">
                            {entry.toolName}
                          </code>
                          <span className="text-slate-400" aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums text-slate-500">
                            {entry.timestamp}
                          </span>
                          <span className="text-slate-400" aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums text-slate-500">
                            {entry.latencyMs} ms
                          </span>
                        </div>

                        <span
                          className={`text-[11px] font-semibold ${
                            entry.verdict === 'GUARDRAIL_BLOCKED'
                              ? 'text-[#DB4437]'
                              : entry.verdict === 'REORDER_TRIGGERED'
                              ? 'text-[#B45309]'
                              : 'text-[#0F9D58]'
                          }`}
                        >
                          {entry.verdict}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[11px]">
                        <div className="p-2.5 rounded-lg bg-white border border-slate-200 overflow-x-auto">
                          <div className="font-medium text-slate-500 mb-1">Arguments</div>
                          <pre className="font-mono text-[#0B1F3A] whitespace-pre-wrap break-words">
                            {JSON.stringify(entry.args, null, 2)}
                          </pre>
                        </div>
                        <div className="p-2.5 rounded-lg bg-white border border-slate-200 overflow-x-auto">
                          <div className="font-medium text-slate-500 mb-1">Grounded Result</div>
                          <pre className="font-mono text-[#0B1F3A] whitespace-pre-wrap break-words">
                            {JSON.stringify(entry.result, null, 2)}
                          </pre>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Product Reference Image Preview Modal */}
      {previewSku && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0B1F3A]/55 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label={`Reference image for ${previewSku.name}`}
          onClick={() => setPreviewSku(null)}
        >
          <div
            className="w-full max-w-xs bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-[#0B1F3A] text-white">
              <div className="min-w-0">
                <div className="text-xs font-semibold truncate">{previewSku.name}</div>
                <div className="text-[11px] text-slate-300">
                  {previewSku.category} · ₹{previewSku.unitPrice}/{previewSku.unit}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPreviewSku(null)}
                className="text-slate-300 hover:text-white cursor-pointer"
                aria-label="Close product preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-slate-50 flex items-center justify-center">
              {resolveProductImageSrc(previewSku.id, previewSku.name, previewSku.imageUrl) ? (
                <img
                  src={resolveProductImageSrc(previewSku.id, previewSku.name, previewSku.imageUrl) ?? ''}
                  alt={`${previewSku.name} reference`}
                  referrerPolicy="no-referrer"
                  className="w-60 h-60 rounded-lg object-cover border border-slate-200 bg-white"
                />
              ) : (
                <div className="w-40 h-40 flex items-center justify-center">
                  <ProductThumbnail
                    skuId={previewSku.id}
                    name={previewSku.name}
                    category={previewSku.category}
                    unit={previewSku.unit}
                    imageUrl={previewSku.imageUrl}
                    size="lg"
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      {/* Customer Profile Photo Preview Modal */}
      {previewCustomer && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0B1F3A]/55 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label={`Profile photo for ${previewCustomer.name}`}
          onClick={() => setPreviewCustomer(null)}
        >
          <div
            className="w-full max-w-xs bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-[#0B1F3A] text-white">
              <div className="min-w-0">
                <div className="text-xs font-semibold truncate">{previewCustomer.name}</div>
                <div className="text-[11px] text-slate-300">
                  {previewCustomer.id} · {previewCustomer.phone}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPreviewCustomer(null)}
                className="text-slate-300 hover:text-white cursor-pointer"
                aria-label="Close customer profile preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 bg-slate-50 flex flex-col items-center justify-center gap-3">
              <img
                src={resolveCustomerImageSrc(
                  previewCustomer.id,
                  previewCustomer.name,
                  previewCustomer.imageUrl,
                  previewCustomer.cashUpiOnly
                )}
                alt={`${previewCustomer.name} profile`}
                referrerPolicy="no-referrer"
                className="w-56 h-56 rounded-full object-cover object-top border border-slate-200 bg-white"
              />
              <span className="text-[11px] text-slate-500">
                {hasCustomCustomerPhoto(previewCustomer.imageUrl)
                  ? 'Uploaded customer profile photo'
                  : 'AI customer profile portrait'}
              </span>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
