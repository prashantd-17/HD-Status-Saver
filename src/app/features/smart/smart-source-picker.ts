import { ChangeDetectionStrategy, Component, computed, inject, input, model, output } from '@angular/core';

import type { MediaItem } from '../../core/models/media.model';
import { MediaStore } from '../../core/services/media-store';
import { ToastService } from '../../core/services/toast.service';
import { MediaImportService, type ImportedMedia } from '../../core/studio/media-import.service';
import { TranslationService } from '../../i18n/translation.service';
import { Button } from '../../shared/ui/button/button';
import { Sheet } from '../../shared/ui/sheet/sheet';

/**
 * One media picker for every smart tool.
 *
 * It offers the two sources that exist — the app's own Library and the system picker — and
 * nothing else: no camera permission prompt, no cloud, no folder scan.
 */
@Component({
  selector: 'hds-smart-source',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Sheet, Button],
  template: `
    <hds-sheet
      [(open)]="open"
      [title]="i18n.t('smart.source.title')"
      [description]="i18n.t('smart.source.body')"
    >
      <div class="picker">
        @for (item of items(); track item.id) {
          <button type="button" class="picker__item" (click)="choose(item)">
            <img [src]="thumb(item)" alt="" />
            @if (item.kind === 'video') {
              <span class="picker__badge">▶</span>
            }
          </button>
        } @empty {
          <p class="studio__hint">{{ i18n.t('smart.source.empty') }}</p>
        }
      </div>
      <div class="studio__chips">
        <hds-button variant="secondary" icon="folderOpen" (pressed)="pickFile()">
          {{ i18n.t('smart.source.pick') }}
        </hds-button>
      </div>
    </hds-sheet>
  `,
})
export class SmartSourcePicker {
  private readonly media = inject(MediaStore);
  private readonly imports = inject(MediaImportService);
  private readonly toast = inject(ToastService);

  protected readonly i18n = inject(TranslationService);

  readonly open = model(false);
  readonly kind = input<'image' | 'video' | 'any'>('image');
  readonly picked = output<ImportedMedia>();

  protected readonly items = computed<readonly MediaItem[]>(() => {
    const kind = this.kind();
    const all = this.media.libraryItems();
    return (kind === 'any' ? all : all.filter((item) => item.kind === kind)).slice(0, 40);
  });

  protected thumb(item: MediaItem): string {
    return item.thumbnailSrc ?? item.src;
  }

  protected async choose(item: MediaItem): Promise<void> {
    try {
      this.open.set(false);
      this.picked.emit(await this.imports.fromLibrary(item));
    } catch {
      this.toast.show('error.importFailed', { tone: 'error' });
    }
  }

  protected async pickFile(): Promise<void> {
    try {
      const files = await this.imports.pickFiles(this.kind() === 'any' ? 'any' : this.kind(), false);
      const file = files[0];
      if (!file) return;
      this.open.set(false);
      this.picked.emit(file);
    } catch {
      this.toast.show('error.importFailed', { tone: 'error' });
    }
  }
}
