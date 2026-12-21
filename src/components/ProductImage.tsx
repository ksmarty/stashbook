import { useState } from 'react';
import { Leaf } from 'lucide-react';
import { getMemoryImage, isImageLoaded, markImageLoaded, rememberImage } from '../lib/imageCache';

type ProductImageProps = {
  src: string;
  alt: string;
  className?: string;
  eager?: boolean;
};

export function ProductImage({ src, alt, className = '', eager = false }: ProductImageProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const memorySrc = getMemoryImage(src);
  const failed = failedSrc !== null && failedSrc === src && !memorySrc;

  if (!src || failed) {
    return (
      <div className={`img-placeholder ${className}`} role="img" aria-label={alt}>
        <Leaf size={34} strokeWidth={1.4} aria-hidden="true" />
      </div>
    );
  }

  const cached = memorySrc !== null || isImageLoaded(src);

  return (
    <img
      src={memorySrc ?? src}
      alt={alt}
      className={`product-img ${className}`}
      loading={eager || cached ? 'eager' : 'lazy'}
      decoding={cached ? 'sync' : 'async'}
      onLoad={() => {
        markImageLoaded(src);
        void rememberImage(src);
      }}
      onError={() => setFailedSrc(src)}
    />
  );
}
