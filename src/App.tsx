import { useCallback, useEffect, useState } from 'react';
import { Activity, LogOut, Pencil, RefreshCw, Store, Truck } from 'lucide-react';
import { AddCustomerModal } from './components/AddCustomerModal';
import { AddProductModal } from './components/AddProductModal';
import { LedgerDashboard } from './components/LedgerDashboard';
import { RecordBillModal } from './components/RecordBillModal';
import { ShopkeeperLoginView, type CounterPresetType } from './components/ShopkeeperLoginView';
import { ShopProfileModal } from './components/ShopProfileModal';
import { VoiceConsole } from './components/VoiceConsole';
import { WalkInPaymentModal } from './components/WalkInPaymentModal';
import { WhatsAppReminderModal } from './components/WhatsAppReminderModal';
import { useGeminiLiveVoice } from './hooks/useGeminiLiveVoice';
import {
  playMessageReceivedChime,
  playMessageSendChime,
  warmUpNotificationAudio,
} from './utils/notificationSound';
import type {
  CustomerKhata,
  OperationMode,
  ShopProfile,
  SkuItem,
  TranscriptMessage,
  VaniOpsState,
} from './types/vaniops';

// Toggle to true when Field Delivery Agent Mode is ready to be enabled
const FIELD_DELIVERY_MODE_ENABLED = false;

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
}

export default function App() {
  const [state, setState] = useState<VaniOpsState | null>(null);
  const [isProcessingText, setIsProcessingText] = useState(false);
  const [selectedWhatsAppCustomer, setSelectedWhatsAppCustomer] = useState<CustomerKhata | null>(
    null
  );
  const [isAddCustomerOpen, setIsAddCustomerOpen] = useState(false);
  const [isAddProductOpen, setIsAddProductOpen] = useState(false);
  const [isRecordBillOpen, setIsRecordBillOpen] = useState(false);
  const [isWalkInModalOpen, setIsWalkInModalOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isCounterLoggedIn, setIsCounterLoggedIn] = useState(false);
  const [transcripts, setTranscripts] = useState<TranscriptMessage[]>([
    {
      id: 'welcome-1',
      role: 'system',
      text: 'VaniOps initialized · Grounded with 25 Pharmacy & Kirana SKUs and 16 Khata accounts.',
      timestamp: nowTimeLabel(),
    },
  ]);

  const appendTranscript = useCallback((msg: TranscriptMessage) => {
    setTranscripts((prev) => [...prev.slice(-60), msg]);
  }, []);

  const updateLastTranscript = useCallback((role: 'user' | 'assistant', chunk: string) => {
    setTranscripts((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.role === role && last.isPartial) {
        return [
          ...prev.slice(0, -1),
          { ...last, text: `${last.text}${chunk}`, timestamp: nowTimeLabel() },
        ];
      }
      const finalizedPrev = prev.map((m) => (m.isPartial ? { ...m, isPartial: false } : m));
      return [
        ...finalizedPrev.slice(-60),
        {
          id: `${role}-${Date.now()}`,
          role,
          text: chunk,
          timestamp: nowTimeLabel(),
          isPartial: true,
        },
      ];
    });
  }, []);

  const finalizeTranscripts = useCallback(() => {
    setTranscripts((prev) =>
      prev.some((m) => m.isPartial)
        ? prev.map((m) => (m.isPartial ? { ...m, isPartial: false } : m))
        : prev
    );
  }, []);

  const handleStateUpdate = useCallback((nextState: VaniOpsState) => {
    setState(nextState);
  }, []);

  const handleLatencyUpdate = useCallback((latencyMs: number) => {
    setState((prev) => (prev ? { ...prev, lastLatencyMs: latencyMs } : prev));
  }, []);

  const liveVoice = useGeminiLiveVoice({
    onStateUpdate: handleStateUpdate,
    onLatencyUpdate: handleLatencyUpdate,
    onTranscriptMessage: appendTranscript,
    onUpdateLastTranscript: updateLastTranscript,
    onFinalizeTranscripts: finalizeTranscripts,
  });

  useEffect(() => {
    fetch('/api/state')
      .then((res) => res.json())
      .then((data: { state: VaniOpsState }) => {
        if (data?.state) setState(data.state);
      })
      .catch(() => {});
  }, []);

  const handleModeSwitch = async (nextMode: OperationMode) => {
    if (nextMode === 'field' && !FIELD_DELIVERY_MODE_ENABLED) return;
    if (!state || state.mode === nextMode) return;
    setState((prev) => (prev ? { ...prev, mode: nextMode } : prev));
    try {
      const res = await fetch('/api/mode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: nextMode }),
      });
      const data = (await res.json()) as { state?: VaniOpsState };
      if (data.state) setState(data.state);
      appendTranscript({
        id: `mode-${Date.now()}`,
        role: 'system',
        text:
          nextMode === 'counter'
            ? 'Switched to Retail / Pharmacy Counter Mode.'
            : 'Switched to Field Delivery Agent Mode.',
        timestamp: nowTimeLabel(),
      });
    } catch {
      // keep optimistic state
    }
  };

  const handleSendCommand = async (text: string) => {
    warmUpNotificationAudio();
    playMessageSendChime();
    appendTranscript({
      id: `user-${Date.now()}`,
      role: 'user',
      text,
      timestamp: nowTimeLabel(),
    });

    // If Live Voice WebSocket session is active, route command through Gemini Live so it speaks aloud!
    if (liveVoice.isConnected && liveVoice.sendLiveText(text)) {
      return;
    }

    setIsProcessingText(true);
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 20000);
    try {
      const res = await fetch('/api/agent/command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ command: text }),
        signal: controller.signal,
      });
      const data = (await res.json()) as {
        reply?: string;
        error?: string;
        guardrailAlert?: boolean;
        state?: VaniOpsState;
      };
      if (data.state) {
        setState(data.state);
      }
      if (!res.ok || data.error) {
        playMessageReceivedChime();
        appendTranscript({
          id: `err-${Date.now()}`,
          role: 'assistant',
          text: data.error || 'Failed to process command.',
          timestamp: nowTimeLabel(),
          guardrailAlert: true,
        });
      } else if (data.reply) {
        playMessageReceivedChime();
        appendTranscript({
          id: `ast-${Date.now()}`,
          role: 'assistant',
          text: data.reply,
          timestamp: nowTimeLabel(),
          guardrailAlert: Boolean(data.guardrailAlert),
        });
      }
    } catch (err) {
      const isTimeout = err instanceof DOMException && err.name === 'AbortError';
      appendTranscript({
        id: `err-${Date.now()}`,
        role: 'assistant',
        text: isTimeout
          ? 'Request timed out after 20s due to upstream model latency. Please tap Run again.'
          : 'Network error communicating with VaniOps server.',
        timestamp: nowTimeLabel(),
        guardrailAlert: true,
      });
    } finally {
      window.clearTimeout(timeoutId);
      setIsProcessingText(false);
    }
  };

  const handleUndoLast = async () => {
    try {
      const res = await fetch('/api/ledger/undo', { method: 'POST' });
      const data = (await res.json()) as {
        undone: { id: string; customerName: string; itemsSummary: string } | null;
        state: VaniOpsState;
      };
      if (data.state) setState(data.state);
      if (data.undone) {
        appendTranscript({
          id: `undo-${Date.now()}`,
          role: 'system',
          text: `Rolled back ${data.undone.customerName} (${data.undone.itemsSummary}) cleanly.`,
          timestamp: nowTimeLabel(),
        });
      }
    } catch {
      // ignore
    }
  };

  const handleResolveOverride = async (approve: boolean) => {
    try {
      const res = await fetch('/api/override/resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ approve }),
      });
      const data = (await res.json()) as {
        result?: { message?: string; customerName?: string; amount?: number; newBalance?: number };
        state?: VaniOpsState;
      };
      if (data.state) setState(data.state);
      appendTranscript({
        id: `ovr-${Date.now()}`,
        role: 'assistant',
        text: approve
          ? `Owner override approved. Updated ${data.result?.customerName ?? 'Khata'} balance to ₹${(
              data.result?.newBalance ?? 0
            ).toLocaleString('en-IN')}.`
          : 'Credit limit override rejected. Transaction remains blocked.',
        timestamp: nowTimeLabel(),
        guardrailAlert: !approve,
      });
    } catch {
      // ignore
    }
  };

  const handleRestockSku = async (skuId: string, quantity = 10) => {
    try {
      const res = await fetch('/api/inventory/restock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ skuId, quantity }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        sku?: { name: string; unit: string; stock: number };
        addedQuantity?: number;
        error?: string;
        state?: VaniOpsState;
      };
      if (data.state) setState(data.state);
      if (res.ok && data.sku) {
        const added = data.addedQuantity ?? quantity;
        appendTranscript({
          id: `restock-${Date.now()}`,
          role: 'system',
          text: `Restocked +${added} ${data.sku.unit}${added === 1 ? '' : 's'} of ${data.sku.name} (Current stock: ${data.sku.stock}).`,
          timestamp: nowTimeLabel(),
        });
      }
    } catch {
      // ignore
    }
  };

  const handleAddCustomer = async (payload: {
    name: string;
    phone: string;
    creditLimit: number;
    pendingDue: number;
    preferredLang: string;
    imageUrl?: string;
  }): Promise<string | null> => {
    try {
      const res = await fetch('/api/customers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        customer?: CustomerKhata;
        state?: VaniOpsState;
        error?: string;
      };
      if (data.state) setState(data.state);
      if (!res.ok || data.error) {
        return data.error || 'Failed to add customer.';
      }
      if (data.customer) {
        appendTranscript({
          id: `cust-${Date.now()}`,
          role: 'system',
          text: `Added "${data.customer.name}" with Customer ID ${data.customer.id} (Limit ₹${data.customer.creditLimit.toLocaleString('en-IN')}). Use "${data.customer.id}" in voice or search!`,
          timestamp: nowTimeLabel(),
        });
      }
      return null;
    } catch {
      return 'Network error while adding customer.';
    }
  };

  const handleUpdateCustomerLimit = async (customerId: string, creditLimit: number) => {
    try {
      const res = await fetch(`/api/customers/${encodeURIComponent(customerId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ creditLimit }),
      });
      const data = (await res.json()) as { state?: VaniOpsState };
      if (data.state) setState(data.state);
      appendTranscript({
        id: `lim-${Date.now()}`,
        role: 'system',
        text: `Updated credit limit for ${customerId} to ₹${creditLimit.toLocaleString('en-IN')}.`,
        timestamp: nowTimeLabel(),
      });
    } catch {
      // ignore
    }
  };

  const handleUpdateCustomerDue = async (customerId: string, pendingDue: number) => {
    try {
      const res = await fetch(`/api/customers/${encodeURIComponent(customerId)}/due`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pendingDue }),
      });
      const data = (await res.json()) as {
        result?: { customerName?: string; previousDue?: number; newPendingDue?: number };
        state?: VaniOpsState;
      };
      if (data.state) setState(data.state);
      if (res.ok) {
        appendTranscript({
          id: `due-${Date.now()}`,
          role: 'system',
          text: `Updated pending due for ${data.result?.customerName ?? customerId} from ₹${(
            data.result?.previousDue ?? 0
          ).toLocaleString('en-IN')} to ₹${pendingDue.toLocaleString('en-IN')}.`,
          timestamp: nowTimeLabel(),
        });
      }
    } catch {
      // ignore
    }
  };

  const handleAddProduct = async (payload: {
    name: string;
    category: 'Kirana' | 'Pharmacy';
    unit: string;
    unitPrice: number;
    stock: number;
    minThreshold: number;
    imageUrl?: string;
  }): Promise<string | null> => {
    try {
      const res = await fetch('/api/skus', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        sku?: SkuItem;
        state?: VaniOpsState;
        error?: string;
      };
      if (data.state) setState(data.state);
      if (!res.ok || data.error) {
        return data.error || 'Failed to add product.';
      }
      if (data.sku) {
        appendTranscript({
          id: `sku-${Date.now()}`,
          role: 'system',
          text: `Added new product "${data.sku.name}" (₹${data.sku.unitPrice}/${data.sku.unit}, Stock: ${data.sku.stock}).`,
          timestamp: nowTimeLabel(),
        });
      }
      return null;
    } catch {
      return 'Network error while adding product.';
    }
  };

  const handleUpdateSkuPrice = async (skuId: string, unitPrice: number) => {
    try {
      const res = await fetch(`/api/skus/${encodeURIComponent(skuId)}/price`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ unitPrice }),
      });
      const data = (await res.json()) as {
        result?: { skuName?: string; previousPrice?: number; newUnitPrice?: number; unit?: string };
        state?: VaniOpsState;
        error?: string;
      };
      if (data.state) setState(data.state);
      if (res.ok && data.result) {
        appendTranscript({
          id: `price-${Date.now()}`,
          role: 'system',
          text: `Updated unit price for ${data.result.skuName ?? skuId}: ₹${data.result.previousPrice ?? 0} → ₹${data.result.newUnitPrice ?? unitPrice}/${data.result.unit ?? 'unit'}.`,
          timestamp: nowTimeLabel(),
        });
      }
    } catch {
      // ignore
    }
  };

  const handleRecordBill = async (payload: {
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
  }): Promise<{ error: string | null; requiresOwnerOverride?: boolean }> => {
    try {
      const res = await fetch('/api/ledger/bill', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        result?: {
          customerName?: string;
          billStatus?: string;
          totalAmount?: number;
          paidAmount?: number;
          unpaidAmount?: number;
        };
        error?: string;
        requiresOwnerOverride?: boolean;
        state?: VaniOpsState;
      };
      if (data.state) setState(data.state);
      if (!res.ok || data.error) {
        return {
          error: data.error || 'Failed to record bill.',
          requiresOwnerOverride: Boolean(data.requiresOwnerOverride),
        };
      }
      if (data.result) {
        appendTranscript({
          id: `bill-${Date.now()}`,
          role: 'system',
          text: `Saved ${data.result.billStatus ?? ''} bill for ${data.result.customerName ?? 'Customer'}: Total ₹${(
            data.result.totalAmount ?? 0
          ).toLocaleString('en-IN')} · Paid ₹${(
            data.result.paidAmount ?? 0
          ).toLocaleString('en-IN')} · Khata Due +₹${(
            data.result.unpaidAmount ?? 0
          ).toLocaleString('en-IN')}.`,
          timestamp: nowTimeLabel(),
        });
      }
      return { error: null };
    } catch {
      return { error: 'Network error while saving itemized bill.' };
    }
  };

  const handleCreditWalkIn = async (payload: {
    amount: number;
    paymentMethod: 'Cash' | 'UPI';
    note?: string;
  }): Promise<string | null> => {
    try {
      const res = await fetch('/api/customers/walkin/credit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        result?: {
          customerId?: string;
          amount?: number;
          paymentMethod?: 'Cash' | 'UPI';
          newWalkInCredited?: number;
        };
        state?: VaniOpsState;
        error?: string;
      };
      if (data.state) setState(data.state);
      if (!res.ok || data.error) {
        return data.error || 'Failed to credit walk-in customer payment.';
      }
      playMessageReceivedChime();
      if (data.result) {
        appendTranscript({
          id: `walkin-${Date.now()}`,
          role: 'system',
          text: `Credited ₹${(data.result.amount ?? payload.amount).toLocaleString('en-IN')} (${
            data.result.paymentMethod ?? payload.paymentMethod
          }) to Walk-in Customer (${data.result.customerId ?? 'CUST-100'}) · Walk-in Total Credited: ₹${(
            data.result.newWalkInCredited ?? 0
          ).toLocaleString('en-IN')}.`,
          timestamp: nowTimeLabel(),
        });
      }
      return null;
    } catch {
      return 'Network error while crediting walk-in payment.';
    }
  };

  const handleUpdateProfile = async (payload: ShopProfile): Promise<string | null> => {
    try {
      const res = await fetch('/api/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        profile?: ShopProfile;
        state?: VaniOpsState;
        error?: string;
      };
      if (data.state) setState(data.state);
      if (!res.ok || data.error) {
        return data.error || 'Failed to update shop profile.';
      }
      if (data.profile) {
        appendTranscript({
          id: `prof-${Date.now()}`,
          role: 'system',
          text: `Updated profile: ${data.profile.shopName} (Shopkeeper: ${data.profile.shopkeeperName}).`,
          timestamp: nowTimeLabel(),
        });
      }
      return null;
    } catch {
      return 'Network error while saving shop profile.';
    }
  };

  const handleResetDemo = async () => {
    try {
      const res = await fetch('/api/reset', { method: 'POST' });
      const data = (await res.json()) as { state?: VaniOpsState };
      if (data.state) setState(data.state);
      setTranscripts([
        {
          id: `reset-${Date.now()}`,
          role: 'system',
          text: 'Demo ledger and inventory reset to initial grounded Enterprise Knowledge Base.',
          timestamp: nowTimeLabel(),
        },
      ]);
    } catch {
      // ignore
    }
  };

  const handleCounterLogin = async (
    payload: ShopProfile,
    preset: CounterPresetType
  ): Promise<string | null> => {
    const errMsg = await handleUpdateProfile(payload);
    if (errMsg) return errMsg;
    setIsCounterLoggedIn(true);
    appendTranscript({
      id: `login-${Date.now()}`,
      role: 'system',
      text: `Signed in to ${payload.shopName} (${preset === 'pharmacy' ? 'Pharmacy / Medical Counter' : 'Grocery / Kirana Counter'}) · Shopkeeper: ${payload.shopkeeperName}.`,
      timestamp: nowTimeLabel(),
    });
    return null;
  };

  const handleCounterLogout = () => {
    if (liveVoice.isConnected) {
      liveVoice.stopSession();
    }
    setIsProfileOpen(false);
    setIsCounterLoggedIn(false);
  };

  const canUndo = Boolean(
    state?.ledger.some(
      (t) => t.status === 'Synced' && t.id !== 'TXN-1001' && t.id !== 'TXN-1002'
    )
  );

  if (!isCounterLoggedIn) {
    return (
      <ShopkeeperLoginView
        initialProfile={state?.shopProfile}
        skuCount={state?.skus.length ?? 25}
        customerCount={state?.customers.length ?? 16}
        onLogin={handleCounterLogin}
      />
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F6F9] text-[#0B1F3A]">
      {/* Dark-Navy Enterprise Header */}
      <header className="bg-[#0B1F3A] text-white border-b border-white/10">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <div className="flex items-center gap-2.5 shrink-0">
              <div className="w-8 h-8 rounded-lg bg-[#1A73E8] flex items-center justify-center font-bold text-sm font-[var(--font-display)]">
                VO
              </div>
              <span className="text-lg font-bold tracking-tight font-[var(--font-display)] whitespace-nowrap">
                VaniOps
              </span>
            </div>

            <div className="hidden md:flex items-center gap-2 text-xs text-slate-300 border-l border-white/15 pl-4">
              <span>Powered by Google Gemini Live + Gemini Enterprise Grounding</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Shopkeeper & Shop Profile Button */}
            <button
              type="button"
              onClick={() => setIsProfileOpen(true)}
              className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-xs transition-colors cursor-pointer whitespace-nowrap"
              title="Edit Shop Name & Shopkeeper Profile"
            >
              <Store className="w-3.5 h-3.5 text-[#1A73E8]" />
              <span className="font-semibold text-white">
                {state?.shopProfile?.shopName ?? 'Sri Sai Kirana & Pharmacy'}
              </span>
              <span className="text-slate-400" aria-hidden="true">·</span>
              <span className="text-slate-300">
                {state?.shopProfile?.shopkeeperName ?? 'Store Owner'}
              </span>
              <Pencil className="w-3 h-3 text-slate-300" />
            </button>

            {/* Live Latency Indicator */}
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white/10 text-xs whitespace-nowrap">
              <Activity className="w-3.5 h-3.5 text-[#0F9D58]" />
              <span className="text-slate-300">Latency:</span>
              <span className="font-mono tabular-nums font-semibold text-white">
                {state?.lastLatencyMs ? `${state.lastLatencyMs} ms` : '<1.2s'}
              </span>
            </div>

            {/* Mode Toggle */}
            <div
              className="flex items-center p-1 rounded-lg bg-white/10"
              role="group"
              aria-label="Operation Mode Toggle"
            >
              <button
                type="button"
                onClick={() => handleModeSwitch('counter')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  (state?.mode ?? 'counter') === 'counter'
                    ? 'bg-[#1A73E8] text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Store className="w-3.5 h-3.5" />
                <span>Retail / Pharmacy Counter Mode</span>
              </button>
              {FIELD_DELIVERY_MODE_ENABLED && (
                <button
                  type="button"
                  onClick={() => handleModeSwitch('field')}
                  title="Switch to Field Delivery Agent Mode"
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    state?.mode === 'field'
                      ? 'bg-[#1A73E8] text-white'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Truck className="w-3.5 h-3.5" />
                  <span>Field Delivery Agent Mode</span>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={handleResetDemo}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/20 text-xs font-medium text-slate-200 hover:bg-white/10 transition-colors whitespace-nowrap cursor-pointer"
              title="Reset ledger and catalog to pre-loaded state"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>

            <button
              type="button"
              onClick={handleCounterLogout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/20 text-xs font-medium text-slate-200 hover:bg-white/10 transition-colors whitespace-nowrap cursor-pointer"
              title="Return to Shopkeeper Counter Login view"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Switch Counter / Logout</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main 40% / 60% Responsive Split Workspace */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-5">
        {!state ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-5 h-[620px] rounded-xl bg-white border border-slate-200 animate-pulse" />
            <div className="lg:col-span-7 h-[620px] rounded-xl bg-white border border-slate-200 animate-pulse" />
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            {/* Left Panel (~40% width: 5 of 12 cols) */}
            <div className="lg:col-span-5 flex flex-col">
              <VoiceConsole
                mode={state.mode}
                isLiveConnected={liveVoice.isConnected}
                isLiveConnecting={liveVoice.isConnecting}
                isModelSpeaking={liveVoice.isModelSpeaking}
                isProcessingText={isProcessingText}
                micError={liveVoice.micError}
                audioLevels={liveVoice.audioLevels}
                transcripts={transcripts}
                pendingOverride={state.pendingOverride}
                canUndo={canUndo}
                onStartLive={liveVoice.startSession}
                onStopLive={liveVoice.stopSession}
                onSendCommand={handleSendCommand}
                onUndoLast={handleUndoLast}
                onResolveOverride={handleResolveOverride}
                onClearMicError={liveVoice.clearMicError}
              />
            </div>

            {/* Right Panel (~60% width: 7 of 12 cols) */}
            <div className="lg:col-span-7 flex flex-col">
              <LedgerDashboard
                state={state}
                onPreviewWhatsApp={setSelectedWhatsAppCustomer}
                onRestockSku={handleRestockSku}
                onOpenAddCustomer={() => setIsAddCustomerOpen(true)}
                onOpenAddProduct={() => setIsAddProductOpen(true)}
                onOpenRecordBill={() => setIsRecordBillOpen(true)}
                onOpenWalkInCredit={() => setIsWalkInModalOpen(true)}
                onUpdateCustomerLimit={handleUpdateCustomerLimit}
                onUpdateCustomerDue={handleUpdateCustomerDue}
                onUpdateSkuPrice={handleUpdateSkuPrice}
              />
            </div>
          </div>
        )}
      </main>

      <WhatsAppReminderModal
        customer={selectedWhatsAppCustomer}
        shopProfile={state?.shopProfile}
        onClose={() => setSelectedWhatsAppCustomer(null)}
      />

      <AddCustomerModal
        isOpen={isAddCustomerOpen}
        onClose={() => setIsAddCustomerOpen(false)}
        onSubmit={handleAddCustomer}
      />

      <AddProductModal
        isOpen={isAddProductOpen}
        onClose={() => setIsAddProductOpen(false)}
        onSubmit={handleAddProduct}
      />

      {state && (
        <>
          <RecordBillModal
            isOpen={isRecordBillOpen}
            customers={state.customers}
            skus={state.skus}
            onClose={() => setIsRecordBillOpen(false)}
            onSubmit={handleRecordBill}
          />
          <WalkInPaymentModal
            isOpen={isWalkInModalOpen}
            walkInCustomer={state.customers.find((c) => c.cashUpiOnly) ?? null}
            onClose={() => setIsWalkInModalOpen(false)}
            onSubmit={handleCreditWalkIn}
          />
          <ShopProfileModal
            isOpen={isProfileOpen}
            profile={state.shopProfile}
            onClose={() => setIsProfileOpen(false)}
            onSubmit={handleUpdateProfile}
          />
        </>
      )}
    </div>
  );
}
