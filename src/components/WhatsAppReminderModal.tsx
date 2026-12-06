import { useState } from 'react';
import { Check, Copy, ExternalLink, MessageSquare, X } from 'lucide-react';
import type { CustomerKhata, ShopProfile } from '../types/vaniops';

interface WhatsAppReminderModalProps {
  customer: CustomerKhata | null;
  shopProfile?: ShopProfile;
  onClose: () => void;
}

type MessageLang = 'auto' | 'hindi' | 'telugu' | 'english';

export function WhatsAppReminderModal({
  customer,
  shopProfile,
  onClose,
}: WhatsAppReminderModalProps) {
  const [lang, setLang] = useState<MessageLang>('auto');
  const [copied, setCopied] = useState(false);

  if (!customer) return null;

  const shopName = shopProfile?.shopName || 'VaniOps Store';
  const upiId = shopProfile?.upiId || 'vaniops.store@okaxis';

  const resolvedLang: 'hindi' | 'telugu' | 'english' =
    lang !== 'auto'
      ? lang
      : customer.preferredLang.toLowerCase().includes('telugu')
      ? 'telugu'
      : customer.preferredLang.toLowerCase().includes('hindi')
      ? 'hindi'
      : 'english';

  const upiLink = `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(
    shopName
  )}&am=${customer.pendingDue}&cu=INR&tn=Khata%20Settlement%20${encodeURIComponent(customer.name)}`;

  const messages: Record<'hindi' | 'telugu' | 'english', string> = {
    hindi: `Namaste ${customer.name} ji, aapke khate mein ₹${customer.pendingDue.toLocaleString(
      'en-IN'
    )} baki hai (Credit Limit: ₹${customer.creditLimit.toLocaleString(
      'en-IN'
    )}). Kripya neeche diye UPI link se payment clear karein:\n${upiLink}\nDhanyavaad — ${shopName}`,
    telugu: `Namaskaram ${customer.name} garu, mee khata lo ₹${customer.pendingDue.toLocaleString(
      'en-IN'
    )} due undi (Credit Limit: ₹${customer.creditLimit.toLocaleString(
      'en-IN'
    )}). Dayachesi ee UPI link dwara payment cheyandi:\n${upiLink}\nDhanyavaadalu — ${shopName}`,
    english: `Hello ${customer.name}, your current Khata pending balance is ₹${customer.pendingDue.toLocaleString(
      'en-IN'
    )} (Limit: ₹${customer.creditLimit.toLocaleString(
      'en-IN'
    )}). Please settle via UPI using the link below:\n${upiLink}\nThank you — ${shopName}`,
  };

  const previewText = messages[resolvedLang];
  const digitsOnly = customer.phone.replace(/\D/g, '');
  const whatsappUrl = `https://wa.me/${digitsOnly}?text=${encodeURIComponent(previewText)}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(previewText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0B1F3A]/50 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="wa-modal-title"
    >
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-[#0B1F3A] text-white">
          <div className="flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-[#0F9D58]" />
            <h3 id="wa-modal-title" className="text-sm font-semibold">
              WhatsApp UPI Payment Reminder — {customer.name}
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

        <div className="p-5 space-y-4">
          <div className="flex items-center justify-between text-xs text-slate-600">
            <div>
              <span>Phone: </span>
              <span className="font-mono font-medium text-[#0B1F3A]">{customer.phone}</span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span>Pending Due: </span>
              <span className="font-mono tabular-nums font-bold text-[#DB4437]">
                ₹{customer.pendingDue.toLocaleString('en-IN')}
              </span>
            </div>
          </div>

          {/* Language Selector */}
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 w-fit">
            {(['auto', 'telugu', 'hindi', 'english'] as const).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setLang(option)}
                className={`px-3 py-1 text-xs font-medium rounded-md capitalize transition-colors cursor-pointer ${
                  lang === option
                    ? 'bg-white text-[#0B1F3A] shadow-xs'
                    : 'text-slate-600 hover:text-[#0B1F3A]'
                }`}
              >
                {option === 'auto' ? `Auto (${customer.preferredLang.split('/')[0]})` : option}
              </button>
            ))}
          </div>

          {/* Message Preview */}
          <div className="p-4 rounded-xl border border-[#0F9D58]/30 bg-[#0F9D58]/[0.04] text-sm text-[#0B1F3A] whitespace-pre-wrap leading-relaxed font-sans">
            {previewText}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-[#0B1F3A] hover:bg-slate-50 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-[#0F9D58]" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied Reminder' : 'Copy Message'}</span>
            </button>

            <div className="flex items-center gap-2">
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F9D58] text-white text-xs font-semibold hover:bg-[#0c8549] transition-colors whitespace-nowrap"
              >
                <span>Open WhatsApp Draft</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
