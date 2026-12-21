import { Link } from 'react-router-dom';
import { Bookmark } from 'lucide-react';
import type { Product } from '../types';
import { formatPriceRange, potencySummary, productImage, typeLabel } from '../lib/catalog';
import { ProductImage } from './ProductImage';

type ProductCardProps = {
  product: Product;
  saved: boolean;
  onToggleSaved: () => void;
};

export function ProductCard({ product, saved, onToggleSaved }: ProductCardProps) {
  const potency = potencySummary(product);
  const meta = [product.subcategory || product.type, potency.thc, potency.cbd].filter(Boolean).join(' · ');

  return (
    <article className="product-card">
      <div className="card-media">
        <Link to={`/catalog/${product.id}`} aria-label={`View ${product.title}`} className="media-link">
          <ProductImage src={productImage(product, 400)} alt={product.title} />
        </Link>
        <span className="badge badge-type card-type">{typeLabel(product.type)}</span>
        <button
          type="button"
          className={`icon-btn card-bookmark ${saved ? 'is-saved' : ''}`}
          aria-pressed={saved}
          aria-label={saved ? `Remove ${product.title} from try list` : `Save ${product.title} to try list`}
          onClick={onToggleSaved}
        >
          <Bookmark size={17} fill={saved ? 'currentColor' : 'none'} aria-hidden="true" />
        </button>
        <span className={`stock-pill card-stock ${product.available ? 'in' : 'out'}`}>
          {product.available ? 'In stock' : 'Out of stock'}
        </span>
      </div>
      <div className="card-body">
        <p className="eyebrow">{product.brand || 'Unbranded'}</p>
        <h3 className="card-title">
          <Link to={`/catalog/${product.id}`}>{product.title}</Link>
        </h3>
        <p className="card-meta">{meta}</p>
        <div className="card-footer">
          <span className="price">{formatPriceRange(product)}</span>
          <Link to={`/log/${product.id}`} className="btn btn-primary btn-sm">
            Log it
          </Link>
        </div>
      </div>
    </article>
  );
}
