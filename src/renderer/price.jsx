import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import './price.css';

const DEFAULT_PRICE_HOTKEY = 'Alt+E';

function formatPrice(value) {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return '—';
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(amount);
}

function formatIndexed(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function PriceApp() {
  const [item, setItem] = useState(null);
  const [enabled, setEnabled] = useState({});
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [hotkey, setHotkey] = useState(DEFAULT_PRICE_HOTKEY);
  const [pinned, setPinned] = useState(true);
  const requestId = useRef(0);

  useEffect(() => {
    window.wikiApi
      ?.getSettings?.()
      .then((settings) => {
        if (settings?.priceHotkey) setHotkey(settings.priceHotkey);
        if (typeof settings?.pricePinned === 'boolean') setPinned(settings.pricePinned);
      })
      .catch(() => {});
  }, []);

  const runSearch = useCallback(async (currentItem, enabledIds) => {
    if (!currentItem) return;
    const currentId = ++requestId.current;
    setLoading(true);
    setError('');
    try {
      const response = await window.wikiApi.priceSearch({
        item: currentItem,
        enabledIds,
      });
      if (currentId !== requestId.current) return;
      if (!response?.ok) {
        setResult(null);
        setError(response?.error ?? 'Price check failed.');
      } else {
        setResult(response);
      }
    } catch (err) {
      if (currentId !== requestId.current) return;
      setResult(null);
      setError(err?.message ?? String(err));
    } finally {
      if (currentId === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const offItem = window.wikiApi?.onPriceItem?.((nextItem) => {
      requestId.current += 1;
      setItem(nextItem);
      setResult(null);
      setError('');
      setLoading(false);
      const initial = Object.fromEntries((nextItem.mods ?? []).map((mod) => [mod.id, true]));
      setEnabled(initial);
      runSearch(nextItem, Object.keys(initial));
    });
    const offError = window.wikiApi?.onPriceError?.((message) => {
      requestId.current += 1;
      setError(message ?? 'Price check failed.');
      setLoading(false);
    });
    return () => {
      offItem?.();
      offError?.();
    };
  }, [runSearch]);

  const toggleMod = useCallback(
    (id) => {
      if (!item) return;
      const next = { ...enabled, [id]: !enabled[id] };
      setEnabled(next);
      const ids = (item.mods ?? []).filter((mod) => next[mod.id]).map((mod) => mod.id);
      runSearch(item, ids);
    },
    [enabled, item, runSearch],
  );

  const togglePinned = useCallback(async () => {
    const next = !pinned;
    try {
      const response = await window.wikiApi.priceSetPinned(next);
      if (response?.ok) setPinned(Boolean(response.pricePinned));
    } catch {
      // Keep the local state if the setting cannot be saved.
    }
  }, [pinned]);

  const openTrade = useCallback(async () => {
    if (!result?.searchId) return;
    try {
      const opened = await window.wikiApi.priceOpenTrade({
        league: result.league,
        searchId: result.searchId,
      });
      if (!opened) setError('Could not open the trade page for this search.');
    } catch (err) {
      setError(err?.message ?? String(err));
    }
  }, [result]);

  const selectedIds = useMemo(
    () => (item?.mods ?? []).filter((mod) => enabled[mod.id]).map((mod) => mod.id),
    [enabled, item],
  );
  const cheapest = result?.listings?.find((listing) => listing.amount != null) ?? null;
  const totalMods = item?.mods?.length ?? 0;

  return (
    <div className="price-shell">
      <div className="price-header">
        <span className="price-title">Price Check · PoE 2</span>
        <span className="price-shortcut">{hotkey}</span>
        <button
          className={`price-pin ${pinned ? 'active' : ''}`}
          onClick={togglePinned}
          title={pinned ? 'Unpin window' : 'Keep window on top'}
        >
          {pinned ? 'Pinned' : 'Pin'}
        </button>
        <button
          className="price-close"
          onClick={() => window.wikiApi.priceHide()}
          title="Hide"
        >
          ×
        </button>
      </div>

      {!item && !error && (
        <div className="price-empty">
          Hover an item in the English PoE 2 client and press <code>{hotkey}</code>.
          <br />
          Prices come from live Trade API listings.
        </div>
      )}

      {error && <div className="price-error">{error}</div>}

      {item && (
        <div className="price-body">
          <div className="price-item">
            <div className="price-item-main">
              <div className="price-item-name">{item.name || item.baseType || 'Unknown item'}</div>
              <div className="price-item-sub">
                {item.baseType && item.baseType !== item.name ? `${item.baseType} · ` : ''}
                {item.rarity}
                {item.ilvl ? ` · i${item.ilvl}` : ''}
                {item.corrupted ? ' · Corrupted' : ''}
                {item.unidentified ? ' · Unidentified' : ''}
              </div>
            </div>
            {loading && <span className="price-loading">Loading…</span>}
          </div>

          <div className="price-summary">
            <div className="price-summary-block">
              <span className="price-label">Cheapest listing</span>
              {cheapest ? (
                <>
                  <strong>
                    {formatPrice(cheapest.amount)} {cheapest.currency}
                  </strong>
                  <small>
                    {result?.total ?? 0} results · {result?.league ?? ''}
                  </small>
                </>
              ) : (
                <span className="price-muted">
                  {loading ? 'Searching…' : 'No listings'}
                </span>
              )}
            </div>
            <div className="price-summary-block">
              <span className="price-label">Query</span>
              <strong>{selectedIds.length}/{totalMods} mods</strong>
              <small>
                {result?.query?.type ? `Type: ${result.query.type}` : 'No base type filter'}
              </small>
            </div>
          </div>

          <div className="price-mods">
            <div className="price-section-head">
              <span>Modifiers</span>
              <small>Uncheck a mod to relax the search</small>
            </div>
            <div className="price-mod-list">
              {totalMods ? (
                item.mods.map((mod) => (
                  <label className="price-mod" key={mod.id}>
                    <input
                      type="checkbox"
                      checked={Boolean(enabled[mod.id])}
                      onChange={() => toggleMod(mod.id)}
                    />
                    <span>{mod.text}</span>
                    <em>{formatPrice(mod.min)}</em>
                  </label>
                ))
              ) : (
                <div className="price-muted">No modifiers parsed</div>
              )}
            </div>
          </div>

          <div className="price-listings">
            <div className="price-section-head">
              <span>Listings</span>
              <button
                className="price-trade"
                onClick={openTrade}
                disabled={!result?.searchId}
                title="Open the trade site with this query and its results"
              >
                Open Trade ↗
              </button>
            </div>
            <div className="price-listing-list">
              {result?.listings?.length ? (
                result.listings.map((listing, index) => (
                  <div
                    className="price-listing"
                    key={listing.id || `${listing.seller}-${listing.amount}-${index}`}
                  >
                    <span className="price-listing-cost">
                      {formatPrice(listing.amount)} {listing.currency}
                    </span>
                    <span className="price-listing-name">
                      {listing.name || listing.baseType || 'Item'}
                      {listing.ilvl ? ` · i${listing.ilvl}` : ''}
                    </span>
                    <span className="price-listing-seller">
                      {listing.seller}
                      {listing.online ? ' ●' : ''}
                      {formatIndexed(listing.indexed) ? ` · ${formatIndexed(listing.indexed)}` : ''}
                    </span>
                  </div>
                ))
              ) : (
                <div className="price-muted">
                  {loading
                    ? 'Loading listings…'
                    : 'No listings found for the selected modifiers.'}
                </div>
              )}
            </div>
          </div>

          <div className="price-footnote">
            Live listings from the official PoE 2 Trade API. English client only.
          </div>
        </div>
      )}
    </div>
  );
}

createRoot(document.getElementById('root')).render(<PriceApp />);
