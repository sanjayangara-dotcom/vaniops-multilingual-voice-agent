export type OperationMode = 'counter' | 'field';

export type PaymentMode =
  | 'Cash'
  | 'UPI'
  | 'Khata'
  | 'Credit Payment'
  | 'Stock Adjustment'
  | 'Mixed (Paid + Khata)';

export type LedgerStatus = 'Synced' | 'Guardrail Blocked' | 'Undone';

export type BillPaymentStatus = 'Paid' | 'Partial' | 'Unpaid';

export interface ShopProfile {
  shopName: string;
  shopkeeperName: string;
  phone: string;
  upiId: string;
}

export interface SkuItem {
  id: string;
  name: string;
  aliases: string[];
  category: 'Pharmacy' | 'Kirana';
  unit: string;
  unitPrice: number;
  stock: number;
  minThreshold: number;
  reorderQueued: boolean;
  imageUrl?: string;
}

export interface CustomerKhata {
  id: string;
  name: string;
  aliases: string[];
  phone: string;
  pendingDue: number;
  creditLimit: number;
  preferredLang: string;
  lastPaymentDate: string;
  cashUpiOnly?: boolean;
  totalCredited?: number;
  imageUrl?: string;
}

export interface LedgerLineItem {
  skuId: string;
  skuName: string;
  unit: string;
  quantity: number; // positive = sold/deducted from stock, negative = returned/restocked
  unitPrice: number;
  lineTotal: number;
  paid?: boolean;
}

export interface LedgerEntry {
  id: string;
  timestamp: string;
  customerId: string;
  customerName: string;
  items: LedgerLineItem[];
  itemsSummary: string;
  mode: PaymentMode;
  amount: number;
  paidAmount?: number;
  unpaidAmount?: number;
  billStatus?: BillPaymentStatus;
  previousBalance: number;
  newBalance: number;
  status: LedgerStatus;
  note?: string;
  /** Snapshot used for clean rollback / modification */
  stockDeltas: Array<{ skuId: string; delta: number }>;
  balanceDelta: number;
  salesDelta: number;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  toolName:
    | 'verify_catalog_sku'
    | 'check_credit_limit'
    | 'update_khata_ledger'
    | 'adjust_inventory'
    | 'trigger_reorder_alert'
    | 'modify_last_transaction'
    | 'get_customer_khata'
    | 'approve_credit_override'
    | 'register_customer'
    | 'update_customer_limit'
    | 'register_sku'
    | 'record_itemized_bill'
    | 'update_customer_due'
    | 'update_sku_price'
    | 'credit_walkin_payment'
    | 'get_inventory_stock';
  args: Record<string, unknown>;
  verdict: 'PASSED' | 'GUARDRAIL_BLOCKED' | 'REORDER_TRIGGERED' | 'OVERRIDDEN' | 'MODIFIED';
  result: Record<string, unknown>;
  latencyMs: number;
}

export interface ExcelAuditRow {
  id: string;
  timestamp: string;
  isoDate: string;
  shopName: string;
  shopkeeperName: string;
  eventType:
    | 'Transaction'
    | 'New Customer'
    | 'Limit Edit'
    | 'Dues Update'
    | 'New Product'
    | 'Restock'
    | 'Profile Update'
    | 'Price Update'
    | 'Walk-in Credit'
    | 'Transaction Edit'
    | 'Rollback';
  source: 'UI' | 'Voice / Agent';
  customerId: string;
  customerName: string;
  details: string;
  paymentStatus: 'Paid' | 'Partial' | 'Unpaid' | 'Settled' | '—';
  billTotal: number;
  paidAmount: number;
  dueDelta: number;
  previousValue: string;
  newValue: string;
}

export interface PendingCreditOverride {
  id: string;
  timestamp: string;
  customerId: string;
  customerName: string;
  currentDue: number;
  orderAmount: number;
  projectedDue: number;
  creditLimit: number;
  excessAmount: number;
  items: Array<{ skuId: string; skuName: string; quantity: number; unit: string; unitPrice: number }>;
  mode: PaymentMode;
  note?: string;
  blockedLedgerId: string;
}

export interface TranscriptMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  text: string;
  timestamp: string;
  languageHint?: string;
  guardrailAlert?: boolean;
  isPartial?: boolean;
}

export interface VaniOpsState {
  mode: OperationMode;
  shopProfile: ShopProfile;
  todaysCashUpiSales: number;
  skus: SkuItem[];
  customers: CustomerKhata[];
  ledger: LedgerEntry[];
  auditLog: AuditLogEntry[];
  excelAuditRows: ExcelAuditRow[];
  pendingOverride: PendingCreditOverride | null;
  lastLatencyMs: number | null;
}
