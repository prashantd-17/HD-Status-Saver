import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';

import { CollectionsService } from '../../core/services/collections.service';
import { MediaStore } from '../../core/services/media-store';
import { ToastService } from '../../core/services/toast.service';
import type { CollectionRecordDto } from '../../core/native/status-saver.types';
import { TranslationService } from '../../i18n/translation.service';
import { Button } from '../../shared/ui/button/button';
import { Dialog } from '../../shared/ui/dialog/dialog';
import { PageHeader } from '../../shared/ui/page-header/page-header';
import { Sheet } from '../../shared/ui/sheet/sheet';
import { StateView } from '../../shared/ui/state-view/state-view';

/**
 * Collections are metadata: a name and a list of library ids. Deleting a collection never
 * touches a file, and collections never hold their own copy of the media.
 */
@Component({
  selector: 'hds-collections-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog, PageHeader, Sheet, StateView],
  template: `
    <div class="page">
      <hds-page-header
        [title]="i18n.t('library.collections.title')"
        [subtitle]="i18n.t('library.shortcut.collectionsMeta', { count: items().length })"
        [showBack]="true"
        [backLabel]="i18n.t('common.back')"
        (back)="back()"
      />

      @if (items().length) {
        <div class="list">
          @for (collection of items(); track collection.id) {
            <div class="row">
              <button type="button" class="row__open" (click)="openItems(collection)">
                <span class="row__name">{{ collection.name }}</span>
                <span class="row__meta">{{ i18n.t('library.collections.items', { count: collection.itemIds.length }) }}</span>
              </button>
              <button type="button" class="row__icon" [attr.aria-label]="i18n.t('library.collections.rename')" (click)="openRename(collection)">✎</button>
              <button type="button" class="row__icon" [attr.aria-label]="i18n.t('common.delete')" (click)="askDelete(collection)">🗑</button>
            </div>
          }
        </div>
      } @else {
        <hds-state-view
          icon="layers"
          [title]="i18n.t('library.collections.empty')"
          [message]="i18n.t('library.collections.emptyBody')"
        />
      }

      <hds-button variant="primary" [block]="true" icon="plus" (pressed)="openCreate()">
        {{ i18n.t('library.collections.newCollection') }}
      </hds-button>

      <p class="note">{{ i18n.t('library.collections.deleteBody') }}</p>

      <hds-sheet [(open)]="formOpen" [title]="formTitle()" [description]="i18n.t('library.collections.nameLabel')">
        <label class="field">
          <span class="field__label">{{ i18n.t('library.collections.nameLabel') }}</span>
          <input
            class="field__input"
            type="text"
            maxlength="60"
            [value]="draft()"
            (input)="draft.set($any($event.target).value)"
          />
        </label>
        <div class="sheet__actions">
          <hds-button variant="secondary" [block]="true" (pressed)="formOpen.set(false)">{{ i18n.t('common.cancel') }}</hds-button>
          <hds-button variant="primary" [block]="true" [disabled]="!draft().trim()" (pressed)="submitForm()">{{ i18n.t('common.save') }}</hds-button>
        </div>
      </hds-sheet>

      <hds-sheet
        [(open)]="itemsOpen"
        [title]="active()?.name ?? i18n.t('library.collections.title')"
        [description]="i18n.t('library.collections.items', { count: activeItems().length })"
      >
        @if (activeItems().length) {
          @for (item of activeItems(); track item.id) {
            <div class="row">
              <span class="row__open">
                <span class="row__name">{{ item.name }}</span>
                <span class="row__meta">{{ item.meta }}</span>
              </span>
              <button type="button" class="row__icon" [attr.aria-label]="i18n.t('library.collections.removeItem')" (click)="removeItem(item.id)">
                ✕
              </button>
            </div>
          }
        } @else {
          <hds-state-view icon="layers" [title]="i18n.t('library.collections.emptyCollection')" [message]="i18n.t('library.collections.emptyCollectionBody')" />
        }
      </hds-sheet>

      <hds-dialog
        [(open)]="deleteOpen"
        tone="danger"
        [title]="i18n.t('library.collections.deleteTitle')"
        [message]="i18n.t('library.collections.deleteBody')"
        [cancelLabel]="i18n.t('common.cancel')"
        [confirmLabel]="i18n.t('common.delete')"
        (confirm)="confirmDelete()"
      />
    </div>
  `,
  styles: [
    `
      :host { display: block; }
      .list { display: flex; flex-direction: column; gap: var(--sp-2); margin-block-end: var(--sp-3); }
      .row { display: flex; align-items: center; gap: var(--sp-1); background: var(--c-surface); border-radius: var(--r-sm); padding: var(--sp-1) var(--sp-2); }
      .row__open { flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: flex-start; background: transparent; border: 0; font: inherit; color: inherit; text-align: start; padding: var(--sp-2) 0; }
      .row__name { font-weight: var(--fw-semibold); color: var(--c-text-strong); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 100%; }
      .row__meta { font-size: var(--fs-xs); color: var(--c-text-tertiary); }
      .row__icon { width: 44px; height: 44px; border: 0; border-radius: var(--r-sm); background: var(--c-surface-muted); color: var(--c-text-secondary); font-size: 16px; }
      .note { font-size: var(--fs-xs); color: var(--c-text-tertiary); margin-block: var(--sp-2) 0; }
      .field { display: flex; flex-direction: column; gap: var(--sp-1); }
      .field__label { font-size: var(--fs-xs); color: var(--c-text-tertiary); }
      .field__input { min-height: 48px; border-radius: var(--r-sm); border: 1px solid var(--c-line, rgba(0, 0, 0, 0.12)); background: var(--c-surface); color: var(--c-text-strong); padding: 0 var(--sp-2); font: inherit; }
      .sheet__actions { display: flex; gap: var(--sp-2); margin-block-start: var(--sp-3); }
    `,
  ],
})
export class CollectionsPage {
  protected readonly i18n = inject(TranslationService);
  protected readonly collections = inject(CollectionsService);
  private readonly media = inject(MediaStore);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  protected readonly formOpen = signal(false);
  protected readonly itemsOpen = signal(false);
  protected readonly deleteOpen = signal(false);
  protected readonly draft = signal('');
  protected readonly active = signal<CollectionRecordDto | null>(null);
  private readonly editing = signal<CollectionRecordDto | null>(null);
  private readonly pendingDelete = signal<CollectionRecordDto | null>(null);

  protected readonly items = computed(() => this.collections.items());
  protected readonly formTitle = computed(() =>
    this.editing()
      ? this.i18n.t('library.collections.renameTitle')
      : this.i18n.t('library.collections.newCollection'),
  );
  protected readonly activeItems = computed(() => {
    const active = this.active();
    if (!active) return [];
    return this.collections
      .byId(active.id)
      ?.itemIds.map((id) => this.media.item(id))
      .filter((item): item is NonNullable<typeof item> => !!item)
      .map((item) => ({
        id: item.id,
        name: item.fileName ?? item.id,
        meta: `${item.kind === 'video' ? this.i18n.t('common.videos') : this.i18n.t('common.images')} · ${this.i18n.formatBytes(item.sizeBytes)}`,
      })) ?? [];
  });

  constructor() {
    void this.collections.load();
  }

  protected openCreate(): void {
    this.editing.set(null);
    this.draft.set('');
    this.formOpen.set(true);
  }

  protected openRename(collection: CollectionRecordDto): void {
    this.editing.set(collection);
    this.draft.set(collection.name);
    this.formOpen.set(true);
  }

  protected async submitForm(): Promise<void> {
    const name = this.draft().trim();
    if (!name) return;
    const editing = this.editing();
    if (editing) {
      await this.collections.rename(editing.id, name);
      this.toast.show('library.collections.renamed');
    } else {
      await this.collections.create(name);
      this.toast.show('toast.collectionCreated');
    }
    this.formOpen.set(false);
  }

  protected openItems(collection: CollectionRecordDto): void {
    this.active.set(collection);
    this.itemsOpen.set(true);
  }

  protected async removeItem(itemId: string): Promise<void> {
    const active = this.active();
    if (!active) return;
    await this.collections.removeItems(active.id, [itemId]);
    this.toast.show('toast.removedFromHistory');
  }

  protected askDelete(collection: CollectionRecordDto): void {
    this.pendingDelete.set(collection);
    this.deleteOpen.set(true);
  }

  protected async confirmDelete(): Promise<void> {
    const target = this.pendingDelete();
    this.deleteOpen.set(false);
    if (!target) return;
    const ok = await this.collections.remove(target.id);
    if (ok) this.toast.show('library.collections.deleted');
    this.pendingDelete.set(null);
  }

  protected back(): void {
    void this.router.navigate(['/library']);
  }
}
