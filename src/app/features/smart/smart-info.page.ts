import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';

import type { MediaItem } from '../../core/models/media.model';
import { MediaStore } from '../../core/services/media-store';
import { ToastService } from '../../core/services/toast.service';
import { MediaImportService, type ImportedMedia } from '../../core/studio/media-import.service';
import { formatBytes, formatDuration } from '../../core/smart/media-facts';
import { areSimilar, similarity } from '../../core/smart/perceptual';
import { SmartMediaService, type MediaFacts } from '../../core/smart/smart-media.service';
import { TranslationService } from '../../i18n/translation.service';
import { Button } from '../../shared/ui/button/button';
import { AppIcon } from '../../shared/ui/icon/app-icon';
import { PageHeader } from '../../shared/ui/page-header/page-header';
import { SmartSourcePicker } from './smart-source-picker';

interface Match {
  readonly id: string;
  readonly fileName: string;
  readonly kind: 'duplicate' | 'similar';
  readonly score: number;
}

/**
 * Smart media information.
 *
 * Facts are read from the file itself (EXIF, geometry, size) and hashed locally. The duplicate
 * scan compares the selected file with the Library, exact bytes first and a perceptual hash
 * second. Nothing is deleted or merged — this tool only tells you.
 */
@Component({
  selector: 'hds-smart-info',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PageHeader, Button, AppIcon, SmartSourcePicker],
  template: `
    <div class="page smart">
      <hds-page-header [title]="i18n.t('smart.info.title')" [subtitle]="i18n.t('smart.info.desc')" />

      @if (!facts()) {
        <div class="smart__empty">
          <span class="smart__emptyIcon"><hds-icon name="info" [size]="26" /></span>
          <h2>{{ i18n.t('smart.info.emptyTitle') }}</h2>
          <p>{{ i18n.t('smart.info.emptyBody') }}</p>
          <hds-button icon="folderOpen" (pressed)="pickerOpen.set(true)">{{ i18n.t('smart.source.pick') }}</hds-button>
        </div>
      } @else {
        @if (facts(); as item) {
          <h3 class="smart__heading">{{ i18n.t('smart.info.file') }}</h3>
          <dl class="smart__facts">
            <div><dt>{{ i18n.t('smart.info.name') }}</dt><dd>{{ item.fileName }}</dd></div>
            <div><dt>{{ i18n.t('smart.info.type') }}</dt><dd>{{ item.mimeType }}</dd></div>
            <div><dt>{{ i18n.t('smart.info.size') }}</dt><dd>{{ size(item.sizeBytes) }}</dd></div>
            <div><dt>{{ i18n.t('smart.info.resolution') }}</dt><dd>{{ item.width }} × {{ item.height }}</dd></div>
            <div><dt>{{ i18n.t('smart.info.ratio') }}</dt><dd>{{ item.ratio }} · {{ item.megapixels }} MP</dd></div>
            <div>
              <dt>{{ i18n.t('smart.info.density') }}</dt>
              <dd>{{ density(item.bitsPerPixel) }}</dd>
            </div>
            @if (item.durationMs) {
              <div><dt>{{ i18n.t('smart.info.duration') }}</dt><dd>{{ duration(item.durationMs) }}</dd></div>
            }
            @if (item.kind === 'video') {
              <div><dt>{{ i18n.t('smart.info.frameRate') }}</dt><dd>{{ i18n.t('smart.info.unavailable') }}</dd></div>
              <div><dt>{{ i18n.t('smart.info.audio') }}</dt><dd>{{ i18n.t('smart.info.unavailable') }}</dd></div>
            }
            @if (item.dominant) {
              <div>
                <dt>{{ i18n.t('smart.info.colour') }}</dt>
                <dd><span class="smart__dot" [style.background]="item.dominant.hex"></span>{{ item.dominant.hex }}</dd>
              </div>
            }
          </dl>

          @if (hasExif()) {
            <h3 class="smart__heading">{{ i18n.t('smart.info.exif') }}</h3>
            <dl class="smart__facts">
              @if (item.exif.make || item.exif.model) {
                <div><dt>{{ i18n.t('smart.info.camera') }}</dt><dd>{{ item.exif.make }} {{ item.exif.model }}</dd></div>
              }
              @if (item.exif.dateTime) {
                <div><dt>{{ i18n.t('smart.info.taken') }}</dt><dd>{{ item.exif.dateTime }}</dd></div>
              }
              @if (item.exif.iso) {
                <div><dt>ISO</dt><dd>{{ item.exif.iso }}</dd></div>
              }
              @if (item.exif.fNumber) {
                <div><dt>ƒ</dt><dd>{{ item.exif.fNumber.toFixed(1) }}</dd></div>
              }
              @if (item.exif.exposureTime) {
                <div><dt>{{ i18n.t('smart.info.exposure') }}</dt><dd>{{ item.exif.exposureTime }}</dd></div>
              }
            </dl>
          } @else {
            <p class="smart__hint">{{ i18n.t('smart.info.noExif') }}</p>
          }

          <h3 class="smart__heading">{{ i18n.t('smart.info.hash') }}</h3>
          <p class="smart__mono">{{ item.sha256 || i18n.t('smart.info.unavailable') }}</p>

          <div class="smart__actions">
            <hds-button variant="secondary" icon="duplicates" [block]="true" [loading]="scanning()" (pressed)="scan()">
              {{ i18n.t('smart.info.scan') }}
            </hds-button>
            <hds-button variant="ghost" icon="folderOpen" [block]="true" (pressed)="pickerOpen.set(true)">
              {{ i18n.t('smart.changeMedia') }}
            </hds-button>
          </div>

          @if (scanned()) {
            @if (matches().length) {
              <h3 class="smart__heading">{{ i18n.t('smart.info.matches') }}</h3>
              <ul class="smart__matches">
                @for (match of matches(); track match.id) {
                  <li>
                    <span class="smart__matchKind">
                      {{ i18n.t(match.kind === 'duplicate' ? 'smart.info.duplicate' : 'smart.info.similar') }}
                    </span>
                    <span class="smart__matchName">{{ match.fileName }}</span>
                    @if (match.kind === 'similar') {
                      <span class="smart__matchScore">{{ match.score }}%</span>
                    }
                  </li>
                }
              </ul>
            } @else {
              <p class="smart__hint">{{ i18n.t('smart.info.noMatches') }}</p>
            }
          }

          @if (item.verdict !== 'ok') {
            <p class="smart__warn">
              {{ i18n.t(item.verdict === 'oversized' ? 'smart.info.oversized' : 'smart.info.largeFile') }}
            </p>
          }
          <p class="smart__note">{{ i18n.t('smart.info.readOnlyNote') }}</p>
        }
      }
    </div>

    <hds-smart-source [(open)]="pickerOpen" kind="any" (picked)="adopt($event)" />
  `,
})
export class SmartInfoPage {
  protected readonly i18n = inject(TranslationService);
  private readonly smart = inject(SmartMediaService);
  private readonly media = inject(MediaStore);
  private readonly imports = inject(MediaImportService);
  private readonly toast = inject(ToastService);

  protected readonly pickerOpen = signal(false);
  protected readonly facts = signal<MediaFacts | null>(null);
  protected readonly scanning = signal(false);
  protected readonly scanned = signal(false);
  protected readonly matches = signal<readonly Match[]>([]);

  private source: ImportedMedia | null = null;

  protected hasExif(): boolean {
    const exif = this.facts()?.exif;
    return !!exif && Object.keys(exif).length > 0;
  }

  protected size(bytes: number): string {
    return formatBytes(bytes);
  }

  protected duration(ms: number): string {
    return formatDuration(ms);
  }

  protected density(bits: number): string {
    return bits >= 0.05 ? bits.toFixed(2) : this.i18n.t('smart.info.lowDensity');
  }

  protected async adopt(media: ImportedMedia): Promise<void> {
    this.source = media;
    this.scanned.set(false);
    this.matches.set([]);
    try {
      this.facts.set(await this.smart.facts(media));
    } catch {
      this.toast.show('error.importFailed', { tone: 'error' });
    }
  }

  /** Compares against the Library. Bounded to 10 items so a big library cannot stall the UI. */
  protected async scan(): Promise<void> {
    const facts = this.facts();
    const source = this.source;
    if (!facts || !source || this.scanning()) return;
    this.scanning.set(true);
    const found: Match[] = [];
    try {
      const candidates = this.media.libraryItems().filter((item) => item.id !== source.id).slice(0, 10);
      for (const candidate of candidates) {
        const match = await this.compare(candidate, facts);
        if (match) found.push(match);
      }
      this.matches.set(found);
      this.scanned.set(true);
    } finally {
      this.scanning.set(false);
    }
  }

  private async compare(candidate: MediaItem, facts: MediaFacts): Promise<Match | null> {
    try {
      const other = await this.smart.facts(await this.importsFrom(candidate));
      if (facts.sha256 && other.sha256 && facts.sha256 === other.sha256) {
        return { id: candidate.id, fileName: other.fileName, kind: 'duplicate', score: 100 };
      }
      if (facts.perceptual && other.perceptual && areSimilar(facts.perceptual, other.perceptual)) {
        const score = Math.round(similarity(facts.perceptual, other.perceptual) * 100);
        return { id: candidate.id, fileName: other.fileName, kind: 'similar', score };
      }
    } catch {
      return null;
    }
    return null;
  }

  private importsFrom(item: MediaItem): Promise<ImportedMedia> {
    return this.imports.fromLibrary(item);
  }
}
