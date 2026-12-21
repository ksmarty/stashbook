import { Link } from 'react-router-dom';
import { ChevronRight, MessageSquare, Star } from 'lucide-react';
import type { ConsumptionEntry } from '../types';
import { entryImage, formatEntryDate, formatRating } from '../lib/entries';
import { ProductImage } from './ProductImage';
import { StarRating } from './StarRating';

function commentPreview(comment: string, max = 140): string {
  const clean = comment.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1).trimEnd()}…`;
}

function entryMeta(entry: ConsumptionEntry): string {
  return [formatEntryDate(entry.consumedOn), entry.variantTitle, entry.productType].filter(Boolean).join(' · ');
}

export function EntryListRow({ entry }: { entry: ConsumptionEntry }) {
  return (
    <Link to={`/entries/${entry.id}`} className="entry-row">
      <div className="entry-row-thumb">
        <ProductImage src={entryImage(entry)} alt={entry.productTitle} />
      </div>
      <div className="entry-row-main">
        <p className="eyebrow">{entry.productBrand || 'Unbranded'}</p>
        <h3>{entry.productTitle}</h3>
        <p className="entry-meta">{entryMeta(entry)}</p>
        {entry.comment.trim() && <p className="entry-comment">{commentPreview(entry.comment)}</p>}
      </div>
      <div className="entry-row-side">
        <StarRating
          value={entry.rating}
          size={17}
          label="Your rating"
          showValue={entry.rating !== null}
        />
        {entry.comment.trim() && (
          <span className="comment-flag" aria-label="Has a comment">
            <MessageSquare size={13} aria-hidden="true" />
          </span>
        )}
        <ChevronRight size={18} className="entry-chevron" aria-hidden="true" />
      </div>
    </Link>
  );
}

export function EntryGalleryCard({ entry }: { entry: ConsumptionEntry }) {
  const hasComment = entry.comment.trim().length > 0;
  const isRated = entry.rating !== null;
  return (
    <Link to={`/entries/${entry.id}`} className="entry-card">
      <div className="entry-card-media">
        <ProductImage src={entryImage(entry)} alt={entry.productTitle} />
        <span className={`rating-pill ${isRated ? 'rated' : ''}`}>
          <Star size={13} fill={isRated ? 'currentColor' : 'none'} aria-hidden="true" />
          {entry.rating === null ? 'New' : formatRating(entry.rating).replace(' / 5', '')}
        </span>
      </div>
      <div className="entry-card-body">
        <p className="eyebrow">{entry.productBrand || 'Unbranded'}</p>
        <h3>{entry.productTitle}</h3>
        <p className="entry-meta">{entryMeta(entry)}</p>
        <StarRating value={entry.rating} size={17} label="Your rating" />
        {hasComment && <p className="entry-comment">{commentPreview(entry.comment, 110)}</p>}
      </div>
    </Link>
  );
}
