export interface SiteStats {
  visitors: number;
  documents: number;
  isGlobal: boolean;
}

const DEFAULT_VISITORS = 105;
const DEFAULT_DOCUMENTS = 225;

const STORAGE_VISITORS_KEY = 'docbuilder_stat_visitors';
const STORAGE_DOCUMENTS_KEY = 'docbuilder_stat_documents';
const SESSION_VISITOR_FLAG = 'docbuilder_visitor_counted';
const COUNTS_EVENT = 'docbuilder:counts-updated';

const COUNTER_API_URL = (import.meta.env.VITE_COUNTER_API_URL || '').replace(/\/$/, '');

function readLocalCount(key: string, fallback: number): number {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = parseInt(raw, 10);
    return Number.isFinite(parsed) && parsed >= fallback ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function writeLocalCounts(visitors: number, documents: number): void {
  try {
    localStorage.setItem(STORAGE_VISITORS_KEY, String(visitors));
    localStorage.setItem(STORAGE_DOCUMENTS_KEY, String(documents));
  } catch {}
}

function emitCounts(stats: SiteStats): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent<SiteStats>(COUNTS_EVENT, { detail: stats }));
  }
}

export function getLocalStats(): SiteStats {
  return {
    visitors: readLocalCount(STORAGE_VISITORS_KEY, DEFAULT_VISITORS),
    documents: readLocalCount(STORAGE_DOCUMENTS_KEY, DEFAULT_DOCUMENTS),
    isGlobal: Boolean(COUNTER_API_URL),
  };
}

export function subscribeToStats(callback: (stats: SiteStats) => void): () => void {
  const handler = (e: Event) => {
    const customEvent = e as CustomEvent<SiteStats>;
    if (customEvent.detail) {
      callback(customEvent.detail);
    }
  };
  window.addEventListener(COUNTS_EVENT, handler);
  return () => window.removeEventListener(COUNTS_EVENT, handler);
}

/**
 * Fetches current counts from the Cloudflare Worker if configured,
 * falling back cleanly to localStorage seeded at 105 / 225.
 */
export async function fetchStats(): Promise<SiteStats> {
  const local = getLocalStats();
  if (!COUNTER_API_URL) {
    return local;
  }

  try {
    const res = await fetch(`${COUNTER_API_URL}/stats`, { method: 'GET' });
    if (!res.ok) return local;
    const data = await res.json();
    const visitors = Math.max(DEFAULT_VISITORS, Number(data.visitors) || DEFAULT_VISITORS);
    const documents = Math.max(DEFAULT_DOCUMENTS, Number(data.documents) || DEFAULT_DOCUMENTS);
    writeLocalCounts(visitors, documents);
    const stats: SiteStats = { visitors, documents, isGlobal: true };
    emitCounts(stats);
    return stats;
  } catch {
    return { ...local, isGlobal: false };
  }
}

/**
 * Increments the visitor counter once per browser session.
 */
export async function incrementVisitor(): Promise<SiteStats> {
  let alreadyCounted = false;
  try {
    alreadyCounted = sessionStorage.getItem(SESSION_VISITOR_FLAG) === '1';
  } catch {}

  if (alreadyCounted) {
    return fetchStats();
  }

  try {
    sessionStorage.setItem(SESSION_VISITOR_FLAG, '1');
  } catch {}

  const currentLocal = getLocalStats();
  const nextLocalVisitors = currentLocal.visitors + 1;
  writeLocalCounts(nextLocalVisitors, currentLocal.documents);
  const optimistic: SiteStats = {
    visitors: nextLocalVisitors,
    documents: currentLocal.documents,
    isGlobal: Boolean(COUNTER_API_URL),
  };
  emitCounts(optimistic);

  if (!COUNTER_API_URL) {
    return optimistic;
  }

  try {
    const res = await fetch(`${COUNTER_API_URL}/hit/visitor`, { method: 'POST' });
    if (!res.ok) return optimistic;
    const data = await res.json();
    const visitors = Math.max(DEFAULT_VISITORS, Number(data.visitors) || nextLocalVisitors);
    const documents = Math.max(DEFAULT_DOCUMENTS, Number(data.documents) || currentLocal.documents);
    writeLocalCounts(visitors, documents);
    const synced: SiteStats = { visitors, documents, isGlobal: true };
    emitCounts(synced);
    return synced;
  } catch {
    return { ...optimistic, isGlobal: false };
  }
}

/**
 * Increments the total documents converted/merged/split/signed counter by 1.
 */
export async function incrementDocumentCount(): Promise<SiteStats> {
  const currentLocal = getLocalStats();
  const nextLocalDocs = currentLocal.documents + 1;
  writeLocalCounts(currentLocal.visitors, nextLocalDocs);
  const optimistic: SiteStats = {
    visitors: currentLocal.visitors,
    documents: nextLocalDocs,
    isGlobal: Boolean(COUNTER_API_URL),
  };
  emitCounts(optimistic);

  if (!COUNTER_API_URL) {
    return optimistic;
  }

  try {
    const res = await fetch(`${COUNTER_API_URL}/hit/document`, { method: 'POST' });
    if (!res.ok) return optimistic;
    const data = await res.json();
    const visitors = Math.max(DEFAULT_VISITORS, Number(data.visitors) || currentLocal.visitors);
    const documents = Math.max(DEFAULT_DOCUMENTS, Number(data.documents) || nextLocalDocs);
    writeLocalCounts(visitors, documents);
    const synced: SiteStats = { visitors, documents, isGlobal: true };
    emitCounts(synced);
    return synced;
  } catch {
    return { ...optimistic, isGlobal: false };
  }
}
