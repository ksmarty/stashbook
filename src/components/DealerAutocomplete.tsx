import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Clock, ExternalLink, MapPin } from 'lucide-react';
import {
  buildDealerIndex,
  foldDealerText,
  isOnlineDealer,
  loadDealers,
  mapsUrlForDealer,
  readRecentDealers,
  rememberDealer,
  searchDealers,
  type DealerIndexEntry,
} from '../lib/dealers';

type DealerAutocompleteProps = {
  id: string;
  value: string;
  onChange: (value: string) => void;
  maxLength: number;
  placeholder?: string;
};

const MAX_SUGGESTIONS = 8;

export function DealerAutocomplete({
  id,
  value,
  onChange,
  maxLength,
  placeholder,
}: DealerAutocompleteProps) {
  const [index, setIndex] = useState<DealerIndexEntry[] | null>(null);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [recent, setRecent] = useState<string[]>(() => readRecentDealers());
  const listboxId = `${id}-dealer-listbox`;
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    let alive = true;
    loadDealers()
      .then((list) => {
        if (alive) setIndex(buildDealerIndex(list.stores));
      })
      .catch(() => {
        // The field still accepts free text when the snapshot is missing.
        if (alive) setIndex([]);
      });
    return () => {
      alive = false;
    };
  }, []);

  const recentKeys = useMemo(() => new Set(recent.map(foldDealerText)), [recent]);

  const matches = useMemo(() => {
    if (!index) return [];
    const seen = new Set<string>();
    const unique: DealerIndexEntry[] = [];
    for (const entry of searchDealers(index, value, MAX_SUGGESTIONS * 3, recent)) {
      if (seen.has(entry.value)) continue;
      seen.add(entry.value);
      unique.push(entry);
      if (unique.length >= MAX_SUGGESTIONS) break;
    }
    return unique;
  }, [index, value, recent]);

  const currentDealer = useMemo(() => {
    if (!index || !value.trim()) return null;
    const key = foldDealerText(value);
    return index.find((entry) => foldDealerText(entry.value) === key) ?? null;
  }, [index, value]);

  useEffect(() => {
    if (activeIndex >= 0) optionRefs.current[activeIndex]?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  const close = () => {
    setOpen(false);
    setActiveIndex(-1);
  };

  const choose = (entry: DealerIndexEntry) => {
    setRecent(rememberDealer(entry.value));
    onChange(entry.value);
    close();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setOpen(true);
      setActiveIndex((current) =>
        matches.length === 0 ? -1 : current < 0 || current >= matches.length - 1 ? 0 : current + 1,
      );
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setOpen(true);
      setActiveIndex((current) =>
        matches.length === 0 ? -1 : current <= 0 ? matches.length - 1 : current - 1,
      );
    } else if (event.key === 'Enter' && open && activeIndex >= 0) {
      const picked = matches[activeIndex];
      if (picked) {
        event.preventDefault();
        choose(picked);
      }
    } else if (event.key === 'Escape' && open) {
      event.preventDefault();
      close();
    } else if (event.key === 'Tab') {
      close();
    }
  };

  const menuOpen = open && (index === null || matches.length > 0 || value.trim().length > 0);
  const showCurrentMap = currentDealer !== null && !isOnlineDealer(currentDealer);

  return (
    <div
      className="dealer-field"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) close();
      }}
    >
      <input
        id={id}
        type="text"
        className="text-input"
        value={value}
        maxLength={maxLength}
        onChange={(event) => {
          onChange(event.target.value);
          setOpen(true);
          setActiveIndex(-1);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="words"
        spellCheck={false}
        enterKeyHint="done"
        role="combobox"
        aria-expanded={menuOpen}
        aria-controls={listboxId}
        aria-autocomplete="list"
        aria-activedescendant={
          menuOpen && activeIndex >= 0 && matches[activeIndex]
            ? `${id}-dealer-option-${activeIndex}`
            : undefined
        }
      />
      {showCurrentMap && currentDealer && (
        <a
          className="dealer-current-map"
          href={mapsUrlForDealer(currentDealer)}
          target="_blank"
          rel="noreferrer"
        >
          <MapPin size={13} aria-hidden="true" />
          Open in Google Maps
          <ExternalLink size={12} aria-hidden="true" />
        </a>
      )}
      {menuOpen && (
        <div className="dealer-menu">
          {index === null ? (
            <p className="dealer-status">Loading OCS stores…</p>
          ) : matches.length > 0 ? (
            <ul id={listboxId} role="listbox" className="dealer-list" aria-label="OCS store suggestions">
              {matches.map((entry, index_) => {
                const isRecent = recentKeys.has(foldDealerText(entry.value));
                const canMap = !isOnlineDealer(entry);
                return (
                  <li key={entry.value} role="presentation" className="dealer-option-row">
                    <button
                      ref={(node) => {
                        optionRefs.current[index_] = node;
                      }}
                      type="button"
                      id={`${id}-dealer-option-${index_}`}
                      role="option"
                      aria-selected={index_ === activeIndex}
                      className={`dealer-option${index_ === activeIndex ? ' is-active' : ''}`}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => choose(entry)}
                    >
                      <span className="dealer-option-icon" aria-hidden="true">
                        <MapPin size={15} />
                      </span>
                      <span className="dealer-option-copy">
                        <span className="dealer-option-name">
                          {entry.name}
                          {isRecent && (
                            <span className="dealer-recent">
                              <Clock size={10} aria-hidden="true" />
                              Recent
                            </span>
                          )}
                        </span>
                        <span className="dealer-option-meta">
                          {entry.city}
                          {entry.address ? ` · ${entry.address}` : ''}
                        </span>
                      </span>
                    </button>
                    {canMap && (
                      <a
                        className="dealer-option-map"
                        href={mapsUrlForDealer(entry)}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`Open ${entry.name} in Google Maps`}
                        title={`Open ${entry.name} in Google Maps`}
                        onMouseDown={(event) => event.preventDefault()}
                      >
                        <ExternalLink size={15} aria-hidden="true" />
                      </a>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <div id={listboxId} role="listbox" aria-label="OCS store suggestions">
              <p className="dealer-status">No OCS store matches — your text is kept as typed.</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
