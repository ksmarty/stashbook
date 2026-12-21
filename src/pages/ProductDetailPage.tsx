import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Bookmark,
  ChevronLeft,
  ExternalLink,
  Leaf,
  PackageX,
  PenLine,
  TriangleAlert,
} from 'lucide-react';
import { useCatalog } from '../hooks/useCatalog';
import { useStash } from '../hooks/useStash';
import { useToast } from '../hooks/toast';
import {
  DISPLAY_IMAGE_WIDTH,
  ZOOM_IMAGE_WIDTH,
  formatPrice,
  formatPriceRange,
  getProductById,
  potencySummary,
  typeLabel,
  withWidth,
} from '../lib/catalog';
import { toggleSaved } from '../lib/storage';
import { EntryListRow } from '../components/EntryCards';
import { EmptyState } from '../components/EmptyState';
import { ProductImage } from '../components/ProductImage';
import { ProductCard } from '../components/ProductCard';
import { ZoomableImage } from '../components/ImageZoom';
import { getRelatedProductGroups } from '../lib/related';

export function ProductDetailPage() {
  const { productId } = useParams();
  const { catalog, loading, error, retry } = useCatalog();
  const { entries, saved } = useStash();
  const toast = useToast();
  const [selectedVariantTitle, setSelectedVariantTitle] = useState<string | null>(null);
  const [imageIndex, setImageIndex] = useState(0);

  const product = getProductById(catalog, productId);
  const savedIds = useMemo(() => new Set(saved), [saved]);

  const history = useMemo(
    () =>
      product
        ? entries
            .filter((e) => e.productId === product.id)
            .sort((a, b) => b.consumedOn.localeCompare(a.consumedOn) || b.createdAt.localeCompare(a.createdAt))
        : [],
    [entries, product],
  );

  const related = useMemo(
    () => getRelatedProductGroups(catalog, product ?? null, 6, 3),
    [catalog, product],
  );

  if (loading && !catalog) {
    return (
      <div className="page product-page">
        <div className="detail-skeleton">
          <div className="skeleton skeleton-detail-media" />
          <div className="detail-skeleton-copy">
            <div className="skeleton skeleton-line short" />
            <div className="skeleton skeleton-line title" />
            <div className="skeleton skeleton-line medium" />
            <div className="skeleton skeleton-line" />
            <div className="skeleton skeleton-line short" />
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="page product-page">
        <EmptyState
          icon={<TriangleAlert size={30} />}
          title="Couldn’t load the OCS catalog"
          description={`${error} Check your connection and try again.`}
          actions={
            <button type="button" className="btn btn-primary" onClick={retry}>
              Try again
            </button>
          }
        />
      </div>
    );
  }

  if (!product) {
    return (
      <div className="page product-page">
        <EmptyState
          icon={<PackageX size={30} />}
          title="Product not found"
          description="Not in the current OCS snapshot."
          actions={
            <Link to="/" className="btn btn-primary">
              Search the catalog
            </Link>
          }
        />
      </div>
    );
  }

  const variant =
    product.variants.find((v) => v.title === selectedVariantTitle) ?? product.variants[0];
  const potency = potencySummary(product);
  const images = product.images.length ? product.images : [''];
  const mainImage = images[Math.min(imageIndex, images.length - 1)] ?? '';
  const isSaved = savedIds.has(product.id);
  const ocsUrl = `https://ocs.ca/products/${product.handle}`;

  const handleToggleSaved = (productIdToToggle: string) => {
    const outcome = toggleSaved(productIdToToggle);
    if (!outcome.ok) {
      toast(outcome.error, 'error');
      return;
    }
    toast(outcome.value ? 'Saved to your try list.' : 'Removed from your try list.', 'success');
  };

  const details: Array<{ label: string; value: string }> = [
    { label: 'THC', value: potency.thc || 'Not listed' },
    { label: 'CBD', value: potency.cbd || 'Not listed' },
    { label: 'Plant type', value: product.plantType || 'Not listed' },
    { label: 'Potency', value: product.potency || 'Not listed' },
    { label: 'Cannabinoid ratio', value: product.cannabinoidRatio || 'Not listed' },
    { label: 'Subcategory', value: [product.subcategory, product.subsubcategory].filter(Boolean).join(' · ') || product.type },
    { label: 'Licensed producer', value: product.licensedProducer || 'Not listed' },
    { label: 'Ontario grown', value: product.ontarioGrown ? 'Yes' : 'Not listed' },
  ];

  return (
    <div className="page product-page">
      <div className="breadcrumb-row">
        <Link to="/" className="back-link">
          <ArrowLeft size={16} aria-hidden="true" />
          Back to search
        </Link>
      </div>

      <div className="product-detail">
        <section className="detail-gallery" aria-label="Product images">
          <div className="detail-main-image">
            <ZoomableImage
              src={withWidth(mainImage, DISPLAY_IMAGE_WIDTH)}
              zoomSrc={withWidth(mainImage, ZOOM_IMAGE_WIDTH)}
              alt={`${product.title} by ${product.brand}`}
              eager
            />
            {product.images.length > 1 && (
              <div className="gallery-arrows">
                <button
                  type="button"
                  className="icon-btn gallery-arrow"
                  aria-label="Previous image"
                  onClick={() => setImageIndex((i) => (i - 1 + images.length) % images.length)}
                >
                  <ChevronLeft size={20} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="icon-btn gallery-arrow"
                  aria-label="Next image"
                  onClick={() => setImageIndex((i) => (i + 1) % images.length)}
                >
                  <ChevronLeft size={20} aria-hidden="true" className="flip-x" />
                </button>
              </div>
            )}
          </div>
          {product.images.length > 1 && (
            <div className="detail-thumbs" role="group" aria-label="Choose product image">
              {images.map((src, index) => (
                <button
                  key={`${src}-${index}`}
                  type="button"
                  className={`detail-thumb${index === imageIndex ? ' active' : ''}`}
                  aria-label={`Show image ${index + 1} of ${images.length}`}
                  aria-pressed={index === imageIndex}
                  onClick={() => setImageIndex(index)}
                >
                  <ProductImage src={withWidth(src, DISPLAY_IMAGE_WIDTH)} alt="" />
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="detail-info" aria-label="Product details">
          <div className="detail-badges">
            <span className="badge badge-type">{typeLabel(product.type)}</span>
            {product.subcategory && <span className="badge badge-soft">{product.subcategory}</span>}
          </div>

          <p className="eyebrow detail-brand">{product.brand || 'Unbranded'}</p>
          <h1>{product.title}</h1>
          <p className="detail-price">{formatPriceRange(product)}</p>

          {product.variants.length > 0 && (
            <div className="variant-block">
              <div className="variant-heading">
                <span>Size / option</span>
                {variant && <span className="variant-chosen">{variant.title}</span>}
              </div>
              <div className="variant-options" role="group" aria-label="Choose a variant">
                {product.variants.map((option, index) => (
                  <button
                    key={`${option.title}-${index}`}
                    type="button"
                    className={`variant-option${variant?.title === option.title ? ' active' : ''}`}
                    aria-pressed={variant?.title === option.title}
                    onClick={() => setSelectedVariantTitle(option.title)}
                  >
                    <span className="variant-title">{option.title}</span>
                    <span className="variant-price">{formatPrice(option.price)}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="detail-actions">
            <Link
              to={`/log/${product.id}${variant ? `?variant=${encodeURIComponent(variant.title)}` : ''}`}
              className="btn btn-primary btn-lg"
            >
              <PenLine size={18} aria-hidden="true" />
              {history.length > 0 ? 'Log it again' : 'Log this'}
            </Link>
            <button
              type="button"
              className={`btn btn-secondary btn-lg${isSaved ? ' is-saved' : ''}`}
              aria-pressed={isSaved}
              onClick={() => handleToggleSaved(product.id)}
            >
              <Bookmark size={18} fill={isSaved ? 'currentColor' : 'none'} aria-hidden="true" />
              {isSaved ? 'On your try list' : 'Save to try list'}
            </button>
          </div>

          <dl className="detail-facts">
            {details.map((item) => (
              <div key={item.label} className="fact-row">
                <dt>{item.label}</dt>
                <dd>{item.value}</dd>
              </div>
            ))}
          </dl>

          {product.terpenes.length > 0 && (
            <div className="terpene-block">
              <h2 className="section-label">Terpenes</h2>
              <div className="chip-row">
                {product.terpenes.map((terpene) => (
                  <span key={terpene} className="chip chip-static">
                    <Leaf size={13} aria-hidden="true" />
                    {terpene}
                  </span>
                ))}
              </div>
            </div>
          )}

          {product.description && (
            <div className="description-block">
              <h2 className="section-label">From OCS</h2>
              <p>{product.description}</p>
            </div>
          )}

          <a href={ocsUrl} target="_blank" rel="noreferrer" className="text-link">
            View this product on OCS.ca
            <ExternalLink size={16} aria-hidden="true" />
          </a>
        </section>
      </div>

      {history.length > 0 && (
        <section className="product-history" aria-label="Your entries for this product">
          <div className="section-heading-row">
            <div>
              <h2>Your entries</h2>
            </div>
            <Link to={`/log/${product.id}`} className="btn btn-secondary">
              <PenLine size={18} aria-hidden="true" />
              Log another
            </Link>
          </div>
          <div className="entry-list">
            {history.map((entry) => (
              <EntryListRow key={entry.id} entry={entry} />
            ))}
          </div>
        </section>
      )}

      {related.primary.length > 0 && (
        <section className="product-history related-products" aria-label="Similar products">
          <div className="section-heading-row">
            <div>
              <h2>Similar products</h2>
            </div>
          </div>
          <div className="product-grid related-grid">
            {related.primary.map((item) => (
              <ProductCard
                key={item.id}
                product={item}
                saved={savedIds.has(item.id)}
                onToggleSaved={() => handleToggleSaved(item.id)}
              />
            ))}
          </div>
        </section>
      )}

      {related.suggestions.length > 0 && (
        <section className="product-history related-products" aria-label="Suggestions from other brands">
          <div className="section-heading-row">
            <div>
              <h2>Worth a try</h2>
              <p className="section-sub">Different brands that share a flavour or terpene with this one.</p>
            </div>
          </div>
          <div className="product-grid related-grid related-suggestions">
            {related.suggestions.map((item) => (
              <ProductCard
                key={item.id}
                product={item}
                saved={savedIds.has(item.id)}
                onToggleSaved={() => handleToggleSaved(item.id)}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
