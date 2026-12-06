import { useState } from 'react';
import doloImg from '../assets/images/sku_dolo_650_1796473282736.jpg';
import crocinImg from '../assets/images/sku_crocin_advance_1796473282934.jpg';
import panDImg from '../assets/images/sku_pan_d_capsule_1796473283700.jpg';
import riceImg from '../assets/images/sku_sona_masoori_rice_1796473283435.jpg';
import dalImg from '../assets/images/sku_toor_dal_1796473284146.jpg';
import oilImg from '../assets/images/sku_sunflower_oil_1796473283910.jpg';

const KNOWN_SKU_IMAGES: Record<string, string> = {
  'sku-dolo-650': doloImg,
  'sku-crocin-adv': crocinImg,
  'sku-pan-d': panDImg,
  'sku-sona-rice': riceImg,
  'sku-toor-dal': dalImg,
  'sku-sunflower-oil': oilImg,
};

export function resolveProductImageSrc(skuId?: string, name?: string, customImageUrl?: string): string | null {
  if (customImageUrl && (customImageUrl.startsWith('data:image/') || customImageUrl.startsWith('/'))) {
    return customImageUrl;
  }
  if (skuId && KNOWN_SKU_IMAGES[skuId]) {
    return KNOWN_SKU_IMAGES[skuId];
  }
  const lower = (name ?? '').toLowerCase();
  if (lower.includes('dolo')) return doloImg;
  if (lower.includes('crocin')) return crocinImg;
  if (lower.includes('pan-d') || lower.includes('pan d') || lower.includes('pand')) return panDImg;
  if (lower.includes('sona masoori') || lower.includes('rice')) return riceImg;
  if (lower.includes('toor dal') || lower.includes('dal')) return dalImg;
  if (lower.includes('sunflower') || lower.includes('cooking oil')) return oilImg;
  return null;
}

interface ProductThumbnailProps {
  skuId?: string;
  name: string;
  category?: 'Pharmacy' | 'Kirana';
  unit?: string;
  imageUrl?: string;
  size?: 'sm' | 'md' | 'lg';
  onClick?: () => void;
}

function ProductVectorFallback({
  name,
  category = 'Kirana',
  unit = 'packet',
}: {
  name: string;
  category?: 'Pharmacy' | 'Kirana';
  unit?: string;
}) {
  const lowerName = name.toLowerCase();
  const isBiscuit = lowerName.includes('parle') || lowerName.includes('biscuit');
  const isPharmacy = category === 'Pharmacy' || unit === 'strip';

  if (isBiscuit) {
    return (
      <svg viewBox="0 0 48 48" className="w-full h-full" aria-hidden="true">
        <rect width="48" height="48" fill="#FFF7DF" />
        <rect x="8" y="13" width="32" height="22" rx="4" fill="#F4B400" stroke="#B45309" strokeWidth="1.5" />
        <rect x="12" y="17" width="24" height="14" rx="2" fill="#FEF3C7" />
        <circle cx="19" cy="24" r="3" fill="#D97706" />
        <circle cx="29" cy="24" r="3" fill="#D97706" />
        <text x="24" y="42" textAnchor="middle" fontSize="6.5" fontWeight="700" fill="#92400E">PACK</text>
      </svg>
    );
  }

  if (isPharmacy) {
    return (
      <svg viewBox="0 0 48 48" className="w-full h-full" aria-hidden="true">
        <rect width="48" height="48" fill="#E6F4F6" />
        <rect x="11" y="9" width="26" height="30" rx="5" fill="#FFFFFF" stroke="#0D7490" strokeWidth="1.5" />
        <rect x="22" y="15" width="4" height="14" rx="1" fill="#0D7490" />
        <rect x="17" y="20" width="14" height="4" rx="1" fill="#0D7490" />
        <circle cx="18" cy="33" r="2" fill="#99F6E4" stroke="#0D7490" strokeWidth="1" />
        <circle cx="24" cy="33" r="2" fill="#99F6E4" stroke="#0D7490" strokeWidth="1" />
        <circle cx="30" cy="33" r="2" fill="#99F6E4" stroke="#0D7490" strokeWidth="1" />
      </svg>
    );
  }

  if (unit === 'bottle' || unit === 'pouch') {
    return (
      <svg viewBox="0 0 48 48" className="w-full h-full" aria-hidden="true">
        <rect width="48" height="48" fill="#FEF9E7" />
        <rect x="19" y="8" width="10" height="5" rx="1.5" fill="#B45309" />
        <path d="M16 15h16l2 22a3 3 0 0 1-3 3H17a3 3 0 0 1-3-3l2-22z" fill="#FDE68A" stroke="#D97706" strokeWidth="1.5" />
        <rect x="18" y="22" width="12" height="10" rx="2" fill="#FFFFFF" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 48 48" className="w-full h-full" aria-hidden="true">
      <rect width="48" height="48" fill="#E8F5EE" />
      <rect x="11" y="10" width="26" height="28" rx="4" fill="#FFFFFF" stroke="#0F9D58" strokeWidth="1.5" />
      <rect x="15" y="15" width="18" height="9" rx="2" fill="#0F9D58" fillOpacity="0.16" />
      <line x1="16" y1="29" x2="32" y2="29" stroke="#0F9D58" strokeWidth="2" strokeLinecap="round" />
      <line x1="16" y1="33" x2="27" y2="33" stroke="#94A3B8" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function ProductThumbnail({
  skuId,
  name,
  category = 'Kirana',
  unit = 'packet',
  imageUrl,
  size = 'md',
  onClick,
}: ProductThumbnailProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const src = !imgFailed ? resolveProductImageSrc(skuId, name, imageUrl) : null;

  const sizeClasses =
    size === 'sm'
      ? 'w-8 h-8 rounded-md'
      : size === 'lg'
      ? 'w-14 h-14 rounded-xl'
      : 'w-10 h-10 rounded-lg';

  const content = src ? (
    <img
      src={src}
      alt={`${name} product reference`}
      referrerPolicy="no-referrer"
      onError={() => setImgFailed(true)}
      className="w-full h-full object-cover"
    />
  ) : (
    <ProductVectorFallback name={name} category={category} unit={unit} />
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`${sizeClasses} shrink-0 overflow-hidden border border-slate-200 bg-slate-50 hover:border-[#1A73E8] transition-colors cursor-pointer`}
        title={`View reference image for ${name}`}
      >
        {content}
      </button>
    );
  }

  return (
    <div
      className={`${sizeClasses} shrink-0 overflow-hidden border border-slate-200 bg-slate-50`}
    >
      {content}
    </div>
  );
}
