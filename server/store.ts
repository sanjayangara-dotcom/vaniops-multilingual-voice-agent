import { scheduleExcelSync } from './excelAudit.ts';
import {
  createInitialCustomers,
  createInitialLedger,
  createInitialSkus,
} from './knowledgeBase.ts';
import type {
  AuditLogEntry,
  BillPaymentStatus,
  CustomerKhata,
  ExcelAuditRow,
  LedgerEntry,
  LedgerLineItem,
  OperationMode,
  PaymentMode,
  PendingCreditOverride,
  ShopProfile,
  SkuItem,
  VaniOpsState,
} from '../src/types/vaniops.ts';

function formatNowTime(): string {
  return new Date().toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}

function normalizeQuery(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

export class VaniOpsStore {
  private mode: OperationMode = 'counter';
  private shopProfile: ShopProfile = {
    shopName: 'Sri Sai Kirana & Pharmacy',
    shopkeeperName: 'Store Owner',
    phone: '+91-98480-00001',
    upiId: 'vaniops.store@okaxis',
  };
  private todaysCashUpiSales = 250; // matches TXN-1001 morning UPI sale
  private skus: SkuItem[] = createInitialSkus();
  private customers: CustomerKhata[] = createInitialCustomers();
  private ledger: LedgerEntry[] = createInitialLedger();
  private auditLog: AuditLogEntry[] = [];
  private excelAuditRows: ExcelAuditRow[] = [];
  private pendingOverride: PendingCreditOverride | null = null;
  private lastLatencyMs: number | null = null;
  private seededIds = new Set(['TXN-1001', 'TXN-1002']);
  private nextCustomerNumber = 116;

  constructor() {
    scheduleExcelSync(this.getState());
  }

  getState(): VaniOpsState {
    return {
      mode: this.mode,
      shopProfile: { ...this.shopProfile },
      todaysCashUpiSales: this.todaysCashUpiSales,
      skus: this.skus.map((s) => ({ ...s, aliases: [...s.aliases] })),
      customers: this.customers.map((c) => ({ ...c, aliases: [...c.aliases] })),
      ledger: this.ledger.map((l) => ({ ...l, items: l.items.map((i) => ({ ...i })) })),
      auditLog: this.auditLog.map((a) => ({ ...a })),
      excelAuditRows: this.excelAuditRows.map((r) => ({ ...r })),
      pendingOverride: this.pendingOverride ? { ...this.pendingOverride } : null,
      lastLatencyMs: this.lastLatencyMs,
    };
  }

  setMode(mode: OperationMode): VaniOpsState {
    this.mode = mode;
    return this.getState();
  }

  setLatency(ms: number): void {
    this.lastLatencyMs = Math.max(40, Math.round(ms));
  }

  reset(): VaniOpsState {
    this.mode = 'counter';
    this.todaysCashUpiSales = 250;
    this.skus = createInitialSkus();
    this.customers = createInitialCustomers();
    this.ledger = createInitialLedger();
    this.auditLog = [];
    this.excelAuditRows = [];
    this.pendingOverride = null;
    this.lastLatencyMs = null;
    this.nextCustomerNumber = 116;
    const snapshot = this.getState();
    scheduleExcelSync(snapshot);
    return snapshot;
  }

  private recordExcelAudit(row: Omit<ExcelAuditRow, 'id' | 'timestamp' | 'isoDate' | 'shopName' | 'shopkeeperName'>): void {
    const entry: ExcelAuditRow = {
      id: makeId('XLS'),
      timestamp: formatNowTime(),
      isoDate: new Date().toISOString(),
      shopName: this.shopProfile.shopName,
      shopkeeperName: this.shopProfile.shopkeeperName,
      ...row,
    };
    this.excelAuditRows.unshift(entry);
    if (this.excelAuditRows.length > 500) {
      this.excelAuditRows = this.excelAuditRows.slice(0, 500);
    }
    scheduleExcelSync(this.getState());
  }

  updateProfile(args: {
    shopName: string;
    shopkeeperName: string;
    phone?: string;
    upiId?: string;
  }): ShopProfile {
    const prevSummary = `${this.shopProfile.shopName} (${this.shopProfile.shopkeeperName})`;
    this.shopProfile = {
      shopName: args.shopName.trim(),
      shopkeeperName: args.shopkeeperName.trim(),
      phone: (args.phone ?? this.shopProfile.phone).trim(),
      upiId: (args.upiId ?? this.shopProfile.upiId).trim() || 'vaniops.store@okaxis',
    };
    this.recordExcelAudit({
      eventType: 'Profile Update',
      source: 'UI',
      customerId: 'PROFILE',
      customerName: this.shopProfile.shopkeeperName,
      details: `Updated shop profile to ${this.shopProfile.shopName}`,
      paymentStatus: '—',
      billTotal: 0,
      paidAmount: 0,
      dueDelta: 0,
      previousValue: prevSummary,
      newValue: `${this.shopProfile.shopName} (${this.shopProfile.shopkeeperName})`,
    });
    return { ...this.shopProfile };
  }

  private generateUniqueCustomerId(): string {
    const existingIds = new Set(this.customers.map((c) => c.id.toUpperCase()));
    let candidate = `CUST-${this.nextCustomerNumber}`;
    while (existingIds.has(candidate)) {
      this.nextCustomerNumber += 1;
      candidate = `CUST-${this.nextCustomerNumber}`;
    }
    this.nextCustomerNumber += 1;
    return candidate;
  }

  findSku(query: string): SkuItem | undefined {
    const q = normalizeQuery(query);
    if (!q) return undefined;
    // Exact name or alias match first
    for (const sku of this.skus) {
      if (normalizeQuery(sku.name) === q) return sku;
      if (sku.aliases.some((a) => normalizeQuery(a) === q)) return sku;
    }
    // Partial inclusion match
    return this.skus.find(
      (sku) =>
        normalizeQuery(sku.name).includes(q) ||
        q.includes(normalizeQuery(sku.name)) ||
        sku.aliases.some((a) => q.includes(normalizeQuery(a)) || normalizeQuery(a).includes(q))
    );
  }

  findCustomer(query: string): CustomerKhata | undefined {
    const q = normalizeQuery(query);
    if (!q) return undefined;

    // 1. Direct Customer ID match (e.g., "CUST-104", "cust 104", "cust104", "id 104", "104")
    const compactQ = q.replace(/\s+/g, '');
    const idDigitsMatch = q.match(/^(?:cust(?:omer)?\s*(?:id)?\s*|id\s*)?(\d{3,})$/);
    const digitsOnly = idDigitsMatch?.[1];
    for (const cust of this.customers) {
      const normId = normalizeQuery(cust.id);
      const compactId = normId.replace(/\s+/g, '');
      if (normId === q || compactId === compactQ) return cust;
      if (digitsOnly && cust.id.toUpperCase() === `CUST-${digitsOnly}`) return cust;
    }

    // 2. Exact name or alias match
    for (const cust of this.customers) {
      if (normalizeQuery(cust.name) === q) return cust;
      if (cust.aliases.some((a) => normalizeQuery(a) === q)) return cust;
    }

    // 3. Partial inclusion match
    return this.customers.find(
      (cust) =>
        normalizeQuery(cust.name).includes(q) ||
        q.includes(normalizeQuery(cust.name)) ||
        cust.aliases.some((a) => q.includes(normalizeQuery(a)) || normalizeQuery(a).includes(q))
    );
  }

  private recordAudit(
    toolName: AuditLogEntry['toolName'],
    args: Record<string, unknown>,
    verdict: AuditLogEntry['verdict'],
    result: Record<string, unknown>,
    startTime: number
  ): void {
    const latencyMs = Math.max(2, Date.now() - startTime);
    this.auditLog.unshift({
      id: makeId('AUD'),
      timestamp: formatNowTime(),
      toolName,
      args,
      verdict,
      result,
      latencyMs,
    });
    if (this.auditLog.length > 80) {
      this.auditLog = this.auditLog.slice(0, 80);
    }
  }

  verifyCatalogSku(args: { skuNames: string[] }): Record<string, unknown> {
    const start = Date.now();
    const matches = (args.skuNames ?? []).map((raw) => {
      const sku = this.findSku(raw);
      if (!sku) {
        return { query: raw, found: false };
      }
      return {
        query: raw,
        found: true,
        skuId: sku.id,
        name: sku.name,
        category: sku.category,
        unit: sku.unit,
        unitPrice: sku.unitPrice,
        currentStock: sku.stock,
        inStock: sku.stock > 0,
        minThreshold: sku.minThreshold,
        lowStock: sku.stock <= sku.minThreshold,
        reorderQueued: sku.reorderQueued,
      };
    });
    const result = { verified: matches };
    this.recordAudit('verify_catalog_sku', args, 'PASSED', result, start);
    return result;
  }

  getInventoryStock(args: {
    category?: 'All' | 'Pharmacy' | 'Kirana' | string;
    onlyInStock?: boolean;
    onlyLowStock?: boolean;
    query?: string;
  }): Record<string, unknown> {
    const start = Date.now();
    const rawCat = (args.category ?? 'All').trim().toLowerCase();
    const categoryFilter =
      rawCat === 'pharmacy' || rawCat === 'medical' || rawCat === 'medicine' || rawCat === 'medicines'
        ? 'Pharmacy'
        : rawCat === 'kirana' || rawCat === 'grocery' || rawCat === 'groceries'
        ? 'Kirana'
        : 'All';
    const q = normalizeQuery(args.query ?? '');

    let matched = this.skus.filter((sku) => {
      if (categoryFilter !== 'All' && sku.category !== categoryFilter) {
        return false;
      }
      if (q) {
        const hit =
          normalizeQuery(sku.name).includes(q) ||
          normalizeQuery(sku.category).includes(q) ||
          sku.aliases.some((a) => normalizeQuery(a).includes(q) || q.includes(normalizeQuery(a)));
        if (!hit) return false;
      }
      return true;
    });

    if (args.onlyInStock) {
      matched = matched.filter((s) => s.stock > 0);
    }
    if (args.onlyLowStock) {
      matched = matched.filter((s) => s.stock <= s.minThreshold);
    }

    const inStockItems = matched
      .filter((s) => s.stock > 0)
      .map((s) => ({
        skuId: s.id,
        name: s.name,
        category: s.category,
        unit: s.unit,
        unitPrice: s.unitPrice,
        stock: s.stock,
        minThreshold: s.minThreshold,
        lowStock: s.stock <= s.minThreshold,
      }));

    const outOfStockItems = matched
      .filter((s) => s.stock <= 0)
      .map((s) => ({
        skuId: s.id,
        name: s.name,
        category: s.category,
        unit: s.unit,
        unitPrice: s.unitPrice,
        stock: 0,
        minThreshold: s.minThreshold,
      }));

    const result = {
      checkedAt: formatNowTime(),
      category: categoryFilter,
      totalMatchingSkus: matched.length,
      inStockCount: inStockItems.length,
      outOfStockCount: outOfStockItems.length,
      lowStockCount: matched.filter((s) => s.stock <= s.minThreshold).length,
      inStockItems,
      outOfStockItems,
    };
    this.recordAudit('get_inventory_stock', args, 'PASSED', result, start);
    return result;
  }

  checkCreditLimit(args: { customerName: string; orderAmount: number }): Record<string, unknown> {
    const start = Date.now();
    const customer = this.findCustomer(args.customerName);
    if (!customer) {
      const err = { found: false, error: `Customer "${args.customerName}" not found in Khata directory.` };
      this.recordAudit('check_credit_limit', args, 'GUARDRAIL_BLOCKED', err, start);
      return err;
    }
    const orderAmount = Number(args.orderAmount) || 0;
    if (customer.cashUpiOnly) {
      const blocked = {
        found: true,
        customerName: customer.name,
        cashUpiOnly: true,
        allowed: false,
        reason: 'Walk-in Counter is Cash/UPI only and cannot accrue Khata credit.',
      };
      this.recordAudit('check_credit_limit', args, 'GUARDRAIL_BLOCKED', blocked, start);
      return blocked;
    }
    const projectedBalance = customer.pendingDue + orderAmount;
    const allowed = projectedBalance <= customer.creditLimit;
    const result = {
      found: true,
      customerId: customer.id,
      customerName: customer.name,
      currentPendingDue: customer.pendingDue,
      orderAmount,
      projectedBalance,
      creditLimit: customer.creditLimit,
      excessAmount: Math.max(0, projectedBalance - customer.creditLimit),
      allowed,
      preferredLang: customer.preferredLang,
    };
    this.recordAudit(
      'check_credit_limit',
      args,
      allowed ? 'PASSED' : 'GUARDRAIL_BLOCKED',
      result,
      start
    );
    return result;
  }

  getCustomerKhata(args: { customerName: string }): Record<string, unknown> {
    const start = Date.now();
    const customer = this.findCustomer(args.customerName);
    if (!customer) {
      const err = { found: false, error: `Customer "${args.customerName}" not found.` };
      this.recordAudit('get_customer_khata', args, 'GUARDRAIL_BLOCKED', err, start);
      return err;
    }
    const recentTxns = this.ledger
      .filter((t) => t.customerId === customer.id && t.status === 'Synced')
      .slice(0, 3)
      .map((t) => ({ id: t.id, mode: t.mode, amount: t.amount, items: t.itemsSummary, timestamp: t.timestamp }));

    const result = {
      found: true,
      customerName: customer.name,
      phone: customer.phone,
      pendingDue: customer.pendingDue,
      creditLimit: customer.creditLimit,
      availableCredit: Math.max(0, customer.creditLimit - customer.pendingDue),
      preferredLang: customer.preferredLang,
      lastPaymentDate: customer.lastPaymentDate,
      recentTransactions: recentTxns,
    };
    this.recordAudit('get_customer_khata', args, 'PASSED', result, start);
    return result;
  }

  triggerReorderAlert(args: { skuName: string; reason?: string }): Record<string, unknown> {
    const start = Date.now();
    const sku = this.findSku(args.skuName);
    if (!sku) {
      const err = { success: false, error: `SKU "${args.skuName}" not found.` };
      this.recordAudit('trigger_reorder_alert', args, 'GUARDRAIL_BLOCKED', err, start);
      return err;
    }
    sku.reorderQueued = true;
    const result = {
      success: true,
      skuId: sku.id,
      skuName: sku.name,
      currentStock: sku.stock,
      minThreshold: sku.minThreshold,
      reorderQueued: true,
      message: `Supplier reorder alert queued for ${sku.name} (stock ${sku.stock} ${sku.unit} <= threshold ${sku.minThreshold}).`,
    };
    this.recordAudit('trigger_reorder_alert', args, 'REORDER_TRIGGERED', result, start);
    return result;
  }

  adjustInventory(args: {
    items: Array<{ skuName: string; quantityDelta?: number; setStock?: number }>;
    reason?: string;
    customerName?: string;
  }): Record<string, unknown> {
    const start = Date.now();
    const updates: Array<Record<string, unknown>> = [];
    const triggeredReorders: string[] = [];
    const ledgerItems: LedgerLineItem[] = [];
    const stockDeltas: Array<{ skuId: string; delta: number }> = [];

    for (const req of args.items ?? []) {
      const sku = this.findSku(req.skuName);
      if (!sku) {
        return { success: false, error: `SKU "${req.skuName}" not found in catalog.` };
      }
      const prevStock = sku.stock;
      const hasSetStock =
        req.setStock !== undefined && req.setStock !== null && Number.isFinite(Number(req.setStock));
      const delta = hasSetStock
        ? Math.max(0, Math.round(Number(req.setStock))) - prevStock
        : Number(req.quantityDelta) || 0;
      const nextStock = Math.max(0, prevStock + delta);
      const actualDelta = nextStock - prevStock;
      sku.stock = nextStock;
      stockDeltas.push({ skuId: sku.id, delta: actualDelta });

      const lowStock = sku.stock <= sku.minThreshold;
      if (lowStock) {
        sku.reorderQueued = true;
        triggeredReorders.push(sku.name);
      } else {
        sku.reorderQueued = false;
      }

      const soldQty = actualDelta < 0 ? Math.abs(actualDelta) : -actualDelta;
      ledgerItems.push({
        skuId: sku.id,
        skuName: sku.name,
        unit: sku.unit,
        quantity: soldQty,
        unitPrice: sku.unitPrice,
        lineTotal: Math.abs(actualDelta) * sku.unitPrice,
      });

      updates.push({
        skuName: sku.name,
        previousStock: prevStock,
        newStock: sku.stock,
        unit: sku.unit,
        minThreshold: sku.minThreshold,
        reorderAlertQueued: sku.reorderQueued,
      });
    }

    const customer = args.customerName ? this.findCustomer(args.customerName) : undefined;
    const summary = ledgerItems
      .map((i) => `${i.quantity > 0 ? '-' : '+'}${Math.abs(i.quantity)} ${i.unit} ${i.skuName}`)
      .join(', ');

    const txn: LedgerEntry = {
      id: makeId('TXN'),
      timestamp: formatNowTime(),
      customerId: customer?.id ?? 'CUST-100',
      customerName: customer?.name ?? 'Inventory Desk',
      items: ledgerItems,
      itemsSummary: summary || 'Stock adjustment',
      mode: 'Stock Adjustment',
      amount: 0,
      previousBalance: customer?.pendingDue ?? 0,
      newBalance: customer?.pendingDue ?? 0,
      status: 'Synced',
      note: args.reason || 'Voice inventory adjustment',
      stockDeltas,
      balanceDelta: 0,
      salesDelta: 0,
    };
    this.ledger.unshift(txn);

    for (const skuName of triggeredReorders) {
      this.triggerReorderAlert({ skuName, reason: 'Post-adjustment stock at or below MinThreshold' });
    }

    const result = {
      success: true,
      transactionId: txn.id,
      updates,
      triggeredReorders,
    };
    this.recordAudit(
      'adjust_inventory',
      args,
      triggeredReorders.length > 0 ? 'REORDER_TRIGGERED' : 'PASSED',
      result,
      start
    );
    const totalAdded = stockDeltas.reduce((acc, s) => acc + s.delta, 0);
    this.recordExcelAudit({
      eventType: totalAdded > 0 ? 'Restock' : 'Transaction',
      source: args.reason?.startsWith('Manual counter restock') ? 'UI' : 'Voice / Agent',
      customerId: customer?.id ?? 'INVENTORY',
      customerName: customer?.name ?? 'Inventory Desk',
      details: `${txn.itemsSummary} (${txn.note ?? 'Stock update'})`,
      paymentStatus: '—',
      billTotal: 0,
      paidAmount: 0,
      dueDelta: 0,
      previousValue: updates.map((u) => `${u.skuName}:${u.previousStock}`).join(', '),
      newValue: updates.map((u) => `${u.skuName}:${u.newStock}`).join(', '),
    });
    return result;
  }

  updateKhataLedger(args: {
    customerName: string;
    mode: PaymentMode;
    items?: Array<{ skuName: string; quantity: number }>;
    paymentAmount?: number;
    note?: string;
    ownerOverride?: boolean;
  }): Record<string, unknown> {
    const start = Date.now();
    const customer = this.findCustomer(args.customerName);
    if (!customer) {
      const err = { success: false, error: `Customer "${args.customerName}" not found.` };
      this.recordAudit('update_khata_ledger', args, 'GUARDRAIL_BLOCKED', err, start);
      return err;
    }

    // Case 1: Credit Payment (Cash/UPI received to reduce customer's pending Khata balance)
    if (args.mode === 'Credit Payment') {
      const payAmt = Math.max(0, Number(args.paymentAmount) || 0);
      if (payAmt <= 0) {
        const err = { success: false, error: 'Payment amount must be greater than ₹0.' };
        this.recordAudit('update_khata_ledger', args, 'GUARDRAIL_BLOCKED', err, start);
        return err;
      }
      const prevDue = customer.pendingDue;
      const prevCredited = customer.totalCredited ?? 0;
      const newDue = customer.cashUpiOnly ? 0 : Math.max(0, prevDue - payAmt);
      const balanceDelta = newDue - prevDue; // negative
      customer.pendingDue = newDue;
      if (customer.cashUpiOnly) {
        customer.totalCredited = Math.round((prevCredited + payAmt) * 100) / 100;
      }
      customer.lastPaymentDate = new Date().toISOString().slice(0, 10);
      this.todaysCashUpiSales = Math.round((this.todaysCashUpiSales + payAmt) * 100) / 100;

      const txn: LedgerEntry = {
        id: makeId('TXN'),
        timestamp: formatNowTime(),
        customerId: customer.id,
        customerName: customer.name,
        items: [],
        itemsSummary: customer.cashUpiOnly ? 'Walk-in Counter Payment' : 'Khata Cash/UPI Settlement',
        mode: 'Credit Payment',
        amount: payAmt,
        paidAmount: payAmt,
        unpaidAmount: 0,
        billStatus: 'Paid',
        previousBalance: prevDue,
        newBalance: newDue,
        status: 'Synced',
        note:
          args.note ||
          (customer.cashUpiOnly
            ? `Credited ₹${payAmt} to Walk-in Customer (Total ₹${customer.totalCredited})`
            : 'Cash/UPI credit received'),
        stockDeltas: [],
        balanceDelta,
        salesDelta: payAmt,
      };
      this.ledger.unshift(txn);

      const result = {
        success: true,
        transactionId: txn.id,
        customerName: customer.name,
        mode: 'Credit Payment',
        amountCredited: payAmt,
        totalCredited: customer.totalCredited,
        previousBalance: prevDue,
        newBalance: newDue,
        todaysCashUpiSales: this.todaysCashUpiSales,
      };
      this.recordAudit('update_khata_ledger', args, 'PASSED', result, start);
      this.recordExcelAudit({
        eventType: customer.cashUpiOnly ? 'Walk-in Credit' : 'Dues Update',
        source: 'Voice / Agent',
        customerId: customer.id,
        customerName: customer.name,
        details: txn.note || txn.itemsSummary,
        paymentStatus: customer.cashUpiOnly ? 'Paid' : 'Settled',
        billTotal: payAmt,
        paidAmount: payAmt,
        dueDelta: balanceDelta,
        previousValue: customer.cashUpiOnly ? `₹${prevCredited}` : `₹${prevDue}`,
        newValue: customer.cashUpiOnly ? `₹${customer.totalCredited}` : `₹${newDue}`,
      });
      return result;
    }

    // Case 2: Item Sale / Khata Debit (Cash, UPI, or Khata)
    const rawItems = args.items ?? [];
    if (rawItems.length === 0) {
      const err = { success: false, error: 'No items provided for sale or khata entry.' };
      this.recordAudit('update_khata_ledger', args, 'GUARDRAIL_BLOCKED', err, start);
      return err;
    }

    const lineItems: LedgerLineItem[] = [];
    for (const item of rawItems) {
      const sku = this.findSku(item.skuName);
      if (!sku) {
        const err = { success: false, error: `SKU "${item.skuName}" not found in grounded catalog.` };
        this.recordAudit('update_khata_ledger', args, 'GUARDRAIL_BLOCKED', err, start);
        return err;
      }
      const qty = Math.max(1, Number(item.quantity) || 1);
      lineItems.push({
        skuId: sku.id,
        skuName: sku.name,
        unit: sku.unit,
        quantity: qty,
        unitPrice: sku.unitPrice,
        lineTotal: qty * sku.unitPrice,
      });
    }

    const totalAmount = lineItems.reduce((sum, li) => sum + li.lineTotal, 0);

    // Guardrail check for Khata credit
    if (args.mode === 'Khata') {
      if (customer.cashUpiOnly) {
        const blocked = {
          success: false,
          blocked: true,
          reason: 'WALKIN_CASH_ONLY',
          message: 'Walk-in Counter only supports Cash or UPI payments.',
        };
        this.recordAudit('update_khata_ledger', args, 'GUARDRAIL_BLOCKED', blocked, start);
        return blocked;
      }

      const projectedDue = customer.pendingDue + totalAmount;
      if (projectedDue > customer.creditLimit && !args.ownerOverride) {
        const excessAmount = projectedDue - customer.creditLimit;
        const blockedTxn: LedgerEntry = {
          id: makeId('TXN'),
          timestamp: formatNowTime(),
          customerId: customer.id,
          customerName: customer.name,
          items: lineItems,
          itemsSummary: lineItems.map((i) => `${i.quantity} ${i.unit} ${i.skuName}`).join(', '),
          mode: 'Khata',
          amount: totalAmount,
          previousBalance: customer.pendingDue,
          newBalance: customer.pendingDue,
          status: 'Guardrail Blocked',
          note: `Blocked: Projected ₹${projectedDue.toLocaleString('en-IN')} exceeds ₹${customer.creditLimit.toLocaleString('en-IN')} limit`,
          stockDeltas: [],
          balanceDelta: 0,
          salesDelta: 0,
        };
        this.ledger.unshift(blockedTxn);

        this.pendingOverride = {
          id: makeId('OVR'),
          timestamp: formatNowTime(),
          customerId: customer.id,
          customerName: customer.name,
          currentDue: customer.pendingDue,
          orderAmount: totalAmount,
          projectedDue,
          creditLimit: customer.creditLimit,
          excessAmount,
          items: lineItems.map((i) => ({
            skuId: i.skuId,
            skuName: i.skuName,
            quantity: i.quantity,
            unit: i.unit,
            unitPrice: i.unitPrice,
          })),
          mode: 'Khata',
          note: args.note,
          blockedLedgerId: blockedTxn.id,
        };

        const blockedResult = {
          success: false,
          blocked: true,
          reason: 'CREDIT_LIMIT_EXCEEDED',
          customerName: customer.name,
          currentDue: customer.pendingDue,
          orderAmount: totalAmount,
          projectedDue,
          creditLimit: customer.creditLimit,
          excessAmount,
          requiresOwnerOverride: true,
          message: `GUARDRAIL BLOCKED: Adding ₹${totalAmount} to ${customer.name} pushes pending due to ₹${projectedDue}, exceeding credit limit of ₹${customer.creditLimit} by ₹${excessAmount}. Ask owner for explicit override confirmation.`,
        };
        this.recordAudit('update_khata_ledger', args, 'GUARDRAIL_BLOCKED', blockedResult, start);
        return blockedResult;
      }
    }

    // Commit stock deductions & balances
    const stockDeltas: Array<{ skuId: string; delta: number }> = [];
    const triggeredReorders: string[] = [];
    const stockNotes: string[] = [];

    for (const li of lineItems) {
      const sku = this.skus.find((s) => s.id === li.skuId)!;
      const prevStock = sku.stock;
      const nextStock = Math.max(0, prevStock - li.quantity);
      const actualDelta = nextStock - prevStock;
      sku.stock = nextStock;
      stockDeltas.push({ skuId: sku.id, delta: actualDelta });

      if (prevStock < li.quantity) {
        stockNotes.push(`${li.skuName}: ${li.quantity - prevStock} ${li.unit} backordered`);
      }

      if (sku.stock <= sku.minThreshold) {
        sku.reorderQueued = true;
        triggeredReorders.push(sku.name);
      }
    }

    const prevBalance = customer.pendingDue;
    let balanceDelta = 0;
    let salesDelta = 0;

    if (args.mode === 'Khata') {
      customer.pendingDue += totalAmount;
      balanceDelta = totalAmount;
    } else {
      // Cash or UPI
      this.todaysCashUpiSales += totalAmount;
      salesDelta = totalAmount;
      if (customer.cashUpiOnly) {
        customer.totalCredited = Math.round(((customer.totalCredited ?? 0) + totalAmount) * 100) / 100;
        customer.lastPaymentDate = new Date().toISOString().slice(0, 10);
      }
    }

    const txn: LedgerEntry = {
      id: makeId('TXN'),
      timestamp: formatNowTime(),
      customerId: customer.id,
      customerName: customer.name,
      items: lineItems,
      itemsSummary: lineItems.map((i) => `${i.quantity} ${i.unit} ${i.skuName}`).join(', '),
      mode: args.mode,
      amount: totalAmount,
      previousBalance: prevBalance,
      newBalance: customer.pendingDue,
      status: 'Synced',
      note: [args.ownerOverride ? 'Owner Override Approved' : args.note, ...stockNotes].filter(Boolean).join(' · ') || undefined,
      stockDeltas,
      balanceDelta,
      salesDelta,
    };

    this.ledger.unshift(txn);
    if (args.ownerOverride) {
      this.pendingOverride = null;
    }

    for (const skuName of triggeredReorders) {
      this.triggerReorderAlert({ skuName, reason: 'Stock at or below MinThreshold after ledger commit' });
    }

    const committedResult = {
      success: true,
      transactionId: txn.id,
      customerName: customer.name,
      mode: args.mode,
      amount: totalAmount,
      previousBalance: prevBalance,
      newBalance: customer.pendingDue,
      items: lineItems.map((i) => {
        const sku = this.skus.find((s) => s.id === i.skuId)!;
        return {
          skuName: i.skuName,
          quantity: i.quantity,
          unit: i.unit,
          lineTotal: i.lineTotal,
          remainingStock: sku.stock,
          reorderQueued: sku.reorderQueued,
        };
      }),
      triggeredReorders,
      ownerOverrideApplied: Boolean(args.ownerOverride),
    };

    this.recordAudit(
      'update_khata_ledger',
      args,
      args.ownerOverride ? 'OVERRIDDEN' : triggeredReorders.length > 0 ? 'REORDER_TRIGGERED' : 'PASSED',
      committedResult,
      start
    );
    this.recordExcelAudit({
      eventType: 'Transaction',
      source: 'Voice / Agent',
      customerId: customer.id,
      customerName: customer.name,
      details: `${txn.itemsSummary} (${args.mode})`,
      paymentStatus: args.mode === 'Khata' ? 'Unpaid' : 'Paid',
      billTotal: totalAmount,
      paidAmount: args.mode === 'Khata' ? 0 : totalAmount,
      dueDelta: balanceDelta,
      previousValue: `₹${prevBalance}`,
      newValue: `₹${customer.pendingDue}`,
    });
    return committedResult;
  }

  modifyLastTransaction(args: {
    updatedItems: Array<{ skuName: string; quantity: number }>;
    reason?: string;
  }): Record<string, unknown> {
    const start = Date.now();
    // Find latest Synced transaction that wasn't seeded and has items
    const target = this.ledger.find(
      (t) => t.status === 'Synced' && !this.seededIds.has(t.id) && t.items.length > 0
    );
    if (!target) {
      const err = { success: false, error: 'No recent active item transaction found to modify.' };
      this.recordAudit('modify_last_transaction', args, 'GUARDRAIL_BLOCKED', err, start);
      return err;
    }

    const customer = this.customers.find((c) => c.id === target.customerId);
    if (!customer) {
      const err = { success: false, error: 'Customer for target transaction not found.' };
      this.recordAudit('modify_last_transaction', args, 'GUARDRAIL_BLOCKED', err, start);
      return err;
    }

    // Build merged items list: start with existing items, update quantities for any matching SKU in updatedItems
    const mergedMap = new Map<string, { sku: SkuItem; quantity: number }>();
    for (const existing of target.items) {
      const sku = this.skus.find((s) => s.id === existing.skuId);
      if (sku) {
        mergedMap.set(sku.id, { sku, quantity: existing.quantity });
      }
    }
    for (const upd of args.updatedItems ?? []) {
      const sku = this.findSku(upd.skuName);
      if (!sku) {
        const err = { success: false, error: `SKU "${upd.skuName}" not found.` };
        this.recordAudit('modify_last_transaction', args, 'GUARDRAIL_BLOCKED', err, start);
        return err;
      }
      const newQty = Math.max(0, Number(upd.quantity) || 0);
      if (newQty === 0) {
        mergedMap.delete(sku.id);
      } else {
        mergedMap.set(sku.id, { sku, quantity: newQty });
      }
    }

    // Temporarily calculate reverted state
    const simulatedStock = new Map<string, number>();
    for (const sku of this.skus) simulatedStock.set(sku.id, sku.stock);
    for (const sd of target.stockDeltas) {
      simulatedStock.set(sd.skuId, (simulatedStock.get(sd.skuId) ?? 0) - sd.delta);
    }

    const newLineItems: LedgerLineItem[] = [];
    for (const { sku, quantity } of mergedMap.values()) {
      newLineItems.push({
        skuId: sku.id,
        skuName: sku.name,
        unit: sku.unit,
        quantity,
        unitPrice: sku.unitPrice,
        lineTotal: quantity * sku.unitPrice,
      });
    }
    const newTotal = newLineItems.reduce((s, li) => s + li.lineTotal, 0);
    const baseDue = customer.pendingDue - target.balanceDelta;
    const projectedDue = target.mode === 'Khata' ? baseDue + newTotal : baseDue;

    if (target.mode === 'Khata' && !customer.cashUpiOnly && projectedDue > customer.creditLimit) {
      const err = {
        success: false,
        blocked: true,
        error: `Modified order total ₹${newTotal} would push ${customer.name}'s due to ₹${projectedDue}, exceeding ₹${customer.creditLimit} limit.`,
      };
      this.recordAudit('modify_last_transaction', args, 'GUARDRAIL_BLOCKED', err, start);
      return err;
    }

    // Apply rollback of old stock/balance/sales
    for (const sd of target.stockDeltas) {
      const sku = this.skus.find((s) => s.id === sd.skuId);
      if (sku) {
        sku.stock = Math.max(0, sku.stock - sd.delta);
        sku.reorderQueued = sku.stock <= sku.minThreshold;
      }
    }
    customer.pendingDue = Math.max(0, customer.pendingDue - target.balanceDelta);
    this.todaysCashUpiSales = Math.max(0, this.todaysCashUpiSales - target.salesDelta);
    if (customer.cashUpiOnly && target.salesDelta > 0) {
      customer.totalCredited = Math.max(0, Math.round(((customer.totalCredited ?? 0) - target.salesDelta) * 100) / 100);
    }

    // Apply new deltas in-place on target ledger entry
    const newStockDeltas: Array<{ skuId: string; delta: number }> = [];
    const triggeredReorders: string[] = [];

    for (const li of newLineItems) {
      const sku = this.skus.find((s) => s.id === li.skuId)!;
      const prev = sku.stock;
      const next = Math.max(0, prev - li.quantity);
      sku.stock = next;
      newStockDeltas.push({ skuId: sku.id, delta: next - prev });
      if (sku.stock <= sku.minThreshold) {
        sku.reorderQueued = true;
        triggeredReorders.push(sku.name);
      } else {
        sku.reorderQueued = false;
      }
    }

    let newBalanceDelta = 0;
    let newSalesDelta = 0;
    if (target.mode === 'Khata') {
      customer.pendingDue += newTotal;
      newBalanceDelta = newTotal;
    } else if (target.mode === 'Cash' || target.mode === 'UPI') {
      this.todaysCashUpiSales += newTotal;
      newSalesDelta = newTotal;
      if (customer.cashUpiOnly) {
        customer.totalCredited = Math.round(((customer.totalCredited ?? 0) + newTotal) * 100) / 100;
      }
    }

    target.timestamp = formatNowTime();
    target.items = newLineItems;
    target.itemsSummary = newLineItems.map((i) => `${i.quantity} ${i.unit} ${i.skuName}`).join(', ');
    target.amount = newTotal;
    target.previousBalance = baseDue;
    target.newBalance = customer.pendingDue;
    target.stockDeltas = newStockDeltas;
    target.balanceDelta = newBalanceDelta;
    target.salesDelta = newSalesDelta;
    target.note = args.reason || 'Updated via mid-session voice correction';

    for (const skuName of triggeredReorders) {
      this.triggerReorderAlert({ skuName, reason: 'Stock at or below MinThreshold after transaction edit' });
    }

    const result = {
      success: true,
      modifiedTransactionId: target.id,
      customerName: customer.name,
      itemsSummary: target.itemsSummary,
      newAmount: target.amount,
      newBalance: target.newBalance,
      updatedStocks: newLineItems.map((i) => {
        const sku = this.skus.find((s) => s.id === i.skuId)!;
        return { skuName: sku.name, remainingStock: sku.stock, unit: sku.unit, reorderQueued: sku.reorderQueued };
      }),
      triggeredReorders,
    };
    this.recordAudit('modify_last_transaction', args, 'MODIFIED', result, start);
    this.recordExcelAudit({
      eventType: 'Transaction Edit',
      source: 'Voice / Agent',
      customerId: customer.id,
      customerName: customer.name,
      details: `${target.itemsSummary} (${target.mode})`,
      paymentStatus: target.mode === 'Khata' ? 'Unpaid' : 'Paid',
      billTotal: target.amount,
      paidAmount: target.mode === 'Khata' ? 0 : target.amount,
      dueDelta: newBalanceDelta,
      previousValue: `₹${baseDue}`,
      newValue: `₹${target.newBalance}`,
    });
    return result;
  }

  resolvePendingOverride(approve: boolean): Record<string, unknown> {
    const start = Date.now();
    if (!this.pendingOverride) {
      return { success: false, error: 'No pending credit override found.' };
    }
    const ovr = this.pendingOverride;
    if (!approve) {
      this.pendingOverride = null;
      this.recordAudit('approve_credit_override', { overrideId: ovr.id, approved: false }, 'GUARDRAIL_BLOCKED', { cancelled: true }, start);
      return { success: true, approved: false, message: `Override rejected for ${ovr.customerName}.` };
    }

    // Mark blocked ledger row note
    const blockedRow = this.ledger.find((l) => l.id === ovr.blockedLedgerId);
    if (blockedRow) {
      blockedRow.note = `${blockedRow.note ?? ''} · Overridden by Owner`.trim();
    }

    const commitRes = this.updateKhataLedger({
      customerName: ovr.customerName,
      mode: ovr.mode,
      items: ovr.items.map((i) => ({ skuName: i.skuName, quantity: i.quantity })),
      ownerOverride: true,
      note: `Owner Override (${ovr.id})`,
    });
    this.pendingOverride = null;
    this.recordAudit('approve_credit_override', { overrideId: ovr.id, approved: true }, 'OVERRIDDEN', commitRes, start);
    return commitRes;
  }

  undoLastAction(): { undone: LedgerEntry | null; state: VaniOpsState } {
    const target = this.ledger.find(
      (t) => t.status === 'Synced' && !this.seededIds.has(t.id)
    );
    if (!target) {
      return { undone: null, state: this.getState() };
    }

    // Roll back stock deltas
    for (const sd of target.stockDeltas) {
      const sku = this.skus.find((s) => s.id === sd.skuId);
      if (sku) {
        sku.stock = Math.max(0, sku.stock - sd.delta);
        sku.reorderQueued = sku.stock <= sku.minThreshold;
      }
    }

    // Roll back customer balance
    if (target.balanceDelta !== 0) {
      const customer = this.customers.find((c) => c.id === target.customerId);
      if (customer) {
        customer.pendingDue = Math.max(0, customer.pendingDue - target.balanceDelta);
      }
    }

    // Roll back Cash/UPI sales & Walk-in credited pool
    if (target.salesDelta !== 0) {
      this.todaysCashUpiSales = Math.max(0, this.todaysCashUpiSales - target.salesDelta);
      const customer = this.customers.find((c) => c.id === target.customerId);
      if (customer?.cashUpiOnly) {
        customer.totalCredited = Math.max(
          0,
          Math.round(((customer.totalCredited ?? 0) - target.salesDelta) * 100) / 100
        );
      }
    }

    target.status = 'Undone';
    target.note = target.note ? `${target.note} · Rolled back` : 'Rolled back by operator';

    this.recordExcelAudit({
      eventType: 'Rollback',
      source: 'UI',
      customerId: target.customerId,
      customerName: target.customerName,
      details: `Rolled back ${target.itemsSummary}`,
      paymentStatus: '—',
      billTotal: target.amount,
      paidAmount: 0,
      dueDelta: -target.balanceDelta,
      previousValue: `₹${target.newBalance}`,
      newValue: `₹${Math.max(0, target.newBalance - target.balanceDelta)}`,
    });

    return { undone: { ...target }, state: this.getState() };
  }

  restockSku(
    skuId: string,
    addQty = 10
  ): { success: boolean; sku?: SkuItem; addedQuantity?: number; error?: string; state: VaniOpsState } {
    const sku = this.skus.find((s) => s.id === skuId);
    if (!sku) {
      return { success: false, error: `SKU "${skuId}" not found.`, state: this.getState() };
    }
    const qty = Math.max(1, Math.min(10_000, Math.round(Number(addQty) || 0)));
    this.adjustInventory({
      items: [{ skuName: sku.name, quantityDelta: qty }],
      reason: `Manual counter restock (+${qty} ${sku.unit})`,
    });
    return {
      success: true,
      sku: { ...sku, aliases: [...sku.aliases] },
      addedQuantity: qty,
      state: this.getState(),
    };
  }

  addCustomer(args: {
    name: string;
    phone?: string;
    pendingDue?: number;
    creditLimit: number;
    preferredLang?: string;
    imageUrl?: string;
    source?: 'UI' | 'Voice / Agent';
  }): Record<string, unknown> {
    const start = Date.now();
    const auditArgs = {
      ...args,
      imageUrl: args.imageUrl ? '[photo-attached]' : undefined,
    };
    const cleanName = (args.name ?? '').trim();
    if (cleanName.length < 2) {
      const err = { success: false, error: 'Customer name must be at least 2 characters.' };
      this.recordAudit('register_customer', auditArgs, 'GUARDRAIL_BLOCKED', err, start);
      return err;
    }

    const existing = this.findCustomer(cleanName);
    if (existing && normalizeQuery(existing.name) === normalizeQuery(cleanName)) {
      const err = {
        success: false,
        error: `Customer "${existing.name}" already exists in the Khata directory.`,
      };
      this.recordAudit('register_customer', auditArgs, 'GUARDRAIL_BLOCKED', err, start);
      return err;
    }

    const cleanPhone = (args.phone ?? '').trim() || 'Not provided';
    const creditLimit = Math.max(0, Math.round(Number(args.creditLimit) || 0));
    const pendingDue = Math.max(0, Math.round(Number(args.pendingDue) || 0));
    const preferredLang = (args.preferredLang ?? '').trim() || 'Telugu/English';

    const customerId = this.generateUniqueCustomerId();
    const numericSuffix = customerId.replace(/\D/g, '');
    const norm = normalizeQuery(cleanName);
    const words = norm.split(' ').filter((w) => w.length >= 3 && !['store', 'medical', 'medicals', 'kirana', 'shop'].includes(w));
    const aliases = Array.from(
      new Set([
        normalizeQuery(customerId),
        `cust${numericSuffix}`,
        numericSuffix,
        norm,
        ...words,
      ])
    );

    const newCustomer: CustomerKhata = {
      id: customerId,
      name: cleanName,
      aliases,
      phone: cleanPhone,
      pendingDue,
      creditLimit,
      preferredLang,
      lastPaymentDate: new Date().toISOString().slice(0, 10),
      ...(args.imageUrl ? { imageUrl: args.imageUrl } : {}),
    };

    this.customers.push(newCustomer);
    const result = {
      success: true,
      customer: newCustomer,
      message: `Added ${newCustomer.name} with Customer ID ${newCustomer.id} and ₹${creditLimit.toLocaleString('en-IN')} credit limit.`,
    };
    this.recordAudit('register_customer', auditArgs, 'PASSED', result, start);
    this.recordExcelAudit({
      eventType: 'New Customer',
      source: args.source ?? 'UI',
      customerId: newCustomer.id,
      customerName: newCustomer.name,
      details: `Phone: ${newCustomer.phone}, Lang: ${newCustomer.preferredLang}`,
      paymentStatus: pendingDue > 0 ? 'Unpaid' : '—',
      billTotal: pendingDue,
      paidAmount: 0,
      dueDelta: pendingDue,
      previousValue: 'New Account',
      newValue: `Limit ₹${creditLimit} / Due ₹${pendingDue}`,
    });
    return result;
  }

  updateCustomerLimit(args: {
    customerIdentifier: string;
    newCreditLimit: number;
    source?: 'UI' | 'Voice / Agent';
  }): Record<string, unknown> {
    const start = Date.now();
    const customer = this.findCustomer(args.customerIdentifier);
    if (!customer) {
      const err = {
        success: false,
        error: `Customer "${args.customerIdentifier}" not found by ID or name.`,
      };
      this.recordAudit('update_customer_limit', args, 'GUARDRAIL_BLOCKED', err, start);
      return err;
    }
    if (customer.cashUpiOnly) {
      const err = {
        success: false,
        error: `${customer.name} (${customer.id}) is Cash/UPI only and cannot have a Khata credit limit.`,
      };
      this.recordAudit('update_customer_limit', args, 'GUARDRAIL_BLOCKED', err, start);
      return err;
    }

    const prevLimit = customer.creditLimit;
    const nextLimit = Math.max(0, Math.round(Number(args.newCreditLimit) || 0));
    customer.creditLimit = nextLimit;

    const result = {
      success: true,
      customerId: customer.id,
      customerName: customer.name,
      previousCreditLimit: prevLimit,
      newCreditLimit: nextLimit,
      pendingDue: customer.pendingDue,
      availableCredit: Math.max(0, nextLimit - customer.pendingDue),
    };
    this.recordAudit('update_customer_limit', args, 'MODIFIED', result, start);
    this.recordExcelAudit({
      eventType: 'Limit Edit',
      source: args.source ?? 'UI',
      customerId: customer.id,
      customerName: customer.name,
      details: `Credit limit changed from ₹${prevLimit} to ₹${nextLimit}`,
      paymentStatus: '—',
      billTotal: 0,
      paidAmount: 0,
      dueDelta: 0,
      previousValue: `₹${prevLimit}`,
      newValue: `₹${nextLimit}`,
    });
    return result;
  }

  updateCustomerDue(args: {
    customerIdentifier: string;
    newPendingDue: number;
    paymentMethod?: 'Cash' | 'UPI';
    note?: string;
    source?: 'UI' | 'Voice / Agent';
  }): Record<string, unknown> {
    const start = Date.now();
    const customer = this.findCustomer(args.customerIdentifier);
    if (!customer) {
      const err = { success: false, error: `Customer "${args.customerIdentifier}" not found.` };
      this.recordAudit('update_customer_due', args, 'GUARDRAIL_BLOCKED', err, start);
      return err;
    }
    if (customer.cashUpiOnly) {
      const err = {
        success: false,
        error: `${customer.name} (${customer.id}) is Cash/UPI only and does not carry Khata dues.`,
      };
      this.recordAudit('update_customer_due', args, 'GUARDRAIL_BLOCKED', err, start);
      return err;
    }

    const prevDue = customer.pendingDue;
    const nextDue = Math.max(0, Math.round(Number(args.newPendingDue) || 0));
    const balanceDelta = nextDue - prevDue;
    const paidOff = balanceDelta < 0 ? Math.abs(balanceDelta) : 0;

    customer.pendingDue = nextDue;
    if (paidOff > 0) {
      customer.lastPaymentDate = new Date().toISOString().slice(0, 10);
      this.todaysCashUpiSales += paidOff;
    }

    const txn: LedgerEntry = {
      id: makeId('TXN'),
      timestamp: formatNowTime(),
      customerId: customer.id,
      customerName: customer.name,
      items: [],
      itemsSummary: paidOff > 0 ? `Due Settlement (${args.paymentMethod ?? 'Cash'})` : 'Manual Due Adjustment',
      mode: paidOff > 0 ? 'Credit Payment' : 'Khata',
      amount: Math.abs(balanceDelta),
      paidAmount: paidOff,
      unpaidAmount: balanceDelta > 0 ? balanceDelta : 0,
      billStatus: nextDue === 0 ? 'Paid' : paidOff > 0 ? 'Partial' : 'Unpaid',
      previousBalance: prevDue,
      newBalance: nextDue,
      status: 'Synced',
      note: args.note?.trim() || (paidOff > 0 ? `Received ₹${paidOff} towards Khata due` : 'Manual due balance update'),
      stockDeltas: [],
      balanceDelta,
      salesDelta: paidOff,
    };
    this.ledger.unshift(txn);

    const result = {
      success: true,
      transactionId: txn.id,
      customerId: customer.id,
      customerName: customer.name,
      previousDue: prevDue,
      newPendingDue: nextDue,
      paidOff,
    };
    this.recordAudit('update_customer_due', args, 'MODIFIED', result, start);
    this.recordExcelAudit({
      eventType: 'Dues Update',
      source: args.source ?? 'UI',
      customerId: customer.id,
      customerName: customer.name,
      details: txn.note || txn.itemsSummary,
      paymentStatus: nextDue === 0 ? 'Settled' : paidOff > 0 ? 'Partial' : 'Unpaid',
      billTotal: Math.abs(balanceDelta),
      paidAmount: paidOff,
      dueDelta: balanceDelta,
      previousValue: `₹${prevDue}`,
      newValue: `₹${nextDue}`,
    });
    return result;
  }

  addSku(args: {
    name: string;
    category?: 'Pharmacy' | 'Kirana';
    unit: string;
    unitPrice: number;
    stock: number;
    minThreshold: number;
    imageUrl?: string;
    source?: 'UI' | 'Voice / Agent';
  }): Record<string, unknown> {
    const start = Date.now();
    const cleanName = (args.name ?? '').trim();
    if (cleanName.length < 2) {
      const err = { success: false, error: 'Product name must be at least 2 characters.' };
      this.recordAudit('register_sku', args, 'GUARDRAIL_BLOCKED', err, start);
      return err;
    }

    const existing = this.findSku(cleanName);
    if (existing && normalizeQuery(existing.name) === normalizeQuery(cleanName)) {
      const err = { success: false, error: `Product "${existing.name}" already exists in the catalog.` };
      this.recordAudit('register_sku', args, 'GUARDRAIL_BLOCKED', err, start);
      return err;
    }

    const category: 'Pharmacy' | 'Kirana' = args.category === 'Pharmacy' ? 'Pharmacy' : 'Kirana';
    const cleanUnit = (args.unit ?? '').trim().toLowerCase() || 'packet';
    const unitPrice = Math.max(0.01, Math.round((Number(args.unitPrice) || 0) * 100) / 100);
    const stock = Math.max(0, Math.round(Number(args.stock) || 0));
    const minThreshold = Math.max(0, Math.round(Number(args.minThreshold) || 0));

    const slug = normalizeQuery(cleanName).replace(/\s+/g, '-').slice(0, 24);
    const id = `sku-${slug}-${Date.now().toString(36).slice(-4)}`;
    const norm = normalizeQuery(cleanName);
    const aliases = Array.from(new Set([norm, ...norm.split(' ').filter((w) => w.length >= 3)]));

    const safeImageUrl =
      typeof args.imageUrl === 'string' &&
      (args.imageUrl.startsWith('data:image/') || args.imageUrl.startsWith('/'))
        ? args.imageUrl
        : undefined;

    const newSku: SkuItem = {
      id,
      name: cleanName,
      aliases,
      category,
      unit: cleanUnit,
      unitPrice,
      stock,
      minThreshold,
      reorderQueued: stock <= minThreshold,
      ...(safeImageUrl ? { imageUrl: safeImageUrl } : {}),
    };

    this.skus.push(newSku);
    const result = {
      success: true,
      sku: newSku,
      message: `Added ${newSku.name} (₹${newSku.unitPrice}/${newSku.unit}, Stock: ${newSku.stock}).`,
    };
    this.recordAudit('register_sku', args, newSku.reorderQueued ? 'REORDER_TRIGGERED' : 'PASSED', result, start);
    this.recordExcelAudit({
      eventType: 'New Product',
      source: args.source ?? 'UI',
      customerId: newSku.id,
      customerName: newSku.name,
      details: `${newSku.category} · ₹${newSku.unitPrice}/${newSku.unit}, Stock ${newSku.stock}`,
      paymentStatus: '—',
      billTotal: 0,
      paidAmount: 0,
      dueDelta: 0,
      previousValue: 'New SKU',
      newValue: `₹${newSku.unitPrice} (${newSku.stock} ${newSku.unit})`,
    });
    return result;
  }

  updateSkuPrice(args: {
    skuIdentifier: string;
    newUnitPrice: number;
    source?: 'UI' | 'Voice / Agent';
  }): Record<string, unknown> {
    const start = Date.now();
    const sku =
      this.skus.find((s) => s.id === args.skuIdentifier) ?? this.findSku(args.skuIdentifier);
    if (!sku) {
      const err = { success: false, error: `Product "${args.skuIdentifier}" not found.` };
      this.recordAudit('update_sku_price', args, 'GUARDRAIL_BLOCKED', err, start);
      return err;
    }

    const nextPrice = Math.round((Number(args.newUnitPrice) || 0) * 100) / 100;
    if (!Number.isFinite(nextPrice) || nextPrice <= 0 || nextPrice > 1_000_000) {
      const err = { success: false, error: 'Unit price must be greater than ₹0.' };
      this.recordAudit('update_sku_price', args, 'GUARDRAIL_BLOCKED', err, start);
      return err;
    }

    const prevPrice = sku.unitPrice;
    sku.unitPrice = nextPrice;

    const result = {
      success: true,
      sku: { ...sku, aliases: [...sku.aliases] },
      previousPrice: prevPrice,
      newUnitPrice: nextPrice,
      message: `Updated ${sku.name} daily unit price from ₹${prevPrice} to ₹${nextPrice}/${sku.unit}.`,
    };
    this.recordAudit('update_sku_price', args, 'PASSED', result, start);
    this.recordExcelAudit({
      eventType: 'Price Update',
      source: args.source ?? 'UI',
      customerId: sku.id,
      customerName: sku.name,
      details: `Updated daily unit price for ${sku.name} (${sku.unit})`,
      paymentStatus: '—',
      billTotal: 0,
      paidAmount: 0,
      dueDelta: 0,
      previousValue: `₹${prevPrice}`,
      newValue: `₹${nextPrice}`,
    });
    return result;
  }

  recordItemizedBill(args: {
    customerIdentifier: string;
    items: Array<{
      skuId?: string;
      itemName: string;
      unit?: string;
      quantity: number;
      unitPrice: number;
      paid: boolean;
    }>;
    paymentMethod?: 'Cash' | 'UPI';
    paidAmountOverride?: number;
    note?: string;
    ownerOverride?: boolean;
  }): Record<string, unknown> {
    const start = Date.now();
    const customer = this.findCustomer(args.customerIdentifier);
    if (!customer) {
      const err = { success: false, error: `Customer "${args.customerIdentifier}" not found.` };
      this.recordAudit('record_itemized_bill', args, 'GUARDRAIL_BLOCKED', err, start);
      return err;
    }

    const rawItems = args.items ?? [];
    if (rawItems.length === 0) {
      const err = { success: false, error: 'Please add at least one item to the bill.' };
      this.recordAudit('record_itemized_bill', args, 'GUARDRAIL_BLOCKED', err, start);
      return err;
    }

    const lineItems: LedgerLineItem[] = [];
    for (const item of rawItems) {
      const itemName = (item.itemName ?? '').trim();
      if (!itemName) {
        return { success: false, error: 'Every item row must have an item name.' };
      }
      const qty = Math.max(1, Math.round(Number(item.quantity) || 1));
      const price = Math.max(0, Math.round((Number(item.unitPrice) || 0) * 100) / 100);
      const matchedSku =
        (item.skuId ? this.skus.find((s) => s.id === item.skuId) : undefined) ??
        this.findSku(itemName);
      lineItems.push({
        skuId: matchedSku?.id ?? `custom-${normalizeQuery(itemName).replace(/\s+/g, '-').slice(0, 18)}`,
        skuName: matchedSku?.name ?? itemName,
        unit: (item.unit ?? matchedSku?.unit ?? 'unit').trim() || 'unit',
        quantity: qty,
        unitPrice: price,
        lineTotal: Math.round(qty * price * 100) / 100,
        paid: Boolean(item.paid),
      });
    }

    const totalAmount = Math.round(lineItems.reduce((sum, li) => sum + li.lineTotal, 0) * 100) / 100;
    const itemsPaidSum = Math.round(lineItems.reduce((sum, li) => sum + (li.paid ? li.lineTotal : 0), 0) * 100) / 100;
    const paidAmount =
      args.paidAmountOverride !== undefined && Number.isFinite(Number(args.paidAmountOverride))
        ? Math.max(0, Math.min(totalAmount, Math.round(Number(args.paidAmountOverride) * 100) / 100))
        : itemsPaidSum;
    const unpaidAmount = Math.max(0, Math.round((totalAmount - paidAmount) * 100) / 100);

    if (unpaidAmount > 0 && customer.cashUpiOnly) {
      const err = {
        success: false,
        blocked: true,
        error: `${customer.name} (${customer.id}) is Cash/UPI only and cannot leave ₹${unpaidAmount} unpaid on Khata.`,
      };
      this.recordAudit('record_itemized_bill', args, 'GUARDRAIL_BLOCKED', err, start);
      return err;
    }

    const projectedDue = customer.pendingDue + unpaidAmount;
    if (unpaidAmount > 0 && projectedDue > customer.creditLimit && !args.ownerOverride) {
      const excessAmount = projectedDue - customer.creditLimit;
      const err = {
        success: false,
        blocked: true,
        requiresOwnerOverride: true,
        excessAmount,
        projectedDue,
        creditLimit: customer.creditLimit,
        error: `Unpaid ₹${unpaidAmount.toLocaleString('en-IN')} pushes ${customer.name}'s due to ₹${projectedDue.toLocaleString('en-IN')}, exceeding ₹${customer.creditLimit.toLocaleString('en-IN')} limit by ₹${excessAmount.toLocaleString('en-IN')}. Enable Shopkeeper Override to proceed.`,
      };
      this.recordAudit('record_itemized_bill', args, 'GUARDRAIL_BLOCKED', err, start);
      return err;
    }

    const stockDeltas: Array<{ skuId: string; delta: number }> = [];
    const triggeredReorders: string[] = [];
    for (const li of lineItems) {
      const sku = this.skus.find((s) => s.id === li.skuId);
      if (sku) {
        const prevStock = sku.stock;
        const nextStock = Math.max(0, prevStock - li.quantity);
        sku.stock = nextStock;
        stockDeltas.push({ skuId: sku.id, delta: nextStock - prevStock });
        if (sku.stock <= sku.minThreshold) {
          sku.reorderQueued = true;
          triggeredReorders.push(sku.name);
        }
      }
    }

    const prevBalance = customer.pendingDue;
    if (unpaidAmount > 0) {
      customer.pendingDue += unpaidAmount;
    }
    if (paidAmount > 0) {
      this.todaysCashUpiSales = Math.round((this.todaysCashUpiSales + paidAmount) * 100) / 100;
      customer.lastPaymentDate = new Date().toISOString().slice(0, 10);
      if (customer.cashUpiOnly) {
        customer.totalCredited = Math.round(((customer.totalCredited ?? 0) + paidAmount) * 100) / 100;
      }
    }

    const payMethod = args.paymentMethod === 'UPI' ? 'UPI' : 'Cash';
    const mode: PaymentMode =
      unpaidAmount === 0
        ? payMethod
        : paidAmount === 0
        ? 'Khata'
        : 'Mixed (Paid + Khata)';
    const billStatus: BillPaymentStatus =
      unpaidAmount === 0 ? 'Paid' : paidAmount > 0 ? 'Partial' : 'Unpaid';

    const itemsSummary = lineItems
      .map((i) => `${i.quantity} ${i.unit} ${i.skuName} (${i.paid ? 'Paid' : 'Unpaid'})`)
      .join(', ');

    const txn: LedgerEntry = {
      id: makeId('TXN'),
      timestamp: formatNowTime(),
      customerId: customer.id,
      customerName: customer.name,
      items: lineItems,
      itemsSummary,
      mode,
      amount: totalAmount,
      paidAmount,
      unpaidAmount,
      billStatus,
      previousBalance: prevBalance,
      newBalance: customer.pendingDue,
      status: 'Synced',
      note: [
        billStatus === 'Partial'
          ? `Paid ₹${paidAmount.toLocaleString('en-IN')} (${payMethod}) · Unpaid ₹${unpaidAmount.toLocaleString('en-IN')} added to Khata`
          : billStatus === 'Paid'
          ? `Full bill paid via ${payMethod}`
          : `Added ₹${unpaidAmount.toLocaleString('en-IN')} to Khata`,
        args.ownerOverride ? 'Owner Override' : '',
        args.note?.trim() ?? '',
      ]
        .filter(Boolean)
        .join(' · '),
      stockDeltas,
      balanceDelta: unpaidAmount,
      salesDelta: paidAmount,
    };

    this.ledger.unshift(txn);

    for (const skuName of triggeredReorders) {
      this.triggerReorderAlert({ skuName, reason: 'Stock at or below MinThreshold after itemized bill' });
    }

    const result = {
      success: true,
      transactionId: txn.id,
      customerId: customer.id,
      customerName: customer.name,
      billStatus,
      totalAmount,
      paidAmount,
      unpaidAmount,
      newBalance: customer.pendingDue,
      triggeredReorders,
    };
    this.recordAudit(
      'record_itemized_bill',
      args,
      args.ownerOverride ? 'OVERRIDDEN' : triggeredReorders.length > 0 ? 'REORDER_TRIGGERED' : 'PASSED',
      result,
      start
    );
    this.recordExcelAudit({
      eventType: 'Transaction',
      source: 'UI',
      customerId: customer.id,
      customerName: customer.name,
      details: `${itemsSummary} [${mode}]`,
      paymentStatus: billStatus,
      billTotal: totalAmount,
      paidAmount,
      dueDelta: unpaidAmount,
      previousValue: `₹${prevBalance}`,
      newValue: `₹${customer.pendingDue}`,
    });
    return result;
  }

  creditWalkInPayment(args: {
    amount: number;
    paymentMethod?: 'Cash' | 'UPI';
    note?: string;
    source?: 'UI' | 'Voice / Agent';
  }): Record<string, unknown> {
    const start = Date.now();
    const walkInCustomer =
      this.customers.find((c) => c.cashUpiOnly) ?? this.findCustomer('CUST-100');
    if (!walkInCustomer) {
      const err = { success: false, error: 'Walk-in Counter account (CUST-100) not found.' };
      this.recordAudit('credit_walkin_payment', args, 'GUARDRAIL_BLOCKED', err, start);
      return err;
    }

    const amount = Math.round((Number(args.amount) || 0) * 100) / 100;
    if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) {
      const err = { success: false, error: 'Walk-in payment amount must be between ₹0.01 and ₹1,00,00,000.' };
      this.recordAudit('credit_walkin_payment', args, 'GUARDRAIL_BLOCKED', err, start);
      return err;
    }

    const payMethod: 'Cash' | 'UPI' = args.paymentMethod === 'UPI' ? 'UPI' : 'Cash';
    const prevCredited = walkInCustomer.totalCredited ?? 0;
    const nextCredited = Math.round((prevCredited + amount) * 100) / 100;
    walkInCustomer.totalCredited = nextCredited;
    walkInCustomer.lastPaymentDate = new Date().toISOString().slice(0, 10);
    this.todaysCashUpiSales = Math.round((this.todaysCashUpiSales + amount) * 100) / 100;

    const noteText =
      args.note?.trim() ||
      `Credited ₹${amount.toLocaleString('en-IN')} (${payMethod}) to Walk-in Customer`;

    const txn: LedgerEntry = {
      id: makeId('TXN'),
      timestamp: formatNowTime(),
      customerId: walkInCustomer.id,
      customerName: walkInCustomer.name,
      items: [],
      itemsSummary: `Walk-in Customer Payment (${payMethod})`,
      mode: payMethod,
      amount,
      paidAmount: amount,
      unpaidAmount: 0,
      billStatus: 'Paid',
      previousBalance: 0,
      newBalance: 0,
      status: 'Synced',
      note: `${noteText} · Walk-in Total ₹${nextCredited.toLocaleString('en-IN')}`,
      stockDeltas: [],
      balanceDelta: 0,
      salesDelta: amount,
    };
    this.ledger.unshift(txn);

    const result = {
      success: true,
      transactionId: txn.id,
      customerId: walkInCustomer.id,
      customerName: walkInCustomer.name,
      paymentMethod: payMethod,
      amountCredited: amount,
      previousWalkInCredited: prevCredited,
      newWalkInCredited: nextCredited,
      todaysCashUpiSales: this.todaysCashUpiSales,
    };
    this.recordAudit('credit_walkin_payment', args, 'PASSED', result, start);
    this.recordExcelAudit({
      eventType: 'Walk-in Credit',
      source: args.source ?? 'UI',
      customerId: walkInCustomer.id,
      customerName: walkInCustomer.name,
      details: `${noteText} [${payMethod}]`,
      paymentStatus: 'Paid',
      billTotal: amount,
      paidAmount: amount,
      dueDelta: 0,
      previousValue: `₹${prevCredited}`,
      newValue: `₹${nextCredited}`,
    });
    return result;
  }
}

export const store = new VaniOpsStore();
