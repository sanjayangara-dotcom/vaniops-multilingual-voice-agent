import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  Modality,
  ThinkingLevel,
  Type,
  type Content,
  type LiveServerMessage,
  type Part,
} from '@google/genai';
import { WebSocket, WebSocketServer } from 'ws';
import { buildAuditWorkbookBuffer } from './server/excelAudit.ts';
import {
  buildSystemInstruction,
  createGeminiClient,
  createGeminiLiveClient,
  executeVaniOpsTool,
  vaniOpsToolDeclarations,
} from './server/geminiTools.ts';
import { store } from './server/store.ts';
import type { OperationMode } from './src/types/vaniops.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const FIELD_DELIVERY_MODE_ENABLED = false;

const app = express();
app.use(express.json({ limit: '6mb' }));

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/api/live-ws' });

// Conversation history for /api/agent/command multi-turn context (e.g. Demo 1 -> Demo 2)
let textAgentHistory: Content[] = [];

interface ActiveLiveSessionEntry {
  sendSilentContext: (text: string) => void;
}
const activeLiveSessions = new Set<ActiveLiveSessionEntry>();

function syncAgentStateContext(summary: string) {
  if (textAgentHistory.length > 0) {
    textAgentHistory = [
      ...textAgentHistory.slice(-6),
      {
        role: 'user',
        parts: [
          {
            text: `[LIVE STORE STATE SYNC]: ${summary}. Previous stock or balance numbers in earlier turns are now outdated; always call get_inventory_stock or verify_catalog_sku to read live values.`,
          },
        ],
      },
      {
        role: 'model',
        parts: [
          {
            text: 'Understood. I will call live inventory and Khata tools before reporting any stock or balance.',
          },
        ],
      },
    ];
  }
  for (const entry of activeLiveSessions) {
    entry.sendSilentContext(
      `[LIVE STORE STATE SYNC - DO NOT SPEAK ALOUD]: ${summary}. Always call get_inventory_stock or verify_catalog_sku for current stock.`
    );
  }
}

function broadcastState(extra?: Record<string, unknown>) {
  const payload = JSON.stringify({
    type: 'state',
    state: store.getState(),
    ...extra,
  });
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(payload);
    }
  }
}

function extractErrorDetails(err: unknown): { code?: number; statusText?: string; message: string } {
  let raw: string;
  if (err instanceof Error) {
    raw = err.message;
  } else if (err && typeof err === 'object') {
    const obj = err as { message?: unknown; error?: { message?: unknown } };
    if (typeof obj.message === 'string' && obj.message) {
      raw = obj.message;
    } else if (obj.error && typeof obj.error.message === 'string') {
      raw = obj.error.message;
    } else {
      try {
        raw = JSON.stringify(err);
      } catch {
        raw = String(err);
      }
    }
  } else {
    raw = String(err);
  }
  const trimmed = raw.trim();
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as {
        error?: { code?: number; status?: string; message?: string };
        code?: number;
        status?: string;
        message?: string;
      };
      const inner = parsed.error ?? parsed;
      return {
        code: typeof inner.code === 'number' ? inner.code : undefined,
        statusText: typeof inner.status === 'string' ? inner.status : undefined,
        message: typeof inner.message === 'string' ? inner.message : raw,
      };
    } catch {
      // fall through to raw string
    }
  }
  return { message: raw };
}

function isTransientError(err: unknown): boolean {
  if (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
    return true;
  }
  const { code, statusText, message } = extractErrorDetails(err);
  const upper = `${statusText ?? ''} ${message}`.toUpperCase();
  return (
    code === 503 ||
    code === 500 ||
    code === 429 ||
    upper.includes('UNAVAILABLE') ||
    upper.includes('HIGH DEMAND') ||
    upper.includes('DEADLINE_EXCEEDED') ||
    upper.includes('TIMEOUT') ||
    upper.includes('ABORT') ||
    upper.includes('ETIMEDOUT') ||
    upper.includes('ECONNRESET')
  );
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  if (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
    return {
      status: 504,
      message: 'Gemini took too long to respond due to upstream load. Please tap Run again.',
    };
  }
  const { code, statusText, message } = extractErrorDetails(err);
  const combined = `${statusText ?? ''} ${message}`;
  if (
    combined.includes('GEMINI_API_KEY') ||
    combined.includes('API_KEY_INVALID') ||
    combined.includes('PERMISSION_DENIED') ||
    code === 403
  ) {
    return {
      status: 400,
      message: 'Gemini API key is missing or invalid. Please verify GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (code === 503 || combined.includes('UNAVAILABLE') || combined.toLowerCase().includes('high demand')) {
    return {
      status: 503,
      message: 'Gemini is temporarily experiencing high demand. Please retry in a few seconds.',
    };
  }
  if (combined.includes('RESOURCE_EXHAUSTED') || code === 429) {
    return {
      status: 429,
      message: 'Gemini API quota temporarily exceeded. Please try again in a moment.',
    };
  }
  return {
    status: code && code >= 400 && code < 600 ? code : 500,
    message: message || 'Upstream Gemini request failed.',
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

let preferFlashLiteUntil = 0;

async function generateWithFallback(
  ai: ReturnType<typeof createGeminiClient>,
  contents: Content[],
  systemInstruction: string
) {
  const skipPrimary = Date.now() < preferFlashLiteUntil;
  const attempts: Array<{ model: string; useLowThinking: boolean; timeoutMs: number; delayMs: number }> =
    skipPrimary
      ? [
          { model: 'gemini-3.5-flash-lite', useLowThinking: false, timeoutMs: 8000, delayMs: 0 },
          { model: 'gemini-4-hydrogen', useLowThinking: true, timeoutMs: 6000, delayMs: 150 },
        ]
      : [
          { model: 'gemini-4-hydrogen', useLowThinking: true, timeoutMs: 5000, delayMs: 0 },
          { model: 'gemini-3.5-flash-lite', useLowThinking: false, timeoutMs: 8000, delayMs: 100 },
          { model: 'gemini-3.5-flash-lite', useLowThinking: false, timeoutMs: 8000, delayMs: 300 },
        ];

  let lastError: unknown;
  for (const attempt of attempts) {
    if (attempt.delayMs > 0) {
      await sleep(attempt.delayMs);
    }
    try {
      return await ai.models.generateContent({
        model: attempt.model,
        contents,
        config: {
          systemInstruction,
          tools: [{ functionDeclarations: vaniOpsToolDeclarations }],
          abortSignal: AbortSignal.timeout(attempt.timeoutMs),
          ...(attempt.useLowThinking ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
        },
      });
    } catch (err) {
      lastError = err;
      if (!isTransientError(err)) {
        throw err;
      }
      if (attempt.model === 'gemini-4-hydrogen') {
        preferFlashLiteUntil = Date.now() + 180_000;
      }
    }
  }
  throw lastError;
}

// REST Endpoints
app.get('/api/state', (_req: Request, res: Response) => {
  res.json({ state: store.getState() });
});

app.post('/api/mode', (req: Request, res: Response) => {
  const mode = req.body?.mode;
  if (mode !== 'counter' && mode !== 'field') {
    res.status(400).json({ error: 'Invalid mode. Expected "counter" or "field".' });
    return;
  }
  if (mode === 'field' && !FIELD_DELIVERY_MODE_ENABLED) {
    res.status(403).json({
      error: 'Field Delivery Agent Mode is currently disabled.',
      state: store.getState(),
    });
    return;
  }
  const state = store.setMode(mode as OperationMode);
  broadcastState();
  res.json({ state });
});

app.post('/api/ledger/undo', (_req: Request, res: Response) => {
  const result = store.undoLastAction();
  if (result.undone) {
    syncAgentStateContext(`Rolled back transaction ${result.undone.id} (${result.undone.itemsSummary})`);
  }
  broadcastState();
  res.json(result);
});

app.post('/api/override/resolve', (req: Request, res: Response) => {
  const approve = Boolean(req.body?.approve);
  const result = store.resolvePendingOverride(approve);
  if (approve && result.success === true) {
    syncAgentStateContext(`Approved credit override for ${String(result.customerName ?? 'customer')}`);
  }
  broadcastState();
  res.json({ result, state: store.getState() });
});

app.post('/api/inventory/restock', (req: Request, res: Response) => {
  const skuId = typeof req.body?.skuId === 'string' ? req.body.skuId.trim() : '';
  if (!skuId) {
    res.status(400).json({ error: 'skuId is required.' });
    return;
  }
  const rawQuantity = req.body?.quantity;
  const parsedQuantity = rawQuantity === undefined ? 10 : Number(rawQuantity);
  if (!Number.isFinite(parsedQuantity) || parsedQuantity < 1 || parsedQuantity > 10_000) {
    res.status(400).json({ error: 'Restock count must be between 1 and 10,000.' });
    return;
  }
  const quantity = Math.round(parsedQuantity);
  const result = store.restockSku(skuId, quantity);
  if (!result.success) {
    res.status(404).json({ error: result.error || 'SKU not found.', state: result.state });
    return;
  }
  if (result.sku) {
    syncAgentStateContext(
      `Restocked +${quantity} ${result.sku.unit} of ${result.sku.name}; live stock is now ${result.sku.stock} ${result.sku.unit}`
    );
  }
  broadcastState();
  res.json({ ok: true, sku: result.sku, addedQuantity: result.addedQuantity, state: result.state });
});

app.post('/api/customers', (req: Request, res: Response) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim().slice(0, 30) : '';
  const preferredLang =
    typeof req.body?.preferredLang === 'string' ? req.body.preferredLang.trim().slice(0, 40) : '';
  const rawLimit = req.body?.creditLimit;
  const rawDue = req.body?.pendingDue;
  const creditLimit = Number(rawLimit);
  const pendingDue = Number(rawDue);

  const rawImageUrl = typeof req.body?.imageUrl === 'string' ? req.body.imageUrl.trim() : '';
  const imageUrl =
    rawImageUrl &&
    rawImageUrl.length <= 250_000 &&
    (rawImageUrl.startsWith('data:image/') || rawImageUrl.startsWith('/'))
      ? rawImageUrl
      : undefined;

  if (!name || name.length < 2 || name.length > 80) {
    res.status(400).json({ error: 'Customer name must be between 2 and 80 characters.' });
    return;
  }
  if (phone.replace(/\D/g, '').length < 10) {
    res.status(400).json({ error: 'Please enter a valid 10-digit phone number.' });
    return;
  }
  if (!preferredLang) {
    res.status(400).json({ error: 'Preferred language is required.' });
    return;
  }
  if (rawLimit === undefined || rawLimit === '' || !Number.isFinite(creditLimit) || creditLimit < 0 || creditLimit > 10_000_000) {
    res.status(400).json({ error: 'Credit limit must be a valid amount between ₹0 and ₹1,00,00,000.' });
    return;
  }
  if (rawDue === undefined || rawDue === '' || !Number.isFinite(pendingDue) || pendingDue < 0 || pendingDue > 10_000_000) {
    res.status(400).json({ error: 'Opening due must be a valid non-negative amount.' });
    return;
  }

  const result = store.addCustomer({
    name,
    phone,
    creditLimit,
    pendingDue,
    preferredLang,
    imageUrl,
    source: 'UI',
  });
  if (result.success !== true) {
    res.status(400).json({ error: String(result.error || 'Could not add customer.'), state: store.getState() });
    return;
  }
  const state = store.getState();
  broadcastState();
  res.json({ customer: result.customer, state });
});

app.post('/api/customers/voice-extract', async (req: Request, res: Response) => {
  const audioBase64 = typeof req.body?.audioBase64 === 'string' ? req.body.audioBase64.trim() : '';
  const rawMime = typeof req.body?.mimeType === 'string' ? req.body.mimeType.split(';')[0].trim().toLowerCase() : 'audio/webm';
  const transcriptText = typeof req.body?.transcriptText === 'string' ? req.body.transcriptText.trim() : '';

  if (!audioBase64 && !transcriptText) {
    res.status(400).json({ error: 'Provide either voice audio or spoken text to translate.' });
    return;
  }
  if (audioBase64 && audioBase64.length > 5_500_000) {
    res.status(400).json({ error: 'Voice recording is too long. Please keep it under 30 seconds.' });
    return;
  }
  if (transcriptText.length > 500) {
    res.status(400).json({ error: 'Spoken text must be under 500 characters.' });
    return;
  }
  const allowedAudioMimes = new Set([
    'audio/webm',
    'audio/mp4',
    'audio/ogg',
    'audio/wav',
    'audio/mpeg',
    'audio/mp3',
    'audio/aac',
    'audio/flac',
  ]);
  const safeMime = allowedAudioMimes.has(rawMime) ? rawMime : 'audio/webm';

  try {
    const ai = createGeminiClient();
    const extractionPrompt = `You are a multilingual Indian Kirana & Pharmacy voice translator.
Listen to or read the shopkeeper's spoken input (which may be in Telugu, Hindi, English, or code-switched Hinglish/Tenglish).
1. First judge if the voice audio or text is clear enough to understand (set isUnclear: false if understandable, or true if silent, noisy, garbled, unintelligible, or missing recognizable customer information).
2. If isUnclear is true, provide a warm, polite clarificationMessage asking the shopkeeper to repeat or rephrase clearly (e.g. "Sorry ji, voice clear nahi thi / samajh nahi aaya — could you please repeat the customer name, mobile number, and credit limit slowly?").
3. Transcribe what was spoken (spokenTranscript).
4. Translate it clearly into English (translatedEnglish).
5. Extract structured customer Khata registration fields:
   - name: Customer or shop name (proper case, e.g., "Sanjay" or "Priya Medicals"; empty string if not stated).
   - phone: 10-digit Indian phone number formatted cleanly (e.g., "+91-98480-11223" or 10 digits; empty string if not stated).
   - preferredLang: Must be one of "Telugu/English", "Hindi/English", or "English" based on what language the shopkeeper spoke or explicitly requested.
   - creditLimit: Numeric credit limit in INR (translate spoken Indian number words like "paanch hazaar"/"aidhu velu" -> 5000). Use -1 if not mentioned.
   - pendingDue: Numeric opening pending due in INR (0 if "no due"/"zero baki" or not mentioned).`;

    const parts: Part[] = audioBase64
      ? [{ inlineData: { mimeType: safeMime, data: audioBase64 } }, { text: extractionPrompt }]
      : [{ text: `${extractionPrompt}\n\nSpoken input: "${transcriptText}"` }];

    const modelsToTry =
      Date.now() < preferFlashLiteUntil
        ? ['gemini-3.5-flash-lite', 'gemini-4-hydrogen']
        : ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'];

    let responseText = '';
    let lastError: unknown;
    for (const modelName of modelsToTry) {
      try {
        const resp = await ai.models.generateContent({
          model: modelName,
          contents: [{ role: 'user', parts }],
          config: {
            responseMimeType: 'application/json',
            abortSignal: AbortSignal.timeout(10000),
            ...(modelName === 'gemini-4-hydrogen' ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                isUnclear: { type: Type.BOOLEAN },
                clarificationMessage: { type: Type.STRING },
                spokenTranscript: { type: Type.STRING },
                translatedEnglish: { type: Type.STRING },
                name: { type: Type.STRING },
                phone: { type: Type.STRING },
                preferredLang: { type: Type.STRING },
                creditLimit: { type: Type.NUMBER },
                pendingDue: { type: Type.NUMBER },
              },
              required: [
                'isUnclear',
                'clarificationMessage',
                'spokenTranscript',
                'translatedEnglish',
                'name',
                'phone',
                'preferredLang',
                'creditLimit',
                'pendingDue',
              ],
            },
          },
        });
        responseText = (resp.text ?? '').trim();
        break;
      } catch (err) {
        lastError = err;
        if (!isTransientError(err)) throw err;
        if (modelName === 'gemini-4-hydrogen') {
          preferFlashLiteUntil = Date.now() + 180_000;
        }
      }
    }

    if (!responseText) {
      throw lastError ?? new Error('No response from voice translator.');
    }

    const parsed = JSON.parse(responseText) as {
      isUnclear?: boolean;
      clarificationMessage?: string;
      spokenTranscript?: string;
      translatedEnglish?: string;
      name?: string;
      phone?: string;
      preferredLang?: string;
      creditLimit?: number;
      pendingDue?: number;
    };

    const langRaw = String(parsed.preferredLang ?? '').toLowerCase();
    const normalizedLang = langRaw.includes('telugu')
      ? 'Telugu/English'
      : langRaw.includes('hindi')
      ? 'Hindi/English'
      : 'English';

    const cleanName = String(parsed.name ?? '').trim();
    const cleanPhone = String(parsed.phone ?? '').trim();
    const isUnclear = Boolean(parsed.isUnclear) || (!cleanName && !cleanPhone && !(typeof parsed.creditLimit === 'number' && parsed.creditLimit >= 0));
    const clarificationMessage = String(parsed.clarificationMessage ?? '').trim() ||
      'Sorry, I could not hear that clearly. Please repeat or rephrase the customer name, phone number, and credit limit slowly.';

    res.json({
      isUnclear,
      clarificationMessage: isUnclear ? clarificationMessage : '',
      spokenTranscript: String(parsed.spokenTranscript ?? transcriptText).trim(),
      translatedEnglish: String(parsed.translatedEnglish ?? '').trim(),
      extracted: {
        name: cleanName,
        phone: cleanPhone,
        preferredLang: normalizedLang,
        creditLimit:
          typeof parsed.creditLimit === 'number' && parsed.creditLimit >= 0
            ? Math.round(parsed.creditLimit)
            : null,
        pendingDue:
          typeof parsed.pendingDue === 'number' && parsed.pendingDue >= 0
            ? Math.round(parsed.pendingDue)
            : 0,
      },
    });
  } catch (err) {
    const { status, message } = formatGeminiError(err);
    res.status(status).json({ error: message });
  }
});

app.patch('/api/customers/:id', (req: Request, res: Response) => {
  const customerId = typeof req.params?.id === 'string' ? req.params.id.trim() : '';
  const newCreditLimit = Number(req.body?.creditLimit);
  if (!customerId) {
    res.status(400).json({ error: 'Customer ID is required.' });
    return;
  }
  if (!Number.isFinite(newCreditLimit) || newCreditLimit < 0 || newCreditLimit > 10_000_000) {
    res.status(400).json({ error: 'Credit limit must be between ₹0 and ₹1,00,00,000.' });
    return;
  }
  const result = store.updateCustomerLimit({ customerIdentifier: customerId, newCreditLimit, source: 'UI' });
  if (result.success !== true) {
    res.status(404).json({ error: String(result.error || 'Customer not found.'), state: store.getState() });
    return;
  }
  const state = store.getState();
  broadcastState();
  res.json({ result, state });
});

app.patch('/api/customers/:id/due', (req: Request, res: Response) => {
  const customerId = typeof req.params?.id === 'string' ? req.params.id.trim() : '';
  const newPendingDue = Number(req.body?.pendingDue);
  const paymentMethod = req.body?.paymentMethod === 'UPI' ? 'UPI' : 'Cash';
  const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 120) : undefined;

  if (!customerId) {
    res.status(400).json({ error: 'Customer ID is required.' });
    return;
  }
  if (!Number.isFinite(newPendingDue) || newPendingDue < 0 || newPendingDue > 10_000_000) {
    res.status(400).json({ error: 'Pending due must be between ₹0 and ₹1,00,00,000.' });
    return;
  }
  const result = store.updateCustomerDue({
    customerIdentifier: customerId,
    newPendingDue,
    paymentMethod,
    note,
    source: 'UI',
  });
  if (result.success !== true) {
    res.status(400).json({ error: String(result.error || 'Could not update due.'), state: store.getState() });
    return;
  }
  const state = store.getState();
  broadcastState();
  res.json({ result, state });
});

app.post('/api/customers/walkin/credit', (req: Request, res: Response) => {
  const amount = Number(req.body?.amount);
  const paymentMethod = req.body?.paymentMethod === 'UPI' ? 'UPI' : 'Cash';
  const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 140) : undefined;

  if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) {
    res.status(400).json({ error: 'Walk-in payment amount must be between ₹0.01 and ₹1,00,00,000.' });
    return;
  }

  const result = store.creditWalkInPayment({
    amount,
    paymentMethod,
    note,
    source: 'UI',
  });
  if (result.success !== true) {
    res.status(400).json({ error: String(result.error || 'Could not credit Walk-in payment.'), state: store.getState() });
    return;
  }
  const state = store.getState();
  broadcastState();
  res.json({ ok: true, result, state });
});

app.post('/api/skus', (req: Request, res: Response) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const category = req.body?.category === 'Pharmacy' ? 'Pharmacy' : 'Kirana';
  const unit = typeof req.body?.unit === 'string' ? req.body.unit.trim().slice(0, 24) : '';
  const unitPrice = Number(req.body?.unitPrice);
  const stock = Number(req.body?.stock);
  const minThreshold = Number(req.body?.minThreshold);
  const rawImageUrl = typeof req.body?.imageUrl === 'string' ? req.body.imageUrl.trim() : '';
  const imageUrl =
    rawImageUrl &&
    rawImageUrl.length <= 250_000 &&
    (rawImageUrl.startsWith('data:image/') || rawImageUrl.startsWith('/'))
      ? rawImageUrl
      : undefined;

  if (!name || name.length < 2 || name.length > 80) {
    res.status(400).json({ error: 'Product name must be between 2 and 80 characters.' });
    return;
  }
  if (!unit) {
    res.status(400).json({ error: 'Unit is required (e.g., packet, strip, bag, bottle).' });
    return;
  }
  if (!Number.isFinite(unitPrice) || unitPrice <= 0 || unitPrice > 1_000_000) {
    res.status(400).json({ error: 'Unit price must be greater than ₹0.' });
    return;
  }
  if (!Number.isFinite(stock) || stock < 0 || stock > 100_000) {
    res.status(400).json({ error: 'Opening stock must be 0 or more.' });
    return;
  }
  if (!Number.isFinite(minThreshold) || minThreshold < 0 || minThreshold > 100_000) {
    res.status(400).json({ error: 'Reorder threshold must be 0 or more.' });
    return;
  }

  const result = store.addSku({
    name,
    category,
    unit,
    unitPrice,
    stock,
    minThreshold,
    imageUrl,
    source: 'UI',
  });
  if (result.success !== true) {
    res.status(400).json({ error: String(result.error || 'Could not add product.'), state: store.getState() });
    return;
  }
  const state = store.getState();
  syncAgentStateContext(`Added product "${name}" (${category}) with ${stock} ${unit} in stock`);
  broadcastState();
  res.json({ sku: result.sku, state });
});

app.patch('/api/skus/:id/price', (req: Request, res: Response) => {
  const skuId = typeof req.params?.id === 'string' ? req.params.id.trim() : '';
  const unitPrice = Number(req.body?.unitPrice);
  if (!skuId) {
    res.status(400).json({ error: 'SKU ID is required.' });
    return;
  }
  if (!Number.isFinite(unitPrice) || unitPrice <= 0 || unitPrice > 1_000_000) {
    res.status(400).json({ error: 'Unit price must be between ₹0.01 and ₹10,00,000.' });
    return;
  }
  const result = store.updateSkuPrice({ skuIdentifier: skuId, newUnitPrice: unitPrice, source: 'UI' });
  if (result.success !== true) {
    res.status(404).json({ error: String(result.error || 'Product not found.'), state: store.getState() });
    return;
  }
  const state = store.getState();
  syncAgentStateContext(`Updated price of SKU ${skuId} to ₹${unitPrice}`);
  broadcastState();
  res.json({ ok: true, result, state });
});

app.post('/api/ledger/bill', (req: Request, res: Response) => {
  const customerId = typeof req.body?.customerId === 'string' ? req.body.customerId.trim() : '';
  const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
  const paymentMethod = req.body?.paymentMethod === 'UPI' ? 'UPI' : 'Cash';
  const paidAmountOverride =
    req.body?.paidAmountOverride !== undefined && req.body?.paidAmountOverride !== ''
      ? Number(req.body.paidAmountOverride)
      : undefined;
  const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 140) : undefined;
  const ownerOverride = Boolean(req.body?.ownerOverride);

  if (!customerId) {
    res.status(400).json({ error: 'Please select a customer.' });
    return;
  }
  if (rawItems.length === 0 || rawItems.length > 50) {
    res.status(400).json({ error: 'Please enter between 1 and 50 items.' });
    return;
  }

  const sanitizedItems: Array<{
    skuId?: string;
    itemName: string;
    unit: string;
    quantity: number;
    unitPrice: number;
    paid: boolean;
  }> = [];

  for (const row of rawItems) {
    const itemName = typeof row?.itemName === 'string' ? row.itemName.trim().slice(0, 80) : '';
    const unit = typeof row?.unit === 'string' ? row.unit.trim().slice(0, 20) : 'unit';
    const quantity = Number(row?.quantity);
    const unitPrice = Number(row?.unitPrice);
    if (!itemName) {
      res.status(400).json({ error: 'Each item row must include a product name.' });
      return;
    }
    if (!Number.isFinite(quantity) || quantity < 1 || quantity > 10_000) {
      res.status(400).json({ error: `Invalid quantity for "${itemName}".` });
      return;
    }
    if (!Number.isFinite(unitPrice) || unitPrice < 0 || unitPrice > 1_000_000) {
      res.status(400).json({ error: `Invalid price for "${itemName}".` });
      return;
    }
    sanitizedItems.push({
      skuId: typeof row?.skuId === 'string' ? row.skuId.trim() : undefined,
      itemName,
      unit: unit || 'unit',
      quantity,
      unitPrice,
      paid: Boolean(row?.paid),
    });
  }

  const result = store.recordItemizedBill({
    customerIdentifier: customerId,
    items: sanitizedItems,
    paymentMethod,
    paidAmountOverride,
    note,
    ownerOverride,
  });

  if (result.success !== true) {
    res.status(400).json({
      error: String(result.error || 'Could not save itemized bill.'),
      blocked: Boolean(result.blocked),
      requiresOwnerOverride: Boolean(result.requiresOwnerOverride),
      state: store.getState(),
    });
    return;
  }

  const state = store.getState();
  syncAgentStateContext(
    `Recorded itemized bill for ${String(result.customerName ?? customerId)} (${sanitizedItems.map((i) => `${i.quantity} ${i.itemName}`).join(', ')})`
  );
  broadcastState();
  res.json({ result, state });
});

app.put('/api/profile', (req: Request, res: Response) => {
  const shopName = typeof req.body?.shopName === 'string' ? req.body.shopName.trim() : '';
  const shopkeeperName = typeof req.body?.shopkeeperName === 'string' ? req.body.shopkeeperName.trim() : '';
  const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim().slice(0, 30) : '';
  const upiId = typeof req.body?.upiId === 'string' ? req.body.upiId.trim().slice(0, 80) : '';

  if (!shopName || shopName.length < 2 || shopName.length > 80) {
    res.status(400).json({ error: 'Shop name must be between 2 and 80 characters.' });
    return;
  }
  if (!shopkeeperName || shopkeeperName.length < 2 || shopkeeperName.length > 60) {
    res.status(400).json({ error: 'Shopkeeper name must be between 2 and 60 characters.' });
    return;
  }

  const profile = store.updateProfile({ shopName, shopkeeperName, phone, upiId });
  const state = store.getState();
  broadcastState();
  res.json({ profile, state });
});

app.get('/api/audit/excel', async (req: Request, res: Response) => {
  try {
    const state = store.getState();
    const buffer = await buildAuditWorkbookBuffer(state);
    const mimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    if (req.query?.format === 'base64') {
      res.json({
        filename: 'vaniops-audit-history.xlsx',
        mimeType,
        byteLength: buffer.length,
        base64: buffer.toString('base64'),
      });
      return;
    }

    res.setHeader('Content-Type', mimeType);
    res.setHeader('Content-Disposition', 'attachment; filename="vaniops-audit-history.xlsx"');
    res.setHeader('Content-Length', String(buffer.length));
    res.status(200).end(buffer);
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate Excel audit file.' });
  }
});

app.post('/api/reset', (_req: Request, res: Response) => {
  textAgentHistory = [];
  const state = store.reset();
  syncAgentStateContext('Demo inventory and Khata ledger reset to initial grounded stock');
  broadcastState();
  res.json({ state });
});

app.post('/api/agent/command', async (req: Request, res: Response) => {
  const command = typeof req.body?.command === 'string' ? req.body.command.trim() : '';
  if (!command || command.length > 600) {
    res.status(400).json({ error: 'Command must be a non-empty string under 600 characters.' });
    return;
  }

  // Politely ask to rephrase if the command contains no meaningful letters/numbers
  const hasMeaningfulToken = /[\p{L}\p{N}]{2,}/u.test(command);
  if (!hasMeaningfulToken) {
    res.json({
      reply:
        "Sorry, I couldn't understand that clearly. Could you please rephrase your sentence? For example: 'Add 2 strips Dolo 650 to Sharma ji khata' or 'Check Ramesh due'.",
      executedTools: [],
      guardrailAlert: false,
      latencyMs: 50,
      state: store.getState(),
    });
    return;
  }

  const startedAt = Date.now();
  try {
    const ai = createGeminiClient();
    const userTurn: Content = { role: 'user', parts: [{ text: command }] };
    const workingContents: Content[] = [...textAgentHistory.slice(-8), userTurn];

    const executedTools: Array<{ name: string; args: Record<string, unknown>; response: Record<string, unknown> }> = [];
    let guardrailAlert = false;
    let finalReply = '';

    for (let round = 0; round < 6; round++) {
      const response = await generateWithFallback(
        ai,
        workingContents,
        buildSystemInstruction(store.getState().mode)
      );

      const modelContent = response.candidates?.[0]?.content;
      const calls = response.functionCalls;

      if (!calls || calls.length === 0) {
        finalReply = (response.text ?? '').trim();
        break;
      }

      if (modelContent) {
        workingContents.push(modelContent);
      }

      const responseParts: Part[] = [];
      for (const call of calls) {
        const toolName = call.name ?? '';
        const args = (call.args ?? {}) as Record<string, unknown>;
        const toolResult = executeVaniOpsTool(toolName, args);
        if (toolResult.blocked === true || toolResult.allowed === false) {
          guardrailAlert = true;
        }
        executedTools.push({ name: toolName, args, response: toolResult });
        responseParts.push({
          functionResponse: {
            id: call.id,
            name: toolName,
            response: toolResult,
          },
        });
      }

      workingContents.push({
        role: 'user',
        parts: responseParts,
      });
    }

    const replyText =
      finalReply ||
      (executedTools.length > 0
        ? 'Action processed and ledger updated.'
        : "Sorry, I didn't catch that clearly—could you please rephrase your sentence? For example: '2 strip Dolo 650 add karo Sharma ji ke khate mein'.");
    textAgentHistory = [
      ...textAgentHistory.slice(-8),
      userTurn,
      { role: 'model', parts: [{ text: replyText }] },
    ];

    const latencyMs = Date.now() - startedAt;
    store.setLatency(latencyMs);
    const updatedState = store.getState();
    broadcastState();

    res.json({
      reply: replyText,
      executedTools,
      guardrailAlert,
      latencyMs,
      state: updatedState,
    });
  } catch (err) {
    const { status, message } = formatGeminiError(err);
    res.status(status).json({ error: message, state: store.getState() });
  }
});

// WebSocket Bridge for Gemini Live API (gemini-3.8-live)
wss.on('connection', (clientWs) => {
  let closed = false;
  let turnStartAt: number | null = null;
  let turnFirstResponseSent = false;

  const sendJson = (obj: Record<string, unknown>) => {
    if (clientWs.readyState === WebSocket.OPEN) {
      clientWs.send(JSON.stringify(obj));
    }
  };

  let ai: ReturnType<typeof createGeminiLiveClient>;
  try {
    ai = createGeminiLiveClient();
  } catch (err) {
    const { message } = formatGeminiError(err);
    sendJson({ type: 'error', message });
    clientWs.close();
    return;
  }

  const sessionPromise = ai.live.connect({
    model: 'gemini-3.8-live',
    config: {
      responseModalities: [Modality.AUDIO],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: {
            voiceName: 'Kore',
          },
        },
      },
      inputAudioTranscription: {},
      outputAudioTranscription: {},
      tools: [{ functionDeclarations: vaniOpsToolDeclarations }],
      systemInstruction: buildSystemInstruction(store.getState().mode),
    },
    callbacks: {
      onopen: () => {
        sendJson({ type: 'ready', state: store.getState() });
      },
      onmessage: (message: LiveServerMessage) => {
        if (closed) return;

        const content = message.serverContent;
        if (content?.inputTranscription?.text) {
          turnStartAt = Date.now();
          turnFirstResponseSent = false;
          sendJson({ type: 'inputTranscript', text: content.inputTranscription.text });
        }

        if (content?.outputTranscription?.text) {
          if (turnStartAt && !turnFirstResponseSent) {
            turnFirstResponseSent = true;
            const latency = Date.now() - turnStartAt;
            store.setLatency(latency);
            sendJson({ type: 'latency', latencyMs: latency });
          }
          sendJson({ type: 'outputTranscript', text: content.outputTranscription.text });
        }

        for (const part of content?.modelTurn?.parts ?? []) {
          if (part.inlineData?.data) {
            if (turnStartAt && !turnFirstResponseSent) {
              turnFirstResponseSent = true;
              const latency = Date.now() - turnStartAt;
              store.setLatency(latency);
              sendJson({ type: 'latency', latencyMs: latency });
            }
            sendJson({ type: 'audio', data: part.inlineData.data });
          }
        }

        if (content?.interrupted) {
          turnStartAt = null;
          turnFirstResponseSent = false;
          sendJson({ type: 'interrupted' });
        }

        if (content?.turnComplete) {
          turnStartAt = null;
          turnFirstResponseSent = false;
          sendJson({ type: 'turnComplete', state: store.getState() });
        }

        const calls = message.toolCall?.functionCalls ?? [];
        if (calls.length > 0) {
          if (turnStartAt && !turnFirstResponseSent) {
            turnFirstResponseSent = true;
            const latency = Date.now() - turnStartAt;
            store.setLatency(latency);
            sendJson({ type: 'latency', latencyMs: latency });
          }

          const functionResponses = calls.map((call) => {
            const toolName = call.name ?? '';
            const args = (call.args ?? {}) as Record<string, unknown>;
            const result = executeVaniOpsTool(toolName, args);
            if (result.blocked === true || result.allowed === false) {
              sendJson({ type: 'guardrailAlert', detail: result });
            }
            return {
              id: call.id,
              name: toolName,
              response: result,
            };
          });

          sessionPromise
            .then((activeSession) => {
              if (!closed) {
                activeSession.sendToolResponse({ functionResponses });
              }
            })
            .catch(() => {});
          sendJson({ type: 'state', state: store.getState() });
        }
      },
      onerror: (err: unknown) => {
        const { message } = formatGeminiError(err);
        sendJson({ type: 'error', message });
      },
      onclose: () => {
        if (!closed) {
          sendJson({ type: 'closed' });
        }
      },
    },
  });

  const liveEntry: ActiveLiveSessionEntry = {
    sendSilentContext: (text: string) => {
      if (closed) return;
      sessionPromise
        .then((activeSession) => {
          if (!closed) {
            activeSession.sendClientContent({
              turns: [{ role: 'user', parts: [{ text }] }],
              turnComplete: false,
            });
          }
        })
        .catch(() => {});
    },
  };
  activeLiveSessions.add(liveEntry);

  sessionPromise.catch((err) => {
    activeLiveSessions.delete(liveEntry);
    if (!closed) {
      const { message } = formatGeminiError(err);
      sendJson({ type: 'error', message });
      clientWs.close();
    }
  });

  clientWs.on('message', (rawData) => {
    if (closed) return;
    try {
      const msg = JSON.parse(rawData.toString()) as {
        type?: string;
        audio?: string;
        text?: string;
      };
      if (msg.type === 'audio' && typeof msg.audio === 'string') {
        if (!turnStartAt) {
          turnStartAt = Date.now();
        }
        sessionPromise
          .then((activeSession) => {
            if (!closed) {
              activeSession.sendRealtimeInput({
                audio: {
                  data: msg.audio!,
                  mimeType: 'audio/pcm;rate=16000',
                },
              });
            }
          })
          .catch(() => {});
      } else if (msg.type === 'text' && typeof msg.text === 'string' && msg.text.trim()) {
        turnStartAt = Date.now();
        turnFirstResponseSent = false;
        const textVal = msg.text.trim();
        sessionPromise
          .then((activeSession) => {
            if (!closed) {
              activeSession.sendClientContent({
                turns: [{ role: 'user', parts: [{ text: textVal }] }],
                turnComplete: true,
              });
            }
          })
          .catch(() => {});
      }
    } catch {
      // Ignore malformed client frames
    }
  });

  clientWs.on('close', () => {
    closed = true;
    activeLiveSessions.delete(liveEntry);
    sessionPromise
      .then((activeSession) => {
        activeSession.close();
      })
      .catch(() => {});
  });
});

// Vite dev middleware or static dist serving
async function startServer() {
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`VaniOps server listening on http://localhost:${PORT}`);
  });
}

startServer();
