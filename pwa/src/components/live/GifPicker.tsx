import { useEffect, useRef, useState } from 'react';
import { searchGifs, type LiveGif } from '../../lib/liveActivity';

const DEBOUNCE_MS = 350;

/**
 * Recherche de GIF (API KLIPY via l'Edge Function `gif-search`) : tendances tant que le champ
 * est vide, puis résultats de la recherche ; « Plus de GIF » charge la page suivante.
 * KLIPY impose « Search KLIPY » comme texte indicatif du champ.
 */
export default function GifPicker({
  clubId,
  onPick,
}: {
  clubId: string;
  onPick: (gif: LiveGif) => void;
}) {
  const [query, setQuery] = useState('');
  const [gifs, setGifs] = useState<LiveGif[]>([]);
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  // Seule la dernière recherche lancée met à jour la grille.
  const latest = useRef(0);
  async function load(q: string, next: number) {
    const ticket = ++latest.current;
    setLoading(true);
    setError('');
    try {
      const result = await searchGifs(clubId, q, next);
      if (ticket !== latest.current) return;
      setGifs((current) => (next === 1 ? result.gifs : [...current, ...result.gifs]));
      setPage(next);
      setHasNext(result.has_next);
    } catch (e) {
      if (ticket !== latest.current) return;
      setError(e instanceof Error ? e.message : 'Recherche de GIF indisponible.');
    } finally {
      if (ticket === latest.current) setLoading(false);
    }
  }
  useEffect(() => {
    const timer = setTimeout(() => void load(query.trim(), 1), query ? DEBOUNCE_MS : 0);
    return () => clearTimeout(timer);
    // `load` ne lit que l'état courant et le club.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, clubId]);
  return (
    <div className="gif-picker">
      <input
        type="search"
        className="gif-search"
        aria-label="Rechercher un GIF"
        placeholder="Search KLIPY"
        enterKeyHint="search"
        maxLength={80}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {error && (
        <p role="alert" className="live-error">
          {error}
        </p>
      )}
      {!loading && !error && gifs.length === 0 && (
        <p className="gif-empty">Aucun GIF trouvé.</p>
      )}
      <div className="gif-grid" aria-busy={loading}>
        {gifs.map((gif) => (
          <button
            key={gif.slug}
            type="button"
            aria-label={gif.title || 'GIF'}
            onClick={() => onPick(gif)}
          >
            <img
              src={gif.preview.url}
              alt=""
              loading="lazy"
              width={gif.preview.width}
              height={gif.preview.height}
            />
          </button>
        ))}
      </div>
      {loading && <p role="status" className="gif-empty">Chargement…</p>}
      {hasNext && !loading && (
        <button
          type="button"
          className="history-button"
          onClick={() => void load(query.trim(), page + 1)}
        >
          Plus de GIF
        </button>
      )}
      <p className="gif-credit">Propulsé par KLIPY</p>
    </div>
  );
}
