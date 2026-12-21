import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CalendarDays,
  ChevronRight,
  ExternalLink,
  FlaskConical,
  MapPin,
  MessageSquareText,
  Package,
  PenLine,
  RotateCcw,
  Star,
  Store,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import { useCatalog } from '../hooks/useCatalog';
import { useStash } from '../hooks/useStash';
import { useToast } from '../hooks/toast';
import { getProductById, typeLabel } from '../lib/catalog';
import { deleteEntry } from '../lib/storage';
import { entryImage, formatEntryDate, formatLongDate } from '../lib/entries';
import {
  buildDealerIndex,
  isOnlineDealer,
  loadDealers,
  mapsUrlForDealer,
  matchDealerValue,
  type DealerIndexEntry,
} from '../lib/dealers';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { EmptyState } from '../components/EmptyState';
import { EntryListRow } from '../components/EntryCards';
import { ProductImage } from '../components/ProductImage';
import { StarRating } from '../components/StarRating';

export function EntryDetailPage() {
  const { entryId } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { entries } = useStash();
  const { catalog } = useCatalog();
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const entry = entries.find((e) => e.id === entryId) ?? null;
  const product = entry ? getProductById(catalog, entry.productId) : null;
  const purchasedFrom = entry?.purchasedFrom ?? '';
  const [dealerIndex, setDealerIndex] = useState<DealerIndexEntry[] | null>(null);

  useEffect(() => {
    if (!purchasedFrom) return;
    let alive = true;
    loadDealers()
      .then((list) => {
        if (alive) setDealerIndex(buildDealerIndex(list.stores));
      })
      .catch(() => {
        // Without the snapshot the location stays plain text.
        if (alive) setDealerIndex([]);
      });
    return () => {
      alive = false;
    };
  }, [purchasedFrom]);

  const mapsUrl = useMemo(() => {
    if (!dealerIndex || !purchasedFrom) return null;
    const dealer = matchDealerValue(dealerIndex, purchasedFrom);
    return dealer && !isOnlineDealer(dealer) ? mapsUrlForDealer(dealer) : null;
  }, [dealerIndex, purchasedFrom]);

  const otherEntries = useMemo(() => {
    if (!entry) return [];
    return entries
      .filter((e) => e.productId === entry.productId && e.id !== entry.id)
      .sort((a, b) => b.consumedOn.localeCompare(a.consumedOn) || b.createdAt.localeCompare(a.createdAt));
  }, [entries, entry]);

  if (!entry) {
    return (
      <div className="page entry-detail-page">
        <EmptyState
          icon={<TriangleAlert size={30} />}
          title="Entry not found"
          description="Deleted, or stored in another browser."
          actions={
            <Link to="/journal" className="btn btn-primary">
              Back to journal
            </Link>
          }
        />
      </div>
    );
  }

  const handleDelete = () => {
    const outcome = deleteEntry(entry.id);
    setConfirmingDelete(false);
    if (!outcome.ok) {
      toast(outcome.error, 'error');
      return;
    }
    toast('Entry deleted.', 'success');
    navigate('/', { replace: true });
  };

  const logAgainTo = `/log/${entry.productId}${entry.variantTitle ? `?variant=${encodeURIComponent(entry.variantTitle)}` : ''}`;

  const productCardContent = (
    <>
      <div className="review-product-thumb">
        <ProductImage src={entryImage(entry)} alt={entry.productTitle} eager />
      </div>
      <div className="review-product-copy">
        <p className="eyebrow">{entry.productBrand || 'Unbranded'}</p>
        <h1>{entry.productTitle}</h1>
        <div className="review-product-meta">
          <span className="badge badge-type">{typeLabel(entry.productType)}</span>
        </div>
      </div>
      {product && <ChevronRight className="review-product-chevron" size={20} aria-hidden="true" />}
    </>
  );

  return (
    <div className="page entry-detail-page">
      <div className="breadcrumb-row">
        <Link to="/journal" className="back-link">
          <ArrowLeft size={16} aria-hidden="true" />
          Back to journal
        </Link>
      </div>

      {product ? (
        <Link to={`/catalog/${product.id}`} className="review-product-card">
          {productCardContent}
        </Link>
      ) : (
        <div className="review-product-card is-static">{productCardContent}</div>
      )}

      <section className="review-card review-card-panel" aria-label="Rating and notes">
        <div className="review-rating">
          <h2 className="review-card-heading">
            <Star size={17} aria-hidden="true" />
            Your rating
          </h2>
          <div className="entry-rating-line">
            <StarRating value={entry.rating} size={40} label="Your rating" />
            <span className="entry-rating-number">
              {entry.rating !== null ? (
                <>
                  {entry.rating.toFixed(1).replace(/\.0$/, '')}
                  <small>/ 5</small>
                </>
              ) : (
                'Unrated'
              )}
            </span>
          </div>
        </div>

        <div className="review-notes-section">
          <h2 className="review-card-heading">
            <MessageSquareText size={17} aria-hidden="true" />
            Your notes
          </h2>
          {entry.comment.trim() ? (
            <p className="notes-text">{entry.comment}</p>
          ) : (
            <div className="review-empty-notes">
              <p>No notes for this one.</p>
              <Link to={`/entries/${entry.id}/edit`} className="review-add-note">
                <PenLine size={14} aria-hidden="true" />
                Add a note
              </Link>
            </div>
          )}
        </div>
      </section>

      <section className="review-card review-card-panel" aria-label="Entry details">
        <h2 className="review-card-heading">
          <Package size={17} aria-hidden="true" />
          Details
        </h2>
        <dl className="review-facts">
          <div className="review-fact">
            <dt>
              <CalendarDays size={14} aria-hidden="true" />
              Date
            </dt>
            <dd>
              <time dateTime={entry.consumedOn}>{formatLongDate(entry.consumedOn)}</time>
            </dd>
          </div>
          {entry.variantTitle && (
            <div className="review-fact">
              <dt>
                <Package size={14} aria-hidden="true" />
                Size / option
              </dt>
              <dd>{entry.variantTitle}</dd>
            </div>
          )}
          {entry.purchasedFrom && (
            <div className="review-fact">
              <dt>
                <Store size={14} aria-hidden="true" />
                Bought from
              </dt>
              <dd>
                {mapsUrl ? (
                  <a
                    className="review-map-link"
                    href={mapsUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <MapPin size={14} aria-hidden="true" />
                    {entry.purchasedFrom}
                    <ExternalLink size={12} aria-hidden="true" />
                  </a>
                ) : (
                  entry.purchasedFrom
                )}
              </dd>
            </div>
          )}
          {entry.dosage && (
            <div className="review-fact">
              <dt>
                <FlaskConical size={14} aria-hidden="true" />
                Dosage
              </dt>
              <dd>{entry.dosage}</dd>
            </div>
          )}
        </dl>
      </section>

      <section className="review-card review-actions-card" aria-label="Entry actions">
        <div className="entry-detail-actions">
          <Link to={`/entries/${entry.id}/edit`} className="btn btn-primary">
            <PenLine size={17} aria-hidden="true" />
            Edit entry
          </Link>
          {product && (
            <Link to={logAgainTo} className="btn btn-secondary">
              <RotateCcw size={17} aria-hidden="true" />
              Log again
            </Link>
          )}
          <button
            type="button"
            className="btn btn-danger-ghost"
            onClick={() => setConfirmingDelete(true)}
          >
            <Trash2 size={17} aria-hidden="true" />
            Delete
          </button>
        </div>
      </section>

      {otherEntries.length > 0 && (
        <section className="related-entries" aria-label="Other entries for this product">
          <div className="section-heading-row">
            <div>
              <h2>Other entries</h2>
            </div>
          </div>
          <div className="entry-list">
            {otherEntries.map((other) => (
              <EntryListRow key={other.id} entry={other} />
            ))}
          </div>
        </section>
      )}

      <ConfirmDialog
        open={confirmingDelete}
        title="Delete this entry?"
        message={`“${entry.productTitle}” from ${formatEntryDate(entry.consumedOn)} will be removed from your journal. This can’t be undone.`}
        confirmLabel="Delete entry"
        cancelLabel="Keep it"
        danger
        onConfirm={handleDelete}
        onCancel={() => setConfirmingDelete(false)}
      />
    </div>
  );
}
