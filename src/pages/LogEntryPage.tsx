import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  CalendarDays,
  FlaskConical,
  MessageSquareText,
  PenLine,
  Save,
  Store,
  TriangleAlert,
} from 'lucide-react';
import { useCatalog } from '../hooks/useCatalog';
import { useStash } from '../hooks/useStash';
import { useToast } from '../hooks/toast';
import { DISPLAY_IMAGE_WIDTH, formatPrice, getProductById, typeLabel, withWidth } from '../lib/catalog';
import { todayIso } from '../lib/entries';
import {
  MAX_COMMENT_LENGTH,
  MAX_DOSAGE_LENGTH,
  MAX_PURCHASED_FROM_LENGTH,
  addEntry,
  isIsoDate,
  updateEntry,
} from '../lib/storage';
import type { ConsumptionEntry, Product } from '../types';
import { DealerAutocomplete } from '../components/DealerAutocomplete';
import { EmptyState } from '../components/EmptyState';
import { ProductImage } from '../components/ProductImage';
import { StarRating } from '../components/StarRating';

type LogFormProps = {
  mode: 'new' | 'edit';
  entry: ConsumptionEntry | null;
  product: Product | null;
  initialVariant: string;
};

const COMMENT_MAX_HEIGHT = 168;
const COMMENT_MIN_HEIGHT = 54;

function LogForm({ mode, entry, product, initialVariant }: LogFormProps) {
  const navigate = useNavigate();
  const toast = useToast();
  const today = todayIso();

  const [rating, setRating] = useState<number | null>(entry?.rating ?? null);
  const [comment, setComment] = useState(entry?.comment ?? '');
  const [consumedOn, setConsumedOn] = useState(entry?.consumedOn ?? today);
  const [variantTitle, setVariantTitle] = useState(entry?.variantTitle ?? initialVariant);
  const [purchasedFrom, setPurchasedFrom] = useState(entry?.purchasedFrom ?? '');
  const [dosage, setDosage] = useState(entry?.dosage ?? '');
  const [dateError, setDateError] = useState('');
  const commentRef = useRef<HTMLTextAreaElement>(null);

  const resizeComment = useCallback(() => {
    const element = commentRef.current;
    if (!element) return;
    element.style.height = 'auto';
    const natural = element.scrollHeight;
    element.style.height = `${Math.min(Math.max(natural, COMMENT_MIN_HEIGHT), COMMENT_MAX_HEIGHT)}px`;
    element.style.overflowY = natural > COMMENT_MAX_HEIGHT ? 'auto' : 'hidden';
  }, []);

  useLayoutEffect(() => {
    resizeComment();
  }, [comment, resizeComment]);

  const defaultVariant =
    product?.variants.find((v) => v.available) ?? product?.variants[0] ?? null;
  const effectiveVariant = variantTitle || defaultVariant?.title || '';
  const chosenVariant = product?.variants.find((v) => v.title === effectiveVariant) ?? defaultVariant;

  const displayTitle = product?.title ?? entry?.productTitle ?? 'Unknown product';
  const displayBrand = product?.brand ?? entry?.productBrand ?? '';
  const displayType = product?.type ?? entry?.productType ?? '';
  const displayImage = product?.images[0] ?? entry?.productImage ?? '';
  const cancelTo = mode === 'edit' && entry ? `/entries/${entry.id}` : product ? `/catalog/${product.id}` : '/';
  const showCharCount = comment.length >= MAX_COMMENT_LENGTH * 0.9;

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (rating === null) return;
    if (!isIsoDate(consumedOn)) {
      setDateError('Pick a valid date.');
      return;
    }
    if (consumedOn > today) {
      setDateError('You can’t log a session in the future.');
      return;
    }
    setDateError('');
    const cleanComment = comment.trim();
    const cleanPurchasedFrom = purchasedFrom.trim();
    const cleanDosage = dosage.trim();

    if (mode === 'edit' && entry) {
      const outcome = updateEntry(entry.id, {
        rating,
        comment: cleanComment,
        consumedOn,
        variantTitle: effectiveVariant,
        purchasedFrom: cleanPurchasedFrom,
        dosage: cleanDosage,
      });
      if (!outcome.ok) {
        toast(outcome.error, 'error');
        return;
      }
      toast('Entry updated.', 'success');
      navigate(`/entries/${entry.id}`, { replace: true });
      return;
    }

    if (!product) {
      toast('This product is no longer in the catalog snapshot.', 'error');
      return;
    }

    const outcome = addEntry({
      productId: product.id,
      productHandle: product.handle,
      productTitle: product.title,
      productBrand: product.brand,
      productType: product.type,
      productImage: product.images[0] ?? '',
      variantTitle: effectiveVariant,
      rating,
      comment: cleanComment,
      purchasedFrom: cleanPurchasedFrom,
      dosage: cleanDosage,
      consumedOn,
    });
    if (!outcome.ok) {
      toast(outcome.error, 'error');
      return;
    }
    toast('Saved to your journal.', 'success');
    navigate(`/entries/${outcome.value.id}`, { replace: true });
  };

  return (
    <div className="page log-page">
      <header className="log-topbar">
        <Link to={cancelTo} className="back-link">
          <ArrowLeft size={16} aria-hidden="true" />
          {mode === 'edit' ? 'Back to entry' : 'Back to product'}
        </Link>
        <h1>{mode === 'edit' ? 'Edit entry' : 'Log entry'}</h1>
      </header>

      <form className="log-form" onSubmit={handleSubmit} noValidate>
        <section className="log-product-card" aria-label="Product being logged">
          <div className="log-product-thumb">
            <ProductImage
              src={withWidth(displayImage, DISPLAY_IMAGE_WIDTH)}
              alt={displayTitle}
              eager
            />
          </div>
          <div className="log-product-copy">
            <p className="eyebrow">{displayBrand || 'Unbranded'}</p>
            <h2>{displayTitle}</h2>
            <p className="log-product-meta">
              {typeLabel(displayType)}
              {chosenVariant ? ` · ${chosenVariant.title} · ${formatPrice(chosenVariant.price)}` : effectiveVariant ? ` · ${effectiveVariant}` : ''}
            </p>
          </div>
        </section>

        <section className="form-card rating-card">
          <div className="form-label-row">
            <span className="form-label" id="rating-label">
              Rating
            </span>
            {rating !== null && (
              <button type="button" className="text-btn" onClick={() => setRating(null)}>
                Clear rating
              </button>
            )}
          </div>
          <div id="rating-control" aria-labelledby="rating-label">
            <StarRating value={rating} onChange={setRating} size={34} label="Your rating" />
          </div>
        </section>

        <section className="form-card log-notes-card">
          <label htmlFor="comment" className="form-label">
            <MessageSquareText size={15} aria-hidden="true" />
            Notes
          </label>
          <textarea
            ref={commentRef}
            id="comment"
            className="comment-box"
            value={comment}
            onChange={(event) => setComment(event.target.value)}
            maxLength={MAX_COMMENT_LENGTH}
            rows={2}
            placeholder="Taste, effect, would you buy it again?"
          />
          {showCharCount && (
            <div className="comment-footer">
              <span className="char-count">
                {comment.length} / {MAX_COMMENT_LENGTH}
              </span>
            </div>
          )}
        </section>

        <section className="form-card form-card-row" aria-label="Size and dosage">
          <div className="field-group">
            <label htmlFor="variant" className="form-label">
              <PenLine size={15} aria-hidden="true" />
              Size / option
            </label>
            {product && product.variants.length > 1 ? (
              <select
                id="variant"
                className="text-input"
                value={effectiveVariant}
                onChange={(event) => setVariantTitle(event.target.value)}
              >
                {product.variants.map((option, index) => (
                  <option key={`${option.title}-${index}`} value={option.title}>
                    {option.title} — {formatPrice(option.price)}
                    {option.available ? '' : ' (out of stock)'}
                  </option>
                ))}
              </select>
            ) : (
              <input
                id="variant"
                type="text"
                className="text-input"
                value={effectiveVariant}
                onChange={(event) => setVariantTitle(event.target.value)}
                placeholder="e.g. 3.5g, 10-pack"
              />
            )}
          </div>

          <div className="field-group">
            <label htmlFor="dosage" className="form-label">
              <FlaskConical size={15} aria-hidden="true" />
              Dosage
            </label>
            <input
              id="dosage"
              type="text"
              className="text-input"
              value={dosage}
              maxLength={MAX_DOSAGE_LENGTH}
              onChange={(event) => setDosage(event.target.value)}
              placeholder="e.g. 10 mg, 0.3 g"
              autoComplete="off"
            />
          </div>
        </section>

        <div className="form-card field-group">
          <label htmlFor="purchased-from" className="form-label">
            <Store size={15} aria-hidden="true" />
            Bought from
          </label>
          <DealerAutocomplete
            id="purchased-from"
            value={purchasedFrom}
            onChange={setPurchasedFrom}
            maxLength={MAX_PURCHASED_FROM_LENGTH}
            placeholder="Start typing a store, or enter your own"
          />
        </div>

        <div className="form-card field-group date-field">
          <label htmlFor="consumed-on" className="form-label">
            <CalendarDays size={15} aria-hidden="true" />
            Date
          </label>
          <input
            id="consumed-on"
            type="date"
            className="text-input"
            value={consumedOn}
            max={today}
            onChange={(event) => setConsumedOn(event.target.value)}
            aria-invalid={dateError ? true : undefined}
            aria-describedby={dateError ? 'date-error' : undefined}
          />
          {dateError && (
            <p id="date-error" className="field-error" role="alert">
              {dateError}
            </p>
          )}
        </div>

        <div className="form-actions">
          <Link to={cancelTo} className="btn btn-secondary btn-lg">
            Cancel
          </Link>
          <button type="submit" className="btn btn-primary btn-lg" disabled={rating === null}>
            <Save size={18} aria-hidden="true" />
            {mode === 'edit' ? 'Save changes' : 'Save to journal'}
          </button>
        </div>
      </form>
    </div>
  );
}

export function LogEntryPage({ mode }: { mode: 'new' | 'edit' }) {
  const { productId, entryId } = useParams();
  const [searchParams] = useSearchParams();
  const { catalog, loading, error, retry } = useCatalog();
  const { entries } = useStash();

  const entry = useMemo(
    () => (mode === 'edit' ? entries.find((e) => e.id === entryId) ?? null : null),
    [mode, entries, entryId],
  );

  if (mode === 'edit') {
    if (!entry) {
      return (
        <div className="page log-page">
          <EmptyState
            icon={<TriangleAlert size={30} />}
            title="Entry not found"
            description="This journal entry may have been deleted, or it lives in a different browser profile."
            actions={
              <Link to="/" className="btn btn-primary">
                Back to your journal
              </Link>
            }
          />
        </div>
      );
    }
    const product = getProductById(catalog, entry.productId);
    return (
      <LogForm
        key={entry.id}
        mode="edit"
        entry={entry}
        product={product}
        initialVariant={entry.variantTitle}
      />
    );
  }

  if (loading && !catalog) {
    return (
      <div className="page log-page">
        <div className="log-skeleton">
          <div className="skeleton skeleton-line short" />
          <div className="skeleton skeleton-line title" />
          <div className="skeleton skeleton-block" />
          <div className="skeleton skeleton-block tall" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="page log-page">
        <EmptyState
          icon={<TriangleAlert size={30} />}
          title="Couldn’t load the OCS catalog"
          description={error}
          actions={
            <button type="button" className="btn btn-primary" onClick={retry}>
              Try again
            </button>
          }
        />
      </div>
    );
  }

  const product = getProductById(catalog, productId);
  if (!product) {
    return (
      <div className="page log-page">
        <EmptyState
          icon={<TriangleAlert size={30} />}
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

  return (
    <LogForm
      key={product.id}
      mode="new"
      entry={null}
      product={product}
      initialVariant={searchParams.get('variant') ?? ''}
    />
  );
}
