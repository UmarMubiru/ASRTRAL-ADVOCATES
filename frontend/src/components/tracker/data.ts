'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';

export const apiBase = 'http://127.0.0.1:8000/api';
export type Row = Record<string, unknown>;
export type Collection = { rows: Row[]; count: number; next: string | null };

export async function request(path: string, token: string, options?: RequestInit) {
  const response = await fetch(apiBase + path, {
    ...options,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...options?.headers },
  });
  if (!response.ok) throw new Error(`Request failed (${response.status})`);
  return response.status === 204 ? null : response.json();
}

export function collection(data: unknown): Collection {
  if (Array.isArray(data)) return { rows: data, count: data.length, next: null };
  if (data && typeof data === 'object' && 'results' in data) {
    const page = data as { results: Row[]; count: number; next?: string | null };
    return { rows: Array.isArray(page.results) ? page.results : [], count: page.count, next: page.next || null };
  }
  return { rows: [], count: 0, next: null };
}

export function useCollection(path: string, enabled = true) {
  const { token } = useAuth();
  const [result, setResult] = useState<{ key: string; data: Collection | null; error: boolean } | null>(null);
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion(v => v + 1), []);
  const key = JSON.stringify([path, token, version]);
  useEffect(() => {
    if (!token || !enabled) return;
    let current = true;
    request(path, token).then(data => {
      if (current) setResult({ key, data: collection(data), error: false });
    }).catch(() => {
      if (current) setResult({ key, data: null, error: true });
    });
    return () => { current = false; };
  }, [path, token, key, enabled]);
  return {
    data: enabled && result?.key === key ? result.data : null,
    error: enabled && result?.key === key ? result.error : false,
    reload,
  };
}
