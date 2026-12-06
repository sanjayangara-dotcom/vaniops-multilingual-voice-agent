import { useState } from 'react';
import {
  ArrowRight,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Mic,
  Pill,
  ShieldCheck,
  ShoppingBasket,
  Sparkles,
  Store,
} from 'lucide-react';
import type { ShopProfile } from '../types/vaniops';

export type CounterPresetType = 'grocery' | 'pharmacy';

interface CounterPreset {
  id: CounterPresetType;
  label: string;
  subtitle: string;
  shopName: string;
  shopkeeperName: string;
  phone: string;
  upiId: string;
}

const COUNTER_PRESETS: Record<CounterPresetType, CounterPreset> = {
  grocery: {
    id: 'grocery',
    label: 'Grocery / Kirana Counter',
    subtitle: 'Rice bags, pulses, oils, snacks & daily household Khata',
    shopName: 'Sri Sai Kirana & General Store',
    shopkeeperName: 'Ramesh Rao',
    phone: '+91-98480-00108',
    upiId: 'srisai.kirana@okaxis',
  },
  pharmacy: {
    id: 'pharmacy',
    label: 'Pharmacy / Medical Counter',
    subtitle: 'Tablet strips, capsules, OTC medicines & clinic credit accounts',
    shopName: 'Lakshmi Pharmacy & Medicals',
    shopkeeperName: 'Dr. Kavitha Sharma',
    phone: '+91-98480-00209',
    upiId: 'lakshmi.pharma@okicici',
  },
};

interface ShopkeeperLoginViewProps {
  initialProfile?: ShopProfile;
  skuCount?: number;
  customerCount?: number;
  onLogin: (payload: ShopProfile, preset: CounterPresetType) => Promise<string | null>;
}

export function ShopkeeperLoginView({
  initialProfile,
  skuCount = 25,
  customerCount = 16,
  onLogin,
}: ShopkeeperLoginViewProps) {
  const [selectedPreset, setSelectedPreset] = useState<CounterPresetType>('grocery');
  const [shopName, setShopName] = useState(
    initialProfile?.shopName || COUNTER_PRESETS.grocery.shopName
  );
  const [shopkeeperName, setShopkeeperName] = useState(
    initialProfile?.shopkeeperName && initialProfile.shopkeeperName !== 'Store Owner'
      ? initialProfile.shopkeeperName
      : COUNTER_PRESETS.grocery.shopkeeperName
  );
  const [phone, setPhone] = useState(initialProfile?.phone || COUNTER_PRESETS.grocery.phone);
  const [upiId, setUpiId] = useState(initialProfile?.upiId || COUNTER_PRESETS.grocery.upiId);
  const [staffPin, setStaffPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const applyPreset = (presetId: CounterPresetType) => {
    const preset = COUNTER_PRESETS[presetId];
    setSelectedPreset(presetId);
    setShopName(preset.shopName);
    setShopkeeperName(preset.shopkeeperName);
    setPhone(preset.phone);
    setUpiId(preset.upiId);
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedShop = shopName.trim();
    const trimmedOwner = shopkeeperName.trim();
    if (trimmedShop.length < 2 || trimmedOwner.length < 2) {
      setError('Please enter both Shop Name and Shopkeeper Name (or click Quick Demo Login).');
      return;
    }

    setSubmitting(true);
    const errMsg = await onLogin(
      {
        shopName: trimmedShop,
        shopkeeperName: trimmedOwner,
        phone: phone.trim() || COUNTER_PRESETS[selectedPreset].phone,
        upiId: upiId.trim() || COUNTER_PRESETS[selectedPreset].upiId,
      },
      selectedPreset
    );
    setSubmitting(false);

    if (errMsg) {
      setError(errMsg);
    }
  };

  const handleQuickDemoLogin = async () => {
    setError(null);
    const preset = COUNTER_PRESETS[selectedPreset];
    const resolvedProfile: ShopProfile = {
      shopName: shopName.trim().length >= 2 ? shopName.trim() : preset.shopName,
      shopkeeperName:
        shopkeeperName.trim().length >= 2 ? shopkeeperName.trim() : preset.shopkeeperName,
      phone: phone.trim() || preset.phone,
      upiId: upiId.trim() || preset.upiId,
    };

    setShopName(resolvedProfile.shopName);
    setShopkeeperName(resolvedProfile.shopkeeperName);
    setPhone(resolvedProfile.phone);
    setUpiId(resolvedProfile.upiId);

    setSubmitting(true);
    const errMsg = await onLogin(resolvedProfile, selectedPreset);
    setSubmitting(false);

    if (errMsg) {
      setError(errMsg);
    }
  };

  const isPharmacy = selectedPreset === 'pharmacy';

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F4EC] text-[#0B1F3A]">
      {/* Daylight Storefront Top Bar */}
      <header className="bg-white/90 backdrop-blur-xs border-b border-[#E3DFD3]">
        <div className="max-w-[1160px] mx-auto px-4 sm:px-6 py-3.5 flex items-center justify-between gap-6">
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="w-8 h-8 rounded-lg bg-[#0F9D58] text-white flex items-center justify-center font-bold text-sm font-[var(--font-display)]">
              VO
            </div>
            <span className="text-lg font-bold tracking-tight font-[var(--font-display)] whitespace-nowrap">
              VaniOps
            </span>
          </div>

          <div className="hidden sm:flex items-center gap-2 text-xs text-[#4A5568] whitespace-nowrap">
            <span>Kirana &amp; Pharmacy Counter Desk</span>
            <span aria-hidden="true">·</span>
            <span>Telugu / Hindi / English</span>
          </div>

          <div className="text-xs font-medium text-[#0D7490] whitespace-nowrap shrink-0">
            Powered by Google Gemini Live
          </div>
        </div>
      </header>

      {/* Main Two-Column Counter Entrance */}
      <main className="flex-1 max-w-[1160px] w-full mx-auto px-4 sm:px-6 py-8 lg:py-12 flex items-center">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch w-full">
          {/* Left Column: Grocery Store & Pharmacy Shop Visual Context */}
          <section className="lg:col-span-6 flex flex-col justify-between bg-white border border-[#E3DFD3] rounded-xl overflow-hidden shadow-xs">
            {/* Subtle Architectural Dual Awning Trim (Emerald Kirana + Medical Teal Pharmacy) */}
            <div className="grid grid-cols-2 h-2" aria-hidden="true">
              <div className="bg-[#0F9D58]" />
              <div className="bg-[#0D7490]" />
            </div>

            <div className="p-6 sm:p-8 space-y-6 flex-1 flex flex-col justify-between">
              <div className="space-y-4">
                <div className="flex items-center gap-2 text-xs font-medium text-[#0D7490]">
                  <span>Kirana Store &amp; Pharmacy Counter</span>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#0F9D58]">Daylight POS Workspace</span>
                </div>

                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0B1F3A] font-[var(--font-display)] leading-tight [text-wrap:balance]">
                  Voice-First Billing &amp; Khata Ledger for Indian Retail Counters
                </h1>

                <p className="text-sm text-[#475569] leading-relaxed">
                  Speak naturally in Telugu, Hindi, or English to bill medicines and groceries,
                  split paid and unpaid items, protect Khata credit limits, and sync every action
                  to a 3-sheet Excel audit workbook.
                </p>
              </div>

              {/* Clean Custom Daylight Grocery + Pharmacy Counter Artwork */}
              <div className="rounded-xl border border-[#E6E2D6] bg-gradient-to-br from-[#F2F8F4] via-[#FAFAF7] to-[#EEF7F9] p-4 sm:p-5">
                <svg
                  viewBox="0 0 460 156"
                  className="w-full h-auto"
                  role="img"
                  aria-label="Illustration of a Kirana Grocery and Pharmacy Shop Counter with Voice Billing"
                >
                  {/* Counter Desk Surface */}
                  <rect x="14" y="108" width="432" height="34" rx="6" fill="#E9E4D6" />
                  <rect x="14" y="104" width="432" height="8" rx="3" fill="#D5CEBC" />

                  {/* Kirana Grocery Shelf Block (Left) */}
                  <rect x="26" y="34" width="128" height="70" rx="8" fill="#FFFFFF" stroke="#BFE3CE" strokeWidth="1.5" />
                  <rect x="36" y="44" width="32" height="24" rx="4" fill="#0F9D58" fillOpacity="0.16" stroke="#0F9D58" strokeWidth="1.2" />
                  <text x="52" y="59" textAnchor="middle" fontSize="9" fontWeight="700" fill="#0B5D34">RICE</text>
                  <rect x="74" y="44" width="32" height="24" rx="4" fill="#F4B400" fillOpacity="0.2" stroke="#D99B00" strokeWidth="1.2" />
                  <text x="90" y="59" textAnchor="middle" fontSize="9" fontWeight="700" fill="#8A5E00">DAL</text>
                  <rect x="112" y="44" width="32" height="24" rx="4" fill="#0F9D58" fillOpacity="0.12" stroke="#0F9D58" strokeWidth="1.2" />
                  <text x="128" y="59" textAnchor="middle" fontSize="9" fontWeight="700" fill="#0B5D34">OIL</text>
                  <text x="90" y="88" textAnchor="middle" fontSize="10" fontWeight="600" fill="#0F9D58">KIRANA / GROCERY</text>

                  {/* Center Voice Counter Terminal */}
                  <rect x="168" y="20" width="124" height="84" rx="10" fill="#0B1F3A" />
                  <circle cx="230" cy="49" r="14" fill="#1A73E8" fillOpacity="0.24" stroke="#60A5FA" strokeWidth="1.5" />
                  <rect x="226" y="41" width="8" height="13" rx="4" fill="#FFFFFF" />
                  <path d="M221 51c0 5 4 9 9 9s9-4 9-9" fill="none" stroke="#FFFFFF" strokeWidth="1.5" strokeLinecap="round" />
                  <line x1="230" y1="60" x2="230" y2="65" stroke="#FFFFFF" strokeWidth="1.5" strokeLinecap="round" />
                  {/* Voice Waveform Bars */}
                  <rect x="192" y="77" width="4" height="10" rx="2" fill="#34D399" />
                  <rect x="200" y="73" width="4" height="18" rx="2" fill="#34D399" />
                  <rect x="208" y="75" width="4" height="14" rx="2" fill="#60A5FA" />
                  <rect x="216" y="71" width="4" height="22" rx="2" fill="#60A5FA" />
                  <rect x="224" y="74" width="4" height="16" rx="2" fill="#34D399" />
                  <rect x="232" y="72" width="4" height="20" rx="2" fill="#60A5FA" />
                  <rect x="240" y="76" width="4" height="12" rx="2" fill="#34D399" />
                  <rect x="248" y="73" width="4" height="18" rx="2" fill="#60A5FA" />
                  <rect x="256" y="77" width="4" height="10" rx="2" fill="#34D399" />
                  <text x="230" y="128" textAnchor="middle" fontSize="10.5" fontWeight="700" fill="#0B1F3A">
                    VaniOps Live Counter Desk
                  </text>

                  {/* Pharmacy Shelf Block (Right) */}
                  <rect x="306" y="34" width="128" height="70" rx="8" fill="#FFFFFF" stroke="#B6DFE6" strokeWidth="1.5" />
                  {/* Medical Cross Icon */}
                  <rect x="322" y="45" width="22" height="22" rx="5" fill="#0D7490" fillOpacity="0.14" />
                  <rect x="331" y="49" width="4" height="14" rx="1" fill="#0D7490" />
                  <rect x="326" y="54" width="14" height="4" rx="1" fill="#0D7490" />
                  <rect x="352" y="46" width="68" height="9" rx="3" fill="#E6F4F6" />
                  <text x="386" y="53" textAnchor="middle" fontSize="7.5" fontWeight="700" fill="#0D7490">DOLO 650 · ₹32</text>
                  <rect x="352" y="58" width="68" height="9" rx="3" fill="#E6F4F6" />
                  <text x="386" y="65" textAnchor="middle" fontSize="7.5" fontWeight="700" fill="#0D7490">CROCIN · ₹28</text>
                  <text x="370" y="88" textAnchor="middle" fontSize="10" fontWeight="600" fill="#0D7490">PHARMACY / MEDICAL</text>
                </svg>
              </div>

              {/* Clean Feature Summary List (Hairline dividers, no nested card clutter) */}
              <div className="divide-y divide-[#ECE8DC] text-xs">
                <div className="py-2.5 flex items-start gap-3">
                  <Mic className="w-4 h-4 text-[#0F9D58] shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold text-[#0B1F3A]">Bilingual Voice &amp; Quick Commands:</span>{' '}
                    <span className="text-[#475569]">
                      Handles mid-sentence edits, 1-click Undo, and voice customer onboarding.
                    </span>
                  </div>
                </div>
                <div className="py-2.5 flex items-start gap-3">
                  <ShieldCheck className="w-4 h-4 text-[#0D7490] shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold text-[#0B1F3A]">Credit Guardrails &amp; Partial Billing:</span>{' '}
                    <span className="text-[#475569]">
                      Splits Paid vs. Khata items per bill and warns before credit limits are exceeded.
                    </span>
                  </div>
                </div>
                <div className="py-2.5 flex items-start gap-3">
                  <FileSpreadsheet className="w-4 h-4 text-[#1A73E8] shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold text-[#0B1F3A]">Excel Audit &amp; WhatsApp UPI:</span>{' '}
                    <span className="text-[#475569]">
                      Exports 3-sheet .xlsx ledgers stamped with your Shop Name and Shopkeeper Name.
                    </span>
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-[#ECE8DC] flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B] font-mono tabular-nums">
                <span>{skuCount} Grounded SKUs</span>
                <span aria-hidden="true">·</span>
                <span>{customerCount} Khata Accounts (CUST-100+)</span>
                <span aria-hidden="true">·</span>
                <span>3-Sheet .xlsx Audit</span>
              </div>
            </div>
          </section>

          {/* Right Column: Shopkeeper Login & Counter Preset Card */}
          <section className="lg:col-span-6 flex flex-col bg-white border border-[#E3DFD3] rounded-xl shadow-xs overflow-hidden">
            <div className="px-6 py-5 border-b border-[#ECE8DC] bg-[#FAF9F4] flex items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-[#0B1F3A] font-[var(--font-display)]">
                  Shopkeeper Counter Sign-In
                </h2>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Choose a store preset or customize your counter profile to open the ledger.
                </p>
              </div>
              <Store
                className={`w-5 h-5 shrink-0 ${
                  isPharmacy ? 'text-[#0D7490]' : 'text-[#0F9D58]'
                }`}
              />
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-5 flex-1 flex flex-col justify-between">
              <div className="space-y-4">
                {/* Counter Preset Selector */}
                <div>
                  <span className="block text-xs font-semibold text-[#0B1F3A] mb-2">
                    Select Counter Preset
                  </span>
                  <div
                    className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
                    role="group"
                    aria-label="Counter Preset Selector"
                  >
                    <button
                      type="button"
                      onClick={() => applyPreset('grocery')}
                      className={`text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                        selectedPreset === 'grocery'
                          ? 'border-[#0F9D58] bg-[#E8F5EE]/70 text-[#0B1F3A]'
                          : 'border-[#E2DED3] bg-[#FAFAF7] text-[#475569] hover:border-[#0F9D58]/50'
                      }`}
                    >
                      <div className="flex items-center gap-2 text-xs font-semibold text-[#0B1F3A]">
                        <ShoppingBasket className="w-4 h-4 text-[#0F9D58] shrink-0" />
                        <span className="whitespace-nowrap">Grocery / Kirana Counter</span>
                      </div>
                      <p className="text-[11px] text-[#64748B] mt-1 leading-snug">
                        {COUNTER_PRESETS.grocery.subtitle}
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => applyPreset('pharmacy')}
                      className={`text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                        selectedPreset === 'pharmacy'
                          ? 'border-[#0D7490] bg-[#E6F4F6]/80 text-[#0B1F3A]'
                          : 'border-[#E2DED3] bg-[#FAFAF7] text-[#475569] hover:border-[#0D7490]/50'
                      }`}
                    >
                      <div className="flex items-center gap-2 text-xs font-semibold text-[#0B1F3A]">
                        <Pill className="w-4 h-4 text-[#0D7490] shrink-0" />
                        <span className="whitespace-nowrap">Pharmacy / Medical Counter</span>
                      </div>
                      <p className="text-[11px] text-[#64748B] mt-1 leading-snug">
                        {COUNTER_PRESETS.pharmacy.subtitle}
                      </p>
                    </button>
                  </div>
                </div>

                {/* Shop Name & Shopkeeper Name */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label
                      htmlFor="login-shop-name"
                      className="block text-xs font-semibold text-[#0B1F3A] mb-1.5"
                    >
                      Shop Name <span className="text-[#DB4437]">*</span>
                    </label>
                    <input
                      id="login-shop-name"
                      type="text"
                      value={shopName}
                      onChange={(e) => setShopName(e.target.value)}
                      placeholder="e.g. Sri Sai Kirana & General Store"
                      className="w-full px-3 py-2.5 rounded-lg border border-[#D8D3C6] bg-white text-sm text-[#0B1F3A] focus:outline-none focus:border-[#0D7490]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="login-shopkeeper-name"
                      className="block text-xs font-semibold text-[#0B1F3A] mb-1.5"
                    >
                      Shopkeeper Name <span className="text-[#DB4437]">*</span>
                    </label>
                    <input
                      id="login-shopkeeper-name"
                      type="text"
                      value={shopkeeperName}
                      onChange={(e) => setShopkeeperName(e.target.value)}
                      placeholder="e.g. Ramesh Rao"
                      className="w-full px-3 py-2.5 rounded-lg border border-[#D8D3C6] bg-white text-sm text-[#0B1F3A] focus:outline-none focus:border-[#0D7490]"
                    />
                  </div>
                </div>

                {/* Mobile Number & Staff PIN (Optional) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label
                      htmlFor="login-phone"
                      className="block text-xs font-semibold text-[#0B1F3A] mb-1.5"
                    >
                      Mobile Number
                    </label>
                    <input
                      id="login-phone"
                      type="text"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91-98480-00108"
                      className="w-full px-3 py-2.5 rounded-lg border border-[#D8D3C6] bg-white text-sm font-mono tabular-nums text-[#0B1F3A] focus:outline-none focus:border-[#0D7490]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="login-staff-pin"
                      className="block text-xs font-semibold text-[#0B1F3A] mb-1.5"
                    >
                      Staff PIN / Passcode{' '}
                      <span className="font-normal text-[#64748B]">(Optional)</span>
                    </label>
                    <div className="relative">
                      <input
                        id="login-staff-pin"
                        type={showPin ? 'text' : 'password'}
                        inputMode="numeric"
                        maxLength={8}
                        value={staffPin}
                        onChange={(e) => setStaffPin(e.target.value)}
                        placeholder="Optional for demo"
                        className="w-full px-3 py-2.5 pr-9 rounded-lg border border-[#D8D3C6] bg-white text-sm font-mono tabular-nums text-[#0B1F3A] focus:outline-none focus:border-[#0D7490]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPin((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#0B1F3A] cursor-pointer"
                        aria-label={showPin ? 'Hide Staff PIN' : 'Show Staff PIN'}
                      >
                        {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Merchant UPI ID */}
                <div>
                  <label
                    htmlFor="login-upi"
                    className="block text-xs font-semibold text-[#0B1F3A] mb-1.5"
                  >
                    Merchant UPI ID{' '}
                    <span className="font-normal text-[#64748B]">
                      (Used on WhatsApp payment reminders &amp; Excel audit)
                    </span>
                  </label>
                  <input
                    id="login-upi"
                    type="text"
                    value={upiId}
                    onChange={(e) => setUpiId(e.target.value)}
                    placeholder="shop@okaxis"
                    className="w-full px-3 py-2.5 rounded-lg border border-[#D8D3C6] bg-white text-sm font-mono text-[#0B1F3A] focus:outline-none focus:border-[#0D7490]"
                  />
                </div>

                {error && (
                  <div className="p-3 rounded-lg border border-[#DB4437]/40 bg-[#DB4437]/5 text-xs text-[#991B1B]">
                    {error}
                  </div>
                )}
              </div>

              {/* Action Buttons */}
              <div className="pt-2 space-y-2.5">
                <button
                  type="submit"
                  disabled={submitting}
                  className={`w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold text-white transition-colors cursor-pointer disabled:opacity-55 ${
                    isPharmacy
                      ? 'bg-[#0D7490] hover:bg-[#0A5D73]'
                      : 'bg-[#0F9D58] hover:bg-[#0C8349]'
                  }`}
                >
                  <span>
                    {submitting ? 'Opening Counter Ledger...' : 'Enter Counter & Open Ledger'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={handleQuickDemoLogin}
                  disabled={submitting}
                  className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg border border-[#D8D3C6] bg-[#FAF9F4] text-xs font-semibold text-[#0B1F3A] hover:bg-[#F1EFE6] transition-colors cursor-pointer disabled:opacity-55"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#1A73E8]" />
                  <span>Quick Demo Login (Skip / Auto-Fill)</span>
                </button>

                <p className="text-[11px] text-center text-[#64748B]">
                  Details sync automatically to the VaniOps header, WhatsApp UPI links, and Excel
                  audit export.
                </p>
              </div>
            </form>
          </section>
        </div>
      </main>
    </div>
  );
}
