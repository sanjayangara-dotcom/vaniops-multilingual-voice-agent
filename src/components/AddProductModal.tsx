import { useState } from 'react';
import { ImagePlus, PackagePlus, X } from 'lucide-react';
import { ProductThumbnail } from './ProductThumbnail';

interface AddProductModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    name: string;
    category: 'Kirana' | 'Pharmacy';
    unit: string;
    unitPrice: number;
    stock: number;
    minThreshold: number;
    imageUrl?: string;
  }) => Promise<string | null>;
}

function resizeImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const size = 180;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Could not process image.'));
          return;
        }
        const scale = Math.max(size / img.width, size / img.height);
        const w = img.width * scale;
        const h = img.height * scale;
        ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.src = typeof reader.result === 'string' ? reader.result : '';
    };
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.readAsDataURL(file);
  });
}

export function AddProductModal({ isOpen, onClose, onSubmit }: AddProductModalProps) {
  const [name, setName] = useState('');
  const [category, setCategory] = useState<'Kirana' | 'Pharmacy'>('Kirana');
  const [unit, setUnit] = useState('packet');
  const [unitPrice, setUnitPrice] = useState('');
  const [stock, setStock] = useState('10');
  const [minThreshold, setMinThreshold] = useState('5');
  const [imageUrl, setImageUrl] = useState<string | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  const parsedPrice = Number(unitPrice);
  const parsedStock = Number(stock);
  const parsedThreshold = Number(minThreshold);

  const isComplete =
    name.trim().length >= 2 &&
    unit.trim().length >= 1 &&
    unitPrice.trim() !== '' &&
    Number.isFinite(parsedPrice) &&
    parsedPrice > 0 &&
    stock.trim() !== '' &&
    Number.isFinite(parsedStock) &&
    parsedStock >= 0 &&
    minThreshold.trim() !== '' &&
    Number.isFinite(parsedThreshold) &&
    parsedThreshold >= 0;

  const handlePriceChange = (val: string) => {
    const normalized = val.replace(/,/g, '').trim();
    if (normalized === '' || /^\d*(\.\d{0,2})?$/.test(normalized)) {
      setUnitPrice(normalized);
    }
  };

  const handleIntChange = (setter: (v: string) => void) => (val: string) => {
    const cleaned = val.replace(/\D/g, '');
    setter(cleaned);
  };

  const handlePhotoPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await resizeImageToDataUrl(file);
      setImageUrl(dataUrl);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load product image.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!isComplete) {
      setError('Please fill in all product details with a valid price above ₹0.');
      return;
    }

    setSubmitting(true);
    const errMsg = await onSubmit({
      name: name.trim(),
      category,
      unit: unit.trim().toLowerCase(),
      unitPrice: Math.round(parsedPrice * 100) / 100,
      stock: Math.round(parsedStock),
      minThreshold: Math.round(parsedThreshold),
      imageUrl,
    });
    setSubmitting(false);

    if (errMsg) {
      setError(errMsg);
      return;
    }

    setName('');
    setCategory('Kirana');
    setUnit('packet');
    setUnitPrice('');
    setStock('10');
    setMinThreshold('5');
    setImageUrl(undefined);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0B1F3A]/50 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-sku-title"
    >
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-[#0B1F3A] text-white">
          <div className="flex items-center gap-2">
            <PackagePlus className="w-4 h-4 text-[#1A73E8]" />
            <h3 id="add-sku-title" className="text-sm font-semibold">
              Add New Product / Item to Catalog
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
          {/* Product Name + Reference Thumbnail Preview */}
          <div className="flex items-end gap-3">
            <ProductThumbnail
              name={name || 'New Product'}
              category={category}
              unit={unit}
              imageUrl={imageUrl}
              size="lg"
            />
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2 mb-1">
                <label htmlFor="sku-name" className="font-semibold text-[#0B1F3A]">
                  Product / Item Name <span className="text-[#DB4437]">*</span>
                </label>
                <label className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1A73E8] hover:underline cursor-pointer">
                  <ImagePlus className="w-3.5 h-3.5" />
                  <span>{imageUrl ? 'Change photo' : 'Optional photo'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoPick}
                    className="sr-only"
                  />
                </label>
              </div>
              <input
                id="sku-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Aashirvaad Atta 5kg or Azithromycin 500"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-[#0B1F3A] focus:outline-none focus:border-[#1A73E8]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="sku-category" className="block font-semibold text-[#0B1F3A] mb-1">
                Category <span className="text-[#DB4437]">*</span>
              </label>
              <select
                id="sku-category"
                value={category}
                onChange={(e) => setCategory(e.target.value === 'Pharmacy' ? 'Pharmacy' : 'Kirana')}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-[#0B1F3A] bg-white focus:outline-none focus:border-[#1A73E8]"
              >
                <option value="Kirana">Kirana</option>
                <option value="Pharmacy">Pharmacy</option>
              </select>
            </div>

            <div>
              <label htmlFor="sku-unit" className="block font-semibold text-[#0B1F3A] mb-1">
                Selling Unit <span className="text-[#DB4437]">*</span>
              </label>
              <select
                id="sku-unit"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-[#0B1F3A] bg-white focus:outline-none focus:border-[#1A73E8]"
              >
                <option value="packet">packet</option>
                <option value="strip">strip</option>
                <option value="bag">bag</option>
                <option value="pouch">pouch</option>
                <option value="bottle">bottle</option>
                <option value="kg">kg</option>
                <option value="box">box</option>
                <option value="piece">piece</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="sku-price" className="block font-semibold text-[#0B1F3A] mb-1">
                Unit Price (₹) <span className="text-[#DB4437]">*</span>
              </label>
              <input
                id="sku-price"
                type="text"
                inputMode="decimal"
                required
                value={unitPrice}
                onChange={(e) => handlePriceChange(e.target.value)}
                placeholder="e.g. 290 or 45.50"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono tabular-nums text-[#0B1F3A] focus:outline-none focus:border-[#1A73E8]"
              />
            </div>

            <div>
              <label htmlFor="sku-stock" className="block font-semibold text-[#0B1F3A] mb-1">
                Opening Stock <span className="text-[#DB4437]">*</span>
              </label>
              <input
                id="sku-stock"
                type="text"
                inputMode="numeric"
                required
                value={stock}
                onChange={(e) => handleIntChange(setStock)(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono tabular-nums text-[#0B1F3A] focus:outline-none focus:border-[#1A73E8]"
              />
            </div>

            <div>
              <label htmlFor="sku-threshold" className="block font-semibold text-[#0B1F3A] mb-1">
                Min Threshold <span className="text-[#DB4437]">*</span>
              </label>
              <input
                id="sku-threshold"
                type="text"
                inputMode="numeric"
                required
                value={minThreshold}
                onChange={(e) => handleIntChange(setMinThreshold)(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono tabular-nums text-[#0B1F3A] focus:outline-none focus:border-[#1A73E8]"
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
              <PackagePlus className="w-3.5 h-3.5" />
              <span>{submitting ? 'Adding...' : 'Add Product'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
