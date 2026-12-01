import { Injectable, computed, inject, signal } from '@angular/core';

import { MEDIA_ITEMS } from '../data/media.data';
import type { MediaItem } from '../models/media.model';
import { ToastService } from './toast.service';
import { TranslationService } from '../../i18n/translation.service';
import { matchesQuery } from '../utils/media-search';

export type StatusState = 'ready' | 'loading' | 'empty' | 'permission' | 'error';

export type StatusTab = 'all' | 'images' | 'videos';

/**
 * Simulated status discovery.
 *
 * Phase 1 never touches the file system: `scan()` reproduces the exact states the real
 * engine will produce (loading → ready / empty / permission / error) so the UI can be
 * reviewed end-to-end before native work begins in Phase 2.
 */
@Injectable({ providedIn: 'root' })
export class StatusStore {
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(TranslationService);

  private readonly statusItems = signal<readonly MediaItem[]>(
    MEDIA_ITEMS.filter((item) => item.source === 'status'),
  );

  readonly state = signal<StatusState>('ready');
  readonly lastScan = signal<Date>(new Date(Date.now() - 18 * 60 * 1000));
  readonly tab = signal<StatusTab>('all');
  readonly query = signal('');
  readonly selection = signal<ReadonlySet<string>>(new Set());
  readonly scanned = signal(true);

  readonly items = this.statusItems.asReadonly();
  readonly isScanning = computed(() => this.state() === 'loading');
  readonly selectedIds = computed(() => [...this.selection()]);
  readonly selectedCount = computed(() => this.selection().size);
  readonly isSelecting = computed(() => this.selection().size > 0);

  readonly imageCount = computed(
    () => this.statusItems().filter((item) => item.kind === 'image').length,
  );
  readonly videoCount = computed(
    () => this.statusItems().filter((item) => item.kind === 'video').length,
  );

  /** Items for the active tab, after search. */
  readonly visibleItems = computed(() => {
    const tab = this.tab();
    const query = this.query().trim().toLowerCase();
    return this.statusItems()
      .filter((item) => (tab === 'all' ? true : tab === 'images' ? item.kind === 'image' : item.kind === 'video'))
      .filter((item) => (query ? this.matches(item, query) : true));
  });

  readonly allVisibleSelected = computed(() => {
    const visible = this.visibleItems();
    return visible.length > 0 && visible.every((item) => this.selection().has(item.id));
  });

  scan(): void {
    if (this.state() === 'loading') return;
    this.state.set('loading');
    setTimeout(() => {
      this.state.set('ready');
      this.lastScan.set(new Date());
      this.scanned.set(true);
      this.toast.show('toast.scanned', { tone: 'info' });
    }, 1200);
  }

  /** Demo switch used by the "Preview UI states" sheet. */
  setDemoState(state: StatusState): void {
    if (state === 'loading') {
      this.state.set('loading');
      setTimeout(() => this.state.set('ready'), 1600);
      return;
    }
    this.state.set(state);
    if (state === 'ready') this.lastScan.set(new Date());
  }

  grantMockPermission(): void {
    this.state.set('ready');
    this.lastScan.set(new Date());
    this.toast.show('toast.permissionGranted');
  }

  setTab(tab: StatusTab): void {
    this.tab.set(tab);
  }

  setQuery(query: string): void {
    this.query.set(query);
  }

  toggleSelection(id: string): void {
    const next = new Set(this.selection());
    if (next.has(id)) next.delete(id);
    else next.add(id);
    this.selection.set(next);
  }

  selectAllVisible(): void {
    const visible = this.visibleItems();
    if (this.allVisibleSelected()) {
      const next = new Set(this.selection());
      for (const item of visible) next.delete(item.id);
      this.selection.set(next);
      return;
    }
    this.selection.set(new Set(visible.map((item) => item.id)));
  }

  clearSelection(): void {
    this.selection.set(new Set());
  }

  private matches(item: MediaItem, query: string): boolean {
    const typeLabel = this.i18n.t(item.kind === 'image' ? 'meta.image' : 'meta.video');
    return matchesQuery(item, query, typeLabel);
  }
}
