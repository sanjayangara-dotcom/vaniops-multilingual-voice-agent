import { useEffect, useState } from 'react';
import { Store } from 'lucide-react';
import shopkeeperMaleImg from '../assets/images/cust_shopkeeper_male_1796476754250.jpg';
import merchantFemaleImg from '../assets/images/cust_merchant_female_1796476753196.jpg';
import seniorMerchantImg from '../assets/images/cust_senior_merchant_1796476753366.jpg';
import pharmacistMaleImg from '../assets/images/cust_pharmacist_male_1796476753797.jpg';
import entrepreneurFemaleImg from '../assets/images/cust_entrepreneur_female_1796476754300.jpg';
import walkInCounterImg from '../assets/images/cust_walkin_counter_1796476754637.jpg';

export const AI_CUSTOMER_AVATARS = [
  { id: 'shopkeeper-male', label: 'Kirana Owner', src: shopkeeperMaleImg },
  { id: 'merchant-female', label: 'Medical Owner', src: merchantFemaleImg },
  { id: 'senior-merchant', label: 'Senior Merchant', src: seniorMerchantImg },
  { id: 'pharmacist-male', label: 'Pharmacist', src: pharmacistMaleImg },
  { id: 'entrepreneur-female', label: 'Retail Owner', src: entrepreneurFemaleImg },
  { id: 'walkin-counter', label: 'Counter Store', src: walkInCounterImg },
] as const;

const KNOWN_CUSTOMER_AVATARS: Record<string, string> = {
  'CUST-100': walkInCounterImg,
  'CUST-101': seniorMerchantImg,
  'CUST-102': shopkeeperMaleImg,
  'CUST-103': merchantFemaleImg,
  'CUST-104': entrepreneurFemaleImg,
  'CUST-105': pharmacistMaleImg,
  'CUST-106': entrepreneurFemaleImg,
  'CUST-107': shopkeeperMaleImg,
  'CUST-108': pharmacistMaleImg,
  'CUST-109': merchantFemaleImg,
  'CUST-110': shopkeeperMaleImg,
  'CUST-111': pharmacistMaleImg,
  'CUST-112': seniorMerchantImg,
  'CUST-113': seniorMerchantImg,
  'CUST-114': merchantFemaleImg,
  'CUST-115': shopkeeperMaleImg,
};

const GENERAL_AVATAR_POOL = [
  shopkeeperMaleImg,
  merchantFemaleImg,
  seniorMerchantImg,
  pharmacistMaleImg,
  entrepreneurFemaleImg,
];

const AVATAR_PALETTES = [
  { bg: 'bg-[#E6F4F6]', text: 'text-[#0D7490]', border: 'border-[#0D7490]/25' },
  { bg: 'bg-[#E8F5EE]', text: 'text-[#0F9D58]', border: 'border-[#0F9D58]/25' },
  { bg: 'bg-[#EEF4FF]', text: 'text-[#1A73E8]', border: 'border-[#1A73E8]/25' },
  { bg: 'bg-[#FEF7E0]', text: 'text-[#B45309]', border: 'border-[#F4B400]/35' },
  { bg: 'bg-[#F3EEFA]', text: 'text-[#6D28D9]', border: 'border-[#6D28D9]/20' },
];

export function hasCustomCustomerPhoto(customImageUrl?: string): boolean {
  if (!customImageUrl) return false;
  if (AI_CUSTOMER_AVATARS.some((preset) => preset.src === customImageUrl)) {
    return false;
  }
  return customImageUrl.startsWith('data:image/') || customImageUrl.startsWith('/');
}

export function resolveCustomerImageSrc(
  customerId?: string,
  name?: string,
  customImageUrl?: string,
  cashUpiOnly?: boolean
): string {
  if (hasCustomCustomerPhoto(customImageUrl) && customImageUrl) {
    return customImageUrl;
  }
  if (cashUpiOnly || customerId === 'CUST-100') {
    return walkInCounterImg;
  }
  if (customerId && KNOWN_CUSTOMER_AVATARS[customerId]) {
    return KNOWN_CUSTOMER_AVATARS[customerId];
  }

  const lower = (name ?? '').toLowerCase();
  if (
    lower.includes('lakshmi') ||
    lower.includes('laxmi') ||
    lower.includes('ananya') ||
    lower.includes('priya') ||
    lower.includes('meena') ||
    lower.includes('devi') ||
    lower.includes('sita') ||
    lower.includes('geeta') ||
    lower.includes('sunita') ||
    lower.includes('kavita') ||
    lower.includes('pooja') ||
    lower.includes('radha')
  ) {
    return lower.includes('pharma') || lower.includes('medical') || lower.includes('bakery')
      ? merchantFemaleImg
      : entrepreneurFemaleImg;
  }
  if (
    lower.includes('pharma') ||
    lower.includes('medical') ||
    lower.includes('clinic') ||
    lower.includes('chemist')
  ) {
    return pharmacistMaleImg;
  }

  const seed = customerId || name || 'CUST';
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return GENERAL_AVATAR_POOL[hash % GENERAL_AVATAR_POOL.length];
}

function getInitials(name: string): string {
  const cleaned = name
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (cleaned.length === 0) return 'CU';
  if (cleaned.length === 1) return cleaned[0].slice(0, 2).toUpperCase();
  return `${cleaned[0][0]}${cleaned[1][0]}`.toUpperCase();
}

function pickPalette(seed: string) {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_PALETTES[hash % AVATAR_PALETTES.length];
}

interface CustomerAvatarProps {
  customerId?: string;
  name: string;
  imageUrl?: string;
  cashUpiOnly?: boolean;
  size?: 'sm' | 'md' | 'lg';
  onClick?: () => void;
}

export function CustomerAvatar({
  customerId,
  name,
  imageUrl,
  cashUpiOnly = false,
  size = 'md',
  onClick,
}: CustomerAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [customerId, name, imageUrl, cashUpiOnly]);

  const src = !imgFailed
    ? resolveCustomerImageSrc(customerId, name, imageUrl, cashUpiOnly)
    : null;
  const palette = pickPalette(customerId || name || 'CUST');
  const initials = getInitials(name);

  const sizeClasses =
    size === 'sm'
      ? 'w-8 h-8 rounded-full text-[11px]'
      : size === 'lg'
      ? 'w-14 h-14 rounded-full text-base'
      : 'w-9 h-9 rounded-full text-xs';

  const content = src ? (
    <img
      src={src}
      alt={`${name} profile`}
      referrerPolicy="no-referrer"
      onError={() => setImgFailed(true)}
      className="w-full h-full object-cover object-top"
    />
  ) : cashUpiOnly ? (
    <div className="w-full h-full flex items-center justify-center bg-slate-100 text-slate-600">
      <Store className={size === 'lg' ? 'w-6 h-6' : 'w-4 h-4'} />
    </div>
  ) : (
    <div
      className={`w-full h-full flex items-center justify-center font-semibold tracking-tight ${palette.bg} ${palette.text}`}
    >
      {initials}
    </div>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`${sizeClasses} shrink-0 overflow-hidden border ${
          src ? 'border-slate-200' : palette.border
        } hover:border-[#1A73E8] transition-colors cursor-pointer`}
        title={`View profile photo for ${name}`}
        aria-label={`View profile photo for ${name}`}
      >
        {content}
      </button>
    );
  }

  return (
    <div
      className={`${sizeClasses} shrink-0 overflow-hidden border ${
        src ? 'border-slate-200' : palette.border
      }`}
    >
      {content}
    </div>
  );
}
