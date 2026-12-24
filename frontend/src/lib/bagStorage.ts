import type { BagItem } from '@/components/store/BagDrawer';
import type { Product } from '@/types';

const KEY = 'udg-store-bag';
const MAX_QUANTITY = 20;

/** Only references are kept: name, photo and price always come from the current catalog. */
export function saveBag(bag: BagItem[]): void {
  try {
    if (bag.length === 0) {
      localStorage.removeItem(KEY);
      return;
    }
    localStorage.setItem(
      KEY,
      JSON.stringify(
        bag.map((item) => ({ productId: item.product.id, size: item.size, quantity: item.quantity }))
      )
    );
  } catch {
    // Private mode or full storage: the bag still works until the page closes
  }
}

/** Restores the saved bag, leaving out pieces or sizes that are no longer for sale. */
export function loadBag(products: Product[]): BagItem[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) || '[]');
    if (!Array.isArray(saved)) return [];
    return saved.flatMap((entry, i) => {
      const product = products.find((p) => p.id === entry?.productId);
      if (!product || !product.inStock || typeof entry.size !== 'string') return [];
      const sizes = (product.sizes || '').split(',').map((s) => s.trim()).filter(Boolean);
      if (sizes.length > 0 && !sizes.includes(entry.size)) return [];
      const quantity = Math.min(MAX_QUANTITY, Math.max(1, Math.floor(Number(entry.quantity)) || 1));
      return [{ id: `${product.id}-${entry.size}-saved${i}`, product, size: entry.size, quantity }];
    });
  } catch {
    return [];
  }
}
