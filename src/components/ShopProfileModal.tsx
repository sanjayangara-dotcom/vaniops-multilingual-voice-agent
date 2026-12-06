import { useEffect, useState } from 'react';
import { Store, X } from 'lucide-react';
import type { ShopProfile } from '../types/vaniops';

interface ShopProfileModalProps {
  isOpen: boolean;
  profile: ShopProfile;
  onClose: () => void;
  onSubmit: (payload: ShopProfile) => Promise<string | null>;
}

export function ShopProfileModal({ isOpen, profile, onClose, onSubmit }: ShopProfileModalProps) {
  const [shopName, setShopName] = useState(profile.shopName);
  const [shopkeeperName, setShopkeeperName] = useState(profile.shopkeeperName);
  const [phone, setPhone] = useState(profile.phone);
  const [upiId, setUpiId] = useState(profile.upiId);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setShopName(profile.shopName);
      setShopkeeperName(profile.shopkeeperName);
      setPhone(profile.phone);
      setUpiId(profile.upiId);
      setError(null);
    }
  }, [isOpen, profile]);

  if (!isOpen) return null;

  const isComplete = shopName.trim().length >= 2 && shopkeeperName.trim().length >= 2;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!isComplete) {
      setError('Shop Name and Shopkeeper Name must each be at least 2 characters.');
      return;
    }

    setSubmitting(true);
    const errMsg = await onSubmit({
      shopName: shopName.trim(),
      shopkeeperName: shopkeeperName.trim(),
      phone: phone.trim(),
      upiId: upiId.trim() || 'vaniops.store@okaxis',
    });
    setSubmitting(false);

    if (errMsg) {
      setError(errMsg);
      return;
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0B1F3A]/50 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shop-profile-title"
    >
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-[#0B1F3A] text-white">
          <div className="flex items-center gap-2">
            <Store className="w-4 h-4 text-[#1A73E8]" />
            <h3 id="shop-profile-title" className="text-sm font-semibold">
              Shopkeeper &amp; Store Profile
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

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          <div className="p-3 rounded-lg border border-slate-200 bg-slate-50 text-slate-600 leading-relaxed">
            Your Shop Name and Shopkeeper Name appear on the counter header, WhatsApp UPI reminders, and every row of the Excel audit history file.
          </div>

          <div>
            <label htmlFor="prof-shop" className="block font-semibold text-[#0B1F3A] mb-1">
              Shop / Store Name <span className="text-[#DB4437]">*</span>
            </label>
            <input
              id="prof-shop"
              type="text"
              required
              value={shopName}
              onChange={(e) => setShopName(e.target.value)}
              placeholder="e.g. Sri Sai Kirana & Pharmacy"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-[#0B1F3A] focus:outline-none focus:border-[#1A73E8]"
            />
          </div>

          <div>
            <label htmlFor="prof-owner" className="block font-semibold text-[#0B1F3A] mb-1">
              Shopkeeper Name <span className="text-[#DB4437]">*</span>
            </label>
            <input
              id="prof-owner"
              type="text"
              required
              value={shopkeeperName}
              onChange={(e) => setShopkeeperName(e.target.value)}
              placeholder="e.g. Ramesh Kumar"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-[#0B1F3A] focus:outline-none focus:border-[#1A73E8]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="prof-phone" className="block font-semibold text-[#0B1F3A] mb-1">
                Shop Phone
              </label>
              <input
                id="prof-phone"
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91-98480-00001"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono text-[#0B1F3A] focus:outline-none focus:border-[#1A73E8]"
              />
            </div>

            <div>
              <label htmlFor="prof-upi" className="block font-semibold text-[#0B1F3A] mb-1">
                Merchant UPI ID
              </label>
              <input
                id="prof-upi"
                type="text"
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
                placeholder="shop@okaxis"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono text-[#0B1F3A] focus:outline-none focus:border-[#1A73E8]"
              />
            </div>
          </div>

          {error && (
            <div className="p-2.5 rounded-lg border border-[#DB4437]/40 bg-[#DB4437]/5 text-[#991B1B]">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-300 bg-white font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!isComplete || submitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1A73E8] text-white font-semibold hover:bg-[#155ec2] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            >
              <Store className="w-3.5 h-3.5" />
              <span>{submitting ? 'Saving...' : 'Save Profile'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
