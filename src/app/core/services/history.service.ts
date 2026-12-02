import { Injectable, inject, signal } from '@angular/core';

import { STORAGE_KEYS } from '../constants';
import { StorageService } from './storage.service';

const SEARCH_LIMIT = 12;
const RECENT_LIMIT = 20;

/**
 * Small, local-only histories: what the user searched for and what they opened last.
 * Both live in Web Storage, are capped, and can be cleared from Settings → Privacy.
 */
@Injectable({ providedIn: 'root' })
export class HistoryService {
  private readonly storage = inject(StorageService);

  private readonly searches = signal<readonly string[]>(
    this.storage.readJson<string[]>(STORAGE_KEYS.searchHistory, []),
  );
  private readonly recents = signal<readonly string[]>(
    this.storage.readJson<string[]>(STORAGE_KEYS.recentViews, []),
  );

  readonly searchTerms = this.searches.asReadonly();
  readonly recentIds = this.recents.asReadonly();

  rememberSearch(term: string): void {
    const clean = term.trim();
    if (clean.length < 2) return;
    const next = [clean, ...this.searches().filter((entry) => entry !== clean)].slice(0, SEARCH_LIMIT);
    this.searches.set(next);
    this.storage.writeJson(STORAGE_KEYS.searchHistory, next);
  }

  rememberView(mediaId: string): void {
    const next = [mediaId, ...this.recents().filter((entry) => entry !== mediaId)].slice(0, RECENT_LIMIT);
    this.recents.set(next);
    this.storage.writeJson(STORAGE_KEYS.recentViews, next);
  }

  clearSearchHistory(): void {
    this.searches.set([]);
    this.storage.writeJson(STORAGE_KEYS.searchHistory, []);
  }

  clearRecentViews(): void {
    this.recents.set([]);
    this.storage.writeJson(STORAGE_KEYS.recentViews, []);
  }

  clearAll(): void {
    this.clearSearchHistory();
    this.clearRecentViews();
  }
}
