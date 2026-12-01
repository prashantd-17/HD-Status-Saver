import { Injectable } from '@angular/core';

/**
 * Thin, defensive wrapper around Web Storage.
 * Private browsing, embedded WebViews and Capacitor all behave differently, so every
 * read/write is guarded — preferences must never break the app.
 */
@Injectable({ providedIn: 'root' })
export class StorageService {
  private get store(): Storage | null {
    try {
      return typeof window !== 'undefined' ? window.localStorage : null;
    } catch {
      return null;
    }
  }

  read(key: string): string | null {
    try {
      return this.store?.getItem(key) ?? null;
    } catch {
      return null;
    }
  }

  write(key: string, value: string): void {
    try {
      this.store?.setItem(key, value);
    } catch {
      /* storage full or blocked — preferences stay in memory for this session */
    }
  }

  readJson<T>(key: string, fallback: T): T {
    const raw = this.read(key);
    if (!raw) return fallback;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }

  writeJson(key: string, value: unknown): void {
    try {
      this.write(key, JSON.stringify(value));
    } catch {
      /* ignore */
    }
  }
}
