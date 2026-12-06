import fs from 'node:fs';
import path from 'node:path';
import ExcelJS from 'exceljs';
import type { VaniOpsState } from '../src/types/vaniops.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
export const AUDIT_EXCEL_PATH = path.join(DATA_DIR, 'vaniops_audit_history.xlsx');

function sanitizeExcelText(value: unknown): string {
  // Strip illegal XML 1.0 control characters so Excel never rejects the workbook XML
  const cleaned = String(value ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ');
  if (/^[=+\-@\t\r]/.test(cleaned)) {
    return `'${cleaned}`;
  }
  return cleaned;
}

function styleHeaderRow(row: ExcelJS.Row) {
  row.eachCell((cell) => {
    cell.font = {
      name: 'Calibri',
      family: 2,
      bold: true,
      color: { argb: 'FFFFFFFF' },
      size: 11,
    };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF0B1F3A' },
    };
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
  });
  row.height = 24;
}

const STANDARD_SHEET_OPTIONS = {
  properties: { defaultRowHeight: 18, dyDescent: 0.25 },
  views: [{ state: 'frozen' as const, ySplit: 1 }],
  pageSetup: {
    paperSize: 9,
    orientation: 'landscape' as const,
    horizontalDpi: 300,
    verticalDpi: 300,
  },
};

export async function buildAuditWorkbook(state: VaniOpsState): Promise<ExcelJS.Workbook> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = sanitizeExcelText(state.shopProfile.shopkeeperName || 'VaniOps Store');
  workbook.lastModifiedBy = sanitizeExcelText(state.shopProfile.shopName || 'VaniOps');
  workbook.created = new Date();
  workbook.modified = new Date();

  // Sheet 1: Complete Audit History
  const auditSheet = workbook.addWorksheet('Audit History', STANDARD_SHEET_OPTIONS);

  auditSheet.columns = [
    { header: 'Event ID', key: 'id', width: 22 },
    { header: 'Date (ISO)', key: 'isoDate', width: 22 },
    { header: 'Time', key: 'timestamp', width: 14 },
    { header: 'Shop Name', key: 'shopName', width: 26 },
    { header: 'Shopkeeper Name', key: 'shopkeeperName', width: 20 },
    { header: 'Event Type', key: 'eventType', width: 18 },
    { header: 'Source', key: 'source', width: 14 },
    { header: 'Customer ID', key: 'customerId', width: 14 },
    { header: 'Customer Name', key: 'customerName', width: 22 },
    { header: 'Details / Items', key: 'details', width: 42 },
    { header: 'Payment Status', key: 'paymentStatus', width: 15 },
    { header: 'Bill Total (INR)', key: 'billTotal', width: 16 },
    { header: 'Paid Amount (INR)', key: 'paidAmount', width: 17 },
    { header: 'Due Delta (INR)', key: 'dueDelta', width: 16 },
    { header: 'Previous Value', key: 'previousValue', width: 20 },
    { header: 'New Value', key: 'newValue', width: 20 },
  ];
  styleHeaderRow(auditSheet.getRow(1));

  for (const entry of state.excelAuditRows) {
    auditSheet.addRow({
      id: sanitizeExcelText(entry.id),
      isoDate: sanitizeExcelText(entry.isoDate),
      timestamp: sanitizeExcelText(entry.timestamp),
      shopName: sanitizeExcelText(entry.shopName),
      shopkeeperName: sanitizeExcelText(entry.shopkeeperName),
      eventType: sanitizeExcelText(entry.eventType),
      source: sanitizeExcelText(entry.source),
      customerId: sanitizeExcelText(entry.customerId),
      customerName: sanitizeExcelText(entry.customerName),
      details: sanitizeExcelText(entry.details),
      paymentStatus: sanitizeExcelText(entry.paymentStatus),
      billTotal: Number(entry.billTotal) || 0,
      paidAmount: Number(entry.paidAmount) || 0,
      dueDelta: Number(entry.dueDelta) || 0,
      previousValue: sanitizeExcelText(entry.previousValue),
      newValue: sanitizeExcelText(entry.newValue),
    });
  }

  // Sheet 2: Customers and Khata Dues Snapshot
  const custSheet = workbook.addWorksheet('Customers and Dues', STANDARD_SHEET_OPTIONS);
  custSheet.columns = [
    { header: 'Customer ID', key: 'id', width: 14 },
    { header: 'Customer / Party Name', key: 'name', width: 24 },
    { header: 'Phone', key: 'phone', width: 18 },
    { header: 'Preferred Language', key: 'preferredLang', width: 18 },
    { header: 'Pending Due (INR)', key: 'pendingDue', width: 18 },
    { header: 'Credit Limit (INR)', key: 'creditLimit', width: 18 },
    { header: 'Last Payment Date', key: 'lastPaymentDate', width: 18 },
  ];
  styleHeaderRow(custSheet.getRow(1));

  for (const c of state.customers) {
    custSheet.addRow({
      id: sanitizeExcelText(c.id),
      name: sanitizeExcelText(c.name),
      phone: sanitizeExcelText(c.phone),
      preferredLang: sanitizeExcelText(c.preferredLang),
      pendingDue: Number(c.pendingDue) || 0,
      creditLimit: Number(c.creditLimit) || 0,
      lastPaymentDate: sanitizeExcelText(c.lastPaymentDate),
    });
  }

  // Sheet 3: Inventory Catalog Snapshot
  const skuSheet = workbook.addWorksheet('Inventory Catalog', STANDARD_SHEET_OPTIONS);
  skuSheet.columns = [
    { header: 'SKU ID', key: 'id', width: 18 },
    { header: 'Item / Product Name', key: 'name', width: 28 },
    { header: 'Category', key: 'category', width: 14 },
    { header: 'Unit', key: 'unit', width: 12 },
    { header: 'Unit Price (INR)', key: 'unitPrice', width: 16 },
    { header: 'Current Stock', key: 'stock', width: 14 },
    { header: 'Min Threshold', key: 'minThreshold', width: 14 },
    { header: 'Reorder Queued', key: 'reorderQueued', width: 15 },
  ];
  styleHeaderRow(skuSheet.getRow(1));

  for (const s of state.skus) {
    skuSheet.addRow({
      id: sanitizeExcelText(s.id),
      name: sanitizeExcelText(s.name),
      category: sanitizeExcelText(s.category),
      unit: sanitizeExcelText(s.unit),
      unitPrice: Number(s.unitPrice) || 0,
      stock: Number(s.stock) || 0,
      minThreshold: Number(s.minThreshold) || 0,
      reorderQueued: s.reorderQueued ? 'YES' : 'NO',
    });
  }

  return workbook;
}

export async function buildAuditWorkbookBuffer(state: VaniOpsState): Promise<Buffer> {
  const wb = await buildAuditWorkbook(state);
  const raw = await wb.xlsx.writeBuffer();
  const buffer = Buffer.isBuffer(raw) ? raw : Buffer.from(raw);
  if (buffer.length < 4 || buffer[0] !== 0x50 || buffer[1] !== 0x4b || buffer[2] !== 0x03 || buffer[3] !== 0x04) {
    throw new Error('Generated Excel buffer does not have a valid OOXML ZIP signature.');
  }
  return buffer;
}

let writeQueue: Promise<void> = Promise.resolve();

export function scheduleExcelSync(state: VaniOpsState): void {
  writeQueue = writeQueue
    .then(async () => {
      await fs.promises.mkdir(DATA_DIR, { recursive: true });
      const wb = await buildAuditWorkbook(state);
      await wb.xlsx.writeFile(AUDIT_EXCEL_PATH);
    })
    .catch((err) => {
      console.error('[VaniOps Excel Audit] Failed to sync workbook:', err);
    });
}
