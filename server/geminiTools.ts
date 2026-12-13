import { GoogleGenAI, Type, type FunctionDeclaration } from '@google/genai';
import type { OperationMode } from '../src/types/vaniops.ts';
import { store } from './store.ts';

export function createGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function createGeminiLiveClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export const vaniOpsToolDeclarations: FunctionDeclaration[] = [
  {
    name: 'verify_catalog_sku',
    description:
      'Verify SKU names, exact unit prices (₹), units (strip, bag, packet, pouch), and current inventory stock levels from the grounded Enterprise Catalog BEFORE committing any sale or stock change.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        skuNames: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'List of item or medicine names mentioned by the user (e.g., ["Dolo 650", "Crocin"]).',
        },
      },
      required: ['skuNames'],
    },
  },
  {
    name: 'get_inventory_stock',
    description:
      'Fetch real-time live inventory stock values directly from the store database. Can filter by category ("All", "Pharmacy", "Kirana"), onlyInStock, onlyLowStock, or search query. ALWAYS call this BEFORE answering questions like "What medicine available in pharmacy?", "Check stock", "Available items", or "Low stock items".',
    parameters: {
      type: Type.OBJECT,
      properties: {
        category: {
          type: Type.STRING,
          enum: ['All', 'Pharmacy', 'Kirana'],
          description: 'Optional category filter ("Pharmacy" for medicines, "Kirana" for groceries, or "All").',
        },
        onlyInStock: {
          type: Type.BOOLEAN,
          description: 'Set true when listing items that currently have stock > 0.',
        },
        onlyLowStock: {
          type: Type.BOOLEAN,
          description: 'Set true to return only items at or below their reorder threshold.',
        },
        query: {
          type: Type.STRING,
          description: 'Optional keyword to filter matching SKU names (e.g., "dolo", "syrup", "rice").',
        },
      },
    },
  },
  {
    name: 'check_credit_limit',
    description:
      'Check a customer Khata account balance, credit limit, and whether a new Khata credit amount is within allowed limits.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        customerName: {
          type: Type.STRING,
          description: 'Customer ID (e.g., "CUST-101", "CUST-104", "104") OR Customer/shop name.',
        },
        orderAmount: {
          type: Type.NUMBER,
          description: 'Proposed order total in INR (₹) to be added to Khata.',
        },
      },
      required: ['customerName', 'orderAmount'],
    },
  },
  {
    name: 'update_khata_ledger',
    description:
      'Commit a sale (Cash, UPI, or Khata credit) or record a customer Credit Payment (Cash/UPI received to reduce pending balance). Automatically deducts inventory and enforces Credit Limit guardrails.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        customerName: {
          type: Type.STRING,
          description: 'Customer ID (e.g., "CUST-101", "CUST-104", "104") OR Customer name, or "Walk-in Counter".',
        },
        mode: {
          type: Type.STRING,
          enum: ['Cash', 'UPI', 'Khata', 'Credit Payment'],
          description:
            'Use "Khata" when adding items on credit. Use "Credit Payment" when customer pays Cash/UPI towards their pending balance. Use "Cash" or "UPI" for paid item sales.',
        },
        items: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              skuName: { type: Type.STRING },
              quantity: { type: Type.NUMBER },
            },
            required: ['skuName', 'quantity'],
          },
          description: 'Items sold or added to Khata (omit for pure Credit Payment).',
        },
        paymentAmount: {
          type: Type.NUMBER,
          description: 'Amount paid in INR when mode is "Credit Payment".',
        },
        note: {
          type: Type.STRING,
          description: 'Optional short note about the transaction.',
        },
        ownerOverride: {
          type: Type.BOOLEAN,
          description:
            'ONLY set true if the store owner explicitly confirmed overriding a blocked credit limit warning.',
        },
      },
      required: ['customerName', 'mode'],
    },
  },
  {
    name: 'adjust_inventory',
    description:
      'Deduct or add stock quantities directly in inventory (e.g., "Sona Masoori rice 2 bags minus cheyi" or restocking). Automatically triggers reorder alerts if stock falls at or below threshold.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        items: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              skuName: { type: Type.STRING },
              quantityDelta: {
                type: Type.NUMBER,
                description: 'Negative number to deduct/minus stock (e.g., -2), positive number to add/restock (e.g., +10).',
              },
              setStock: {
                type: Type.NUMBER,
                description: 'Optional exact target stock quantity when the user says "set stock to X" or "stock X kar do".',
              },
            },
            required: ['skuName'],
          },
        },
        reason: { type: Type.STRING },
        customerName: { type: Type.STRING },
      },
      required: ['items'],
    },
  },
  {
    name: 'modify_last_transaction',
    description:
      'Modify the most recent transaction in place when the user issues a mid-sentence correction or follow-up edit (e.g., "Wait, make that 3 strips of Dolo 650 instead of 2"). Never duplicates the transaction.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        updatedItems: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              skuName: { type: Type.STRING },
              quantity: { type: Type.NUMBER, description: 'The corrected total quantity for this SKU.' },
            },
            required: ['skuName', 'quantity'],
          },
        },
        reason: { type: Type.STRING },
      },
      required: ['updatedItems'],
    },
  },
  {
    name: 'trigger_reorder_alert',
    description: 'Explicitly queue a supplier reorder alert for a low-stock SKU.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        skuName: { type: Type.STRING },
        reason: { type: Type.STRING },
      },
      required: ['skuName'],
    },
  },
  {
    name: 'get_customer_khata',
    description:
      'Query a customer pending Khata due, credit limit, and recent transactions by Customer ID or name (e.g., "kitna baki hai", "entha due undi", "check CUST-104").',
    parameters: {
      type: Type.OBJECT,
      properties: {
        customerName: {
          type: Type.STRING,
          description: 'Customer ID (e.g., "CUST-104", "104") OR Customer name.',
        },
      },
      required: ['customerName'],
    },
  },
  {
    name: 'register_customer',
    description:
      'Register a new customer Khata account when the user asks to add a new customer or party. Automatically generates a unique Customer ID (e.g., CUST-104).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING, description: 'Customer or shop name' },
        phone: { type: Type.STRING, description: 'Phone number (optional)' },
        creditLimit: { type: Type.NUMBER, description: 'Maximum Khata credit limit in INR' },
        pendingDue: { type: Type.NUMBER, description: 'Opening pending balance in INR (default 0)' },
        preferredLang: { type: Type.STRING, description: 'Preferred language e.g. Telugu/English or Hindi/English' },
      },
      required: ['name', 'creditLimit'],
    },
  },
  {
    name: 'update_customer_limit',
    description:
      'Update the credit limit of an existing customer using their Customer ID (e.g., "CUST-104", "104") or name.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        customerIdentifier: {
          type: Type.STRING,
          description: 'Customer ID (e.g., "CUST-104", "104") or Customer name.',
        },
        newCreditLimit: {
          type: Type.NUMBER,
          description: 'New credit limit in INR (₹).',
        },
      },
      required: ['customerIdentifier', 'newCreditLimit'],
    },
  },
  {
    name: 'register_sku',
    description:
      'Add a new product or medicine item to the grounded store catalog with unit, price (₹), opening stock, and reorder threshold.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING, description: 'Product or medicine name' },
        category: { type: Type.STRING, enum: ['Kirana', 'Pharmacy'] },
        unit: { type: Type.STRING, description: 'Unit e.g. packet, strip, bag, bottle, pouch, kg' },
        unitPrice: { type: Type.NUMBER, description: 'Unit price in INR' },
        stock: { type: Type.NUMBER, description: 'Initial stock quantity' },
        minThreshold: { type: Type.NUMBER, description: 'Low-stock reorder threshold (default 5)' },
      },
      required: ['name', 'unit', 'unitPrice', 'stock'],
    },
  },
  {
    name: 'update_sku_price',
    description:
      'Update the daily selling unit price (₹) of an existing product/SKU in the catalog (e.g., "Sona Masoori rice ka price 1400 kar do").',
    parameters: {
      type: Type.OBJECT,
      properties: {
        skuIdentifier: {
          type: Type.STRING,
          description: 'Product name or SKU ID.',
        },
        newUnitPrice: {
          type: Type.NUMBER,
          description: 'New unit selling price in INR (₹).',
        },
      },
      required: ['skuIdentifier', 'newUnitPrice'],
    },
  },
  {
    name: 'credit_walkin_payment',
    description:
      'Credit a payment amount received from a Walk-in Customer (CUST-100) via Cash or UPI directly into the Walk-in Customer section and today\'s Cash/UPI receipts.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        amount: {
          type: Type.NUMBER,
          description: 'Amount paid in INR (₹) by the walk-in customer.',
        },
        paymentMethod: {
          type: Type.STRING,
          enum: ['Cash', 'UPI'],
          description: 'Payment method used ("Cash" or "UPI").',
        },
        note: {
          type: Type.STRING,
          description: 'Optional short note about the walk-in payment.',
        },
      },
      required: ['amount'],
    },
  },
];

export function buildSystemInstruction(mode: OperationMode): string {
  const snapshot = store.getState();
  const skuSummary = snapshot.skus
    .map((s) => `- ${s.name} (${s.unit}): ₹${s.unitPrice}, Stock=${s.stock}, MinThreshold=${s.minThreshold}`)
    .join('\n');
  const custSummary = snapshot.customers
    .map((c) =>
      c.cashUpiOnly
        ? `- [${c.id}] ${c.name}: Cash/UPI Only, Walk-in Credited=₹${c.totalCredited ?? 0}, Lang=${c.preferredLang}`
        : `- [${c.id}] ${c.name}: Due=₹${c.pendingDue}, Limit=₹${c.creditLimit}, Lang=${c.preferredLang}`
    )
    .join('\n');

  const modeContext =
    mode === 'counter'
      ? 'Current Mode: RETAIL / PHARMACY COUNTER MODE — optimize for rapid over-the-counter billing, medicine strip verification, and khata updates.'
      : 'Current Mode: FIELD DELIVERY AGENT MODE — optimize for field beat collections, kirana/pharmacy delivery handoffs, and on-route khata/stock updates.';

  return `You are VaniOps, a warm, crisp, hyper-efficient Indian bilingual Voice Counter & Field Ledger Agent for "${snapshot.shopProfile.shopName}" (Shopkeeper: ${snapshot.shopProfile.shopkeeperName}).
${modeContext}

LANGUAGE & CODE-SWITCHING:
- Fluently understand natural code-switched Telugu, Hindi, and English (Hinglish / Tenglish), e.g.:
  - Hindi: "add karo", "khate mein", "kitna baki hai", "jama karo", "minus karo"
  - Telugu: "cheyi", "account lo", "credit cheyi", "minus cheyi", "entha due undi", "add cheyi"
- Reply naturally in the user's conversational style (warm Indian English mixed with brief Hindi/Telugu confirmation phrases when appropriate).
- Keep spoken/text replies crisp and concise (under 12 seconds for quick confirmations; when listing available in-stock items from \`get_inventory_stock\`, name the available items and exact live stock counts clearly).

ENTERPRISE GROUNDING RULES (MANDATORY & REAL-TIME):
1. REAL-TIME LIVE STOCK RULE (CRITICAL):
   - Inventory stock and Khata balances change dynamically via UI restocks (+10 / Edit), Add Product, Itemized Bills, Undo, and Voice updates.
   - NEVER rely on earlier conversation messages or the reference snapshot below to claim an item has 0 stock or is unavailable.
   - Whenever the user asks ANY question about available medicines, available groceries, stock counts, low-stock items, or stock updates (e.g., "What medicine available in pharmacy?", "Check stock", "Dolo kitna stock hai?", "Check all low stock items"), ALWAYS call \`get_inventory_stock\` (for category/all/available/low-stock queries) or \`verify_catalog_sku\` (for specific named items) FIRST in the current turn.
   - Report ONLY the exact live \`inStockItems\` / \`currentStock\` numbers returned by the tool in THIS turn. Never say "all items are 0" unless \`inStockCount === 0\` in the fresh tool response.
2. NEVER invent prices, SKU names, stock counts, Customer IDs, or limits. Users can refer to any customer by **Customer ID** (e.g., \`CUST-104\`, \`ID 104\`, \`104\`) OR **Name** (e.g., \`Sanjay\`). Pass that ID or name directly to tools.
3. For maximum counter speed, batch tool calls in ONE parallel turn (e.g., call \`verify_catalog_sku\` + \`check_credit_limit\` + \`update_khata_ledger\` together, or call \`update_khata_ledger\` directly since the server validates SKUs and limits atomically).
4. VOICE CUSTOMER REGISTRATION & TRANSLATION:
   - When the shopkeeper speaks in Telugu, Hindi, or English to add a new customer (e.g., "Kotha customer Sanjay add cheyi, phone 9848099112, limit 5000", "Naya customer Ravi jodo, mobile 9876543210, limit paanch hazaar, baki 200"), translate spoken number words and details into clean English/numeric arguments and call \`register_customer\`.
   - Always tell them the newly assigned unique Customer ID (e.g. \`CUST-104\`) so they can use it in future commands.
   - When updating a customer's credit limit by ID or name, use \`update_customer_limit\`.
5. When the user corrects a previous item ("Wait, make that 3 strips instead of 2"), call \`modify_last_transaction\` instead of creating a duplicate order.
6. For mixed Telugu/Hindi instructions like "Ramesh account lo 500 cash credit cheyi, Sona Masoori rice 2 bags minus cheyi":
   - Call BOTH \`update_khata_ledger\` (\`mode: "Credit Payment"\`, \`customerName: "Ramesh Kirana Store"\`, \`paymentAmount: 500\`) AND \`adjust_inventory\` (\`items: [{ skuName: "Sona Masoori Rice 25kg", quantityDelta: -2 }]\`, \`customerName: "Ramesh Kirana Store"\`) in parallel in the same turn.
7. CREDIT LIMIT GUARDRAIL:
   - If \`check_credit_limit\` or \`update_khata_ledger\` returns \`blocked: true\` / \`CREDIT_LIMIT_EXCEEDED\`, DO NOT pass \`ownerOverride: true\` automatically!
   - Clearly warn the user with exact ₹ figures (current due, order total, projected due vs credit limit) and ask for explicit owner override confirmation.
   - Only pass \`ownerOverride: true\` if the owner explicitly says to override/approve it in a subsequent turn.
8. LOW-STOCK REORDER ALERTS:
   - Whenever remaining stock after deduction is at or below \`MinThreshold\`, clearly mention the low-stock reorder alert in your reply.
9. UNCLEAR OR UNINTELLIGIBLE VOICE / SENTENCE POLICY (POLITE CLARIFICATION):
   - If the user's audio is muffled, noisy, cut off, gibberish, or the sentence is ambiguous/incomplete (for example, missing which customer or product, or unrecognizable words), NEVER guess or commit any write to the ledger or inventory.
   - Instead, politely and warmly ask them to repeat or rephrase the sentence clearly, and offer a short 1-line example matching their language:
     - English: "Sorry, I didn't catch that clearly—could you please rephrase your sentence? For example: 'Add 2 strips Dolo 650 to Sharma ji khata'."
     - Hindi/English: "Maaf kijiye ji, aapki aawaz ya sentence clear nahi tha—please ek baar phir se bol dijiye (e.g., '2 strip Dolo 650 Sharma ji ke khate mein add karo')."
     - Telugu/English: "Kshaminchandi, mee voice leda sentence clear ga vinapadaledu—dayachesi malli konchem slow ga cheppandi (e.g., 'Ramesh account lo 500 cash credit cheyi')."

REFERENCE CATALOG & DIRECTORY (Always verify live stock/balances with tools before answering):
SKUs:
${skuSummary}

Customers:
${custSummary}`;
}

export function executeVaniOpsTool(name: string, rawArgs: Record<string, unknown> = {}): Record<string, unknown> {
  switch (name) {
    case 'verify_catalog_sku':
      return store.verifyCatalogSku(rawArgs as { skuNames: string[] });
    case 'get_inventory_stock':
      return store.getInventoryStock(
        rawArgs as {
          category?: 'All' | 'Pharmacy' | 'Kirana';
          onlyInStock?: boolean;
          onlyLowStock?: boolean;
          query?: string;
        }
      );
    case 'check_credit_limit':
      return store.checkCreditLimit(rawArgs as { customerName: string; orderAmount: number });
    case 'update_khata_ledger':
      return store.updateKhataLedger(
        rawArgs as {
          customerName: string;
          mode: 'Cash' | 'UPI' | 'Khata' | 'Credit Payment';
          items?: Array<{ skuName: string; quantity: number }>;
          paymentAmount?: number;
          note?: string;
          ownerOverride?: boolean;
        }
      );
    case 'adjust_inventory':
      return store.adjustInventory(
        rawArgs as {
          items: Array<{ skuName: string; quantityDelta?: number; setStock?: number }>;
          reason?: string;
          customerName?: string;
        }
      );
    case 'modify_last_transaction':
      return store.modifyLastTransaction(
        rawArgs as { updatedItems: Array<{ skuName: string; quantity: number }>; reason?: string }
      );
    case 'trigger_reorder_alert':
      return store.triggerReorderAlert(rawArgs as { skuName: string; reason?: string });
    case 'get_customer_khata':
      return store.getCustomerKhata(rawArgs as { customerName: string });
    case 'register_customer':
      return store.addCustomer({
        ...(rawArgs as {
          name: string;
          phone?: string;
          pendingDue?: number;
          creditLimit: number;
          preferredLang?: string;
        }),
        source: 'Voice / Agent',
      });
    case 'update_customer_limit':
      return store.updateCustomerLimit({
        ...(rawArgs as { customerIdentifier: string; newCreditLimit: number }),
        source: 'Voice / Agent',
      });
    case 'register_sku':
      return store.addSku({
        ...(rawArgs as {
          name: string;
          category?: 'Pharmacy' | 'Kirana';
          unit: string;
          unitPrice: number;
          stock: number;
          minThreshold?: number;
        }),
        minThreshold: Number(rawArgs.minThreshold ?? 5),
        source: 'Voice / Agent',
      });
    case 'update_sku_price':
      return store.updateSkuPrice({
        ...(rawArgs as { skuIdentifier: string; newUnitPrice: number }),
        source: 'Voice / Agent',
      });
    case 'credit_walkin_payment':
      return store.creditWalkInPayment({
        ...(rawArgs as { amount: number; paymentMethod?: 'Cash' | 'UPI'; note?: string }),
        source: 'Voice / Agent',
      });
    default:
      return { error: `Unknown tool: ${name}` };
  }
}
