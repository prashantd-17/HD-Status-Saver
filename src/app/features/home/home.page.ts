import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { APP_VERSION } from '../../core/constants';
import { findTool } from '../../core/data/tools.data';
import { MEDIA_ENGINE } from '../../core/engine/media-engine';
import type { MediaItem } from '../../core/models/media.model';
import type { Tool } from '../../core/models/tool.model';
import { MediaStore } from '../../core/services/media-store';
import { PreviewService } from '../../core/services/preview.service';
import { StatusStore } from '../../core/services/status-store';
import { TranslationService } from '../../i18n/translation.service';
import type { TranslationKey } from '../../i18n/translations/en';
import type { IconName } from '../../shared/icons';
import { AppIcon } from '../../shared/ui/icon/app-icon';
import { ListItem } from '../../shared/ui/list-item/list-item';
import { MediaTile } from '../../shared/ui/media-tile/media-tile';
import { SectionHead } from '../../shared/ui/section-head/section-head';
import { CollectionCard } from '../../shared/ui/collection-card/collection-card';

interface QuickUtility {
  readonly tool: Tool;
  readonly labelKey: TranslationKey;
}

interface CategoryLink {
  readonly id: string;
  readonly labelKey: TranslationKey;
  readonly icon: IconName;
}

/** Shortcut entries stay in one typed list so labels can never drift from the dictionary. */
const QUICK_UTILITIES: readonly { id: string; labelKey: TranslationKey }[] = [
  { id: 'compress', labelKey: 'home.utility.compress' },
  { id: 'gif', labelKey: 'home.utility.gif' },
  { id: 'bgremove', labelKey: 'home.utility.bg' },
  { id: 'ocr', labelKey: 'home.utility.ocr' },
];

/**
 * Home answers one question first — "is there anything new to save?" — then offers the
 * things a person actually does next: save, create, organise.
 */
@Component({
  selector: 'app-home-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, AppIcon, MediaTile, SectionHead, ListItem, CollectionCard],
  templateUrl: './home.page.html',
  styleUrl: './home.page.scss',
})
export class HomePage {
  protected readonly i18n = inject(TranslationService);
  protected readonly version = APP_VERSION;
  private readonly engine = inject(MEDIA_ENGINE);
  /** True only when the Kotlin engine is actually driving the app. */
  protected readonly onDevice = computed(() => this.engine.isNative);
  protected readonly statuses = inject(StatusStore);
  protected readonly media = inject(MediaStore);
  private readonly preview = inject(PreviewService);
  private readonly router = inject(Router);

  protected readonly greeting = computed(() => this.i18n.formatGreeting());
  protected readonly recent = computed(() => this.media.recentItems());
  protected readonly collections = computed(() => this.media.collections());

  protected readonly heroState = computed(() => {
    const state = this.statuses.state();
    if (state === 'permission') {
      return {
        title: this.i18n.t('home.hero.permissionTitle'),
        body: this.i18n.t('home.hero.permissionBody'),
        action: this.i18n.t('statuses.permission.action'),
        kind: 'permission' as const,
      };
    }
    if (state === 'error') {
      return {
        title: this.i18n.t('home.hero.errorTitle'),
        body: this.i18n.t('home.hero.errorBody'),
        action: this.i18n.t('common.retry'),
        kind: 'error' as const,
      };
    }
    if (state === 'empty') {
      return {
        title: this.i18n.t('home.hero.emptyTitle'),
        body: this.i18n.t('home.hero.emptyBody'),
        action: this.i18n.t('common.refresh'),
        kind: 'empty' as const,
      };
    }
    return {
      title: this.i18n.t('home.hero.title'),
      body: this.i18n.t('home.hero.body'),
      action: this.statuses.isScanning()
        ? this.i18n.t('home.hero.scanning')
        : this.i18n.t('home.hero.scan'),
      kind: 'ready' as const,
    };
  });

  protected readonly lastScanLabel = computed(() => {
    const scannedAt = this.statuses.lastScan();
    if (!scannedAt) return '';
    return this.i18n.t('home.hero.lastScan', { time: this.i18n.relativeTime(scannedAt) });
  });

  protected readonly peek = computed<readonly MediaItem[]>(() =>
    this.statuses.items().slice(0, 2),
  );

  protected readonly quickUtilities = computed<readonly QuickUtility[]>(() =>
    QUICK_UTILITIES.map((entry) => {
      const tool = findTool(entry.id);
      return tool ? { tool, labelKey: entry.labelKey } : null;
    }).filter((entry): entry is QuickUtility => entry !== null),
  );

  protected readonly categories: readonly CategoryLink[] = [
    { id: 'photo', labelKey: 'studio.category.photo', icon: 'image' },
    { id: 'video', labelKey: 'studio.category.video', icon: 'video' },
    { id: 'create', labelKey: 'studio.category.create', icon: 'create' },
    { id: 'smart', labelKey: 'studio.category.smart', icon: 'sparkles' },
  ];

  protected readonly featured = computed(() =>
    ['statusmaker', 'collage']
      .map((id) => findTool(id))
      .filter((tool): tool is Tool => tool !== undefined),
  );

  protected readonly imageCount = computed(() => this.statuses.imageCount());
  protected readonly videoCount = computed(() => this.statuses.videoCount());

  protected readonly savedIds = computed(() => this.statuses.items().map((item) => item.id));

  protected runHeroAction(): void {
    if (this.heroState().kind === 'permission') {
      void this.statuses.requestAccess('whatsapp');
      return;
    }
    void this.statuses.scan();
  }

  protected openStatus(item: MediaItem): void {
    this.preview.open(item, this.savedIds());
  }

  protected openRecent(item: MediaItem): void {
    this.preview.open(
      item,
      this.recent().map((entry) => entry.id),
    );
  }

  protected openTools(): void {
    void this.router.navigate(['/tools']);
  }

  protected openLibrary(): void {
    void this.router.navigate(['/library']);
  }

  protected openTool(id: string): void {
    void this.router.navigate(['/tools', id]);
  }

  protected readonly todayLabel = computed(() =>
    this.i18n.formatDate(new Date(), { weekday: 'long', day: 'numeric', month: 'long' }),
  );
}
