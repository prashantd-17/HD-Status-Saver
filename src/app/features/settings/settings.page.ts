import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';

import { APP_BRAND, APP_BRAND_SHORT, APP_PHASE, APP_VERSION } from '../../core/constants';
import { MediaStore } from '../../core/services/media-store';
import { PreferencesService, type DownloadQuality } from '../../core/services/preferences.service';
import { ThemeService, type TextScale, type ThemeMode } from '../../core/services/theme.service';
import { ToastService } from '../../core/services/toast.service';
import { TranslationService } from '../../i18n/translation.service';
import { AppIcon } from '../../shared/ui/icon/app-icon';
import { Button } from '../../shared/ui/button/button';
import { PageHeader } from '../../shared/ui/page-header/page-header';
import { Segmented, type SegmentOption } from '../../shared/ui/segmented/segmented';
import { SettingRow } from '../../shared/ui/setting-row/setting-row';
import { Sheet } from '../../shared/ui/sheet/sheet';
import { Toggle } from '../../shared/ui/toggle/toggle';

type ToggleKey = 'saveToGallery' | 'autoSave' | 'vaultLock' | 'hideVault';
type SheetKind = 'feedback' | 'whatsNew' | 'licenses' | 'storage' | 'about' | null;

/**
 * Settings — appearance, language, downloads, storage, privacy and support.
 * Anything that cannot work in Phase 1 says so in plain language instead of pretending
 * (feedback shows a preview notice, vault is described as arriving next release).
 */
@Component({
  selector: 'app-settings-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AppIcon, Button, PageHeader, Segmented, SettingRow, Sheet, Toggle],
  templateUrl: './settings.page.html',
  styleUrl: './settings.page.scss',
})
export class SettingsPage {
  protected readonly i18n = inject(TranslationService);
  protected readonly theme = inject(ThemeService);
  protected readonly prefs = inject(PreferencesService);
  protected readonly media = inject(MediaStore);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  protected readonly brand = APP_BRAND;
  protected readonly brandMark = APP_BRAND_SHORT;
  protected readonly version = APP_VERSION;
  protected readonly phase = APP_PHASE;

  protected readonly sheet = signal<SheetKind>(null);
  protected readonly feedbackText = signal('');

  protected readonly themeOptions = computed<readonly SegmentOption[]>(() => [
    { value: 'system', label: this.i18n.t('settings.theme.system') },
    { value: 'light', label: this.i18n.t('settings.theme.light') },
    { value: 'dark', label: this.i18n.t('settings.theme.dark') },
  ]);

  protected readonly textSizeOptions = computed<readonly SegmentOption[]>(() => [
    { value: 'small', label: this.i18n.t('settings.textSize.small') },
    { value: 'default', label: this.i18n.t('settings.textSize.default') },
    { value: 'large', label: this.i18n.t('settings.textSize.large') },
  ]);

  protected readonly qualityOptions = computed<readonly SegmentOption[]>(() => [
    { value: 'original', label: this.i18n.t('settings.quality.original') },
    { value: 'high', label: this.i18n.t('settings.quality.high') },
  ]);

  protected readonly languageName = computed(() => {
    const meta = this.i18n.meta();
    return meta.nativeName === meta.englishName
      ? meta.nativeName
      : `${meta.nativeName} · ${meta.englishName}`;
  });

  protected readonly librarySize = computed(() => this.i18n.formatBytes(this.media.totalBytes()));
  protected readonly imageCount = computed(
    () => this.media.libraryItems().filter((item) => item.kind === 'image').length,
  );
  protected readonly videoCount = computed(
    () => this.media.libraryItems().filter((item) => item.kind === 'video').length,
  );
  private readonly imageBytesRaw = computed(() =>
    this.media
      .libraryItems()
      .filter((item) => item.kind === 'image')
      .reduce((total, item) => total + item.sizeBytes, 0),
  );

  private readonly videoBytesRaw = computed(() =>
    this.media
      .libraryItems()
      .filter((item) => item.kind === 'video')
      .reduce((total, item) => total + item.sizeBytes, 0),
  );

  protected readonly imageBytes = computed(() => this.i18n.formatBytes(this.imageBytesRaw()));
  protected readonly videoBytes = computed(() => this.i18n.formatBytes(this.videoBytesRaw()));

  /** Composition of the demo library, used for the storage bar (no invented quota). */
  protected readonly imagePercent = computed(() => {
    const total = this.media.totalBytes();
    return total ? Math.round((this.imageBytesRaw() / total) * 100) : 0;
  });

  protected readonly videoPercent = computed(() => {
    const total = this.media.totalBytes();
    return total ? 100 - Math.round((this.imageBytesRaw() / total) * 100) : 0;
  });

  protected setTheme(value: string): void {
    this.theme.setMode(value as ThemeMode);
    this.toast.show('toast.preferenceSaved');
  }

  protected setTextScale(value: string): void {
    this.theme.setTextScale(value as TextScale);
    this.toast.show('toast.textSizeChanged');
  }

  protected setQuality(value: string): void {
    this.prefs.update({ quality: value as DownloadQuality });
    this.toast.show('toast.preferenceSaved');
  }

  protected toggle(key: ToggleKey): void {
    this.prefs.toggle(key);
    this.toast.show('toast.preferenceSaved');
  }

  protected openLanguage(): void {
    void this.router.navigate(['/settings/language']);
  }

  protected openSheet(kind: Exclude<SheetKind, null>): void {
    this.sheet.set(kind);
  }

  protected isSheetOpen(kind: Exclude<SheetKind, null>): boolean {
    return this.sheet() === kind;
  }

  protected closeSheet(): void {
    this.sheet.set(null);
  }

  protected onFeedbackInput(event: Event): void {
    this.feedbackText.set((event.target as HTMLTextAreaElement).value);
  }

  protected sendFeedback(): void {
    this.sheet.set(null);
    this.feedbackText.set('');
    this.toast.show('toast.soon', { tone: 'info' });
  }

  protected openRate(): void {
    this.toast.show('toast.soon', { tone: 'info' });
  }
}
