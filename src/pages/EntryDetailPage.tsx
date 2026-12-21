import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CalendarDays,
  ExternalLink,
  FlaskConical,
  MessageSquareText,
  PenLine,
  RotateCcw,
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
import { ConfirmDialog } from '../components/ConfirmDialog';
import { EmptyState } from '../components/EmptyState';
import { EntryListRow } from '../components/EntryCards';
import { ZoomableImage } from '../components/ImageZoom';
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

  return (
    <div className="page entry-detail-page">
      <div className="breadcrumb-row">
        <Link to="/journal" className="back-link">
          <ArrowLeft size={16} aria-hidden="true" />
          Back to journal
        </Link>
      </div>

      <article className="entry-detail-card">
        <div className="entry-detail-media">
          <ZoomableImage src={entryImage(entry, 900)} alt={entry.productTitle} eager />
        </div>
        <div className="entry-detail-copy">
          <p className="eyebrow">{entry.productBrand || 'Unbranded'}</p>
          <h1>{entry.productTitle}</h1>
          <div className="entry-detail-meta">
            <span className="badge badge-type">{typeLabel(entry.productType)}</span>
            {entry.variantTitle && <span className="badge badge-soft">{entry.variantTitle}</span>}
            <span className="entry-date">
              <CalendarDays size={15} aria-hidden="true" />
              <time dateTime={entry.consumedOn} title={formatLongDate(entry.consumedOn)}>
                {formatLongDate(entry.consumedOn)}
              </time>
            </span>
          </div>

          <div className="entry-detail-rating">
            <span className="section-label">Rating</span>
            <div className="entry-rating-line">
              <StarRating value={entry.rating} size={34} label="Your rating" />
              <span className="entry-rating-number">
                {entry.rating > 0 ? `${entry.rating.toFixed(1).replace(/\.0$/, '')} / 5` : 'Unrated'}
              </span>
            </div>
          </div>

          <div className="detail-actions entry-detail-actions">
            <Link to={`/entries/${entry.id}/edit`} className="btn btn-primary btn-lg">
              <PenLine size={18} aria-hidden="true" />
              Edit entry
            </Link>
            {product && (
              <Link to={logAgainTo} className="btn btn-secondary btn-lg">
                <RotateCcw size={18} aria-hidden="true" />
                Log again
              </Link>
            )}
            <button
              type="button"
              className="btn btn-danger-ghost btn-lg"
              onClick={() => setConfirmingDelete(true)}
            >
              <Trash2 size={18} aria-hidden="true" />
              Delete
            </button>
          </div>

          {(entry.purchasedFrom || entry.dosage) && (
            <dl className="entry-extra-facts">
              {entry.purchasedFrom && (
                <div>
                  <dt>
                    <Store size={15} aria-hidden="true" />
                    Bought from
                  </dt>
                  <dd>{entry.purchasedFrom}</dd>
                </div>
              )}
              {entry.dosage && (
                <div>
                  <dt>
                    <FlaskConical size={15} aria-hidden="true" />
                    Dosage
                  </dt>
                  <dd>{entry.dosage}</dd>
                </div>
              )}
            </dl>
          )}

          {product && (
            <Link to={`/catalog/${product.id}`} className="text-link">
              View product in the OCS catalog
              <ExternalLink size={16} aria-hidden="true" />
            </Link>
          )}
        </div>
      </article>

      <section className="notes-card" aria-label="Your notes">
        <div className="notes-heading">
          <MessageSquareText size={19} aria-hidden="true" />
          <h2>Notes</h2>
        </div>
        {entry.comment.trim() ? (
          <p className="notes-text">{entry.comment}</p>
        ) : (
          <p className="muted-text">
            No notes.{' '}
            <Link to={`/entries/${entry.id}/edit`} className="text-link inline-link">
              Add one
            </Link>
          </p>
        )}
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
