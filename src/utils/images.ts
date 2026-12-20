import { Product } from '../types';

export const DEFAULT_IMAGES = {
  hero: 'https://images.unsplash.com/photo-1535632066927-ab7c9ab60908?w=900&auto=format&fit=crop&q=80',
  product: 'https://images.unsplash.com/photo-1599643478518-a784e5dc4c8f?w=800&auto=format&fit=crop&q=80',
  category: 'https://images.unsplash.com/photo-1606760227091-3dd870d97f1d?w=600&auto=format&fit=crop&q=80',
  banner: 'https://images.unsplash.com/photo-1441986300917-64674bd600d8?w=1200&auto=format&fit=crop&q=80',
  avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=300&auto=format&fit=crop&q=80',
} as const;

export function getProductImage(product?: Pick<Product, 'images'> | null): string {
  if (!product?.images || product.images.length === 0) return DEFAULT_IMAGES.product;
  const primary = product.images.find((img) => img.is_primary)?.image_url;
  const first = product.images[0]?.image_url;
  return normalizeImageUrl(primary || first, DEFAULT_IMAGES.product);
}

export function normalizeImageUrl(url: string | undefined | null, fallback: string): string {
  if (!url || typeof url !== 'string') return fallback;
  const trimmed = url.trim();
  if (!trimmed) return fallback;
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('data:')) {
    return trimmed;
  }
  const base = (import.meta.env.BASE_URL || '/').replace(/\/$/, '');
  return `${base}${trimmed.startsWith('/') ? '' : '/'}${trimmed}`;
}
