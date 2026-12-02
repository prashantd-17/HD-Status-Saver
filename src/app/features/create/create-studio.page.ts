import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';

import { findTool, toolsByCategory } from '../../core/data/tools.data';
import { studioRouteFor } from '../../core/studio/tool-routes';
import { TOOL_CATEGORY_LABEL, type Tool, type ToolCategory } from '../../core/models/tool.model';
import { MediaStore } from '../../core/services/media-store';
import { TranslationService } from '../../i18n/translation.service';
import type { TranslationKey } from '../../i18n/translations/en';
import type { IconName } from '../../shared/icons';
import { AppIcon } from '../../shared/ui/icon/app-icon';
import { IconButton } from '../../shared/ui/icon-button/icon-button';
import { PageHeader } from '../../shared/ui/page-header/page-header';

interface StudioGroup {
  readonly category: ToolCategory;
  readonly labelKey: TranslationKey;
  readonly count: string;
  readonly tools: readonly Tool[];
}

const CATEGORY_ORDER: readonly ToolCategory[] = ['photo', 'video', 'create', 'smart'];

const PRINCIPLES: readonly { key: TranslationKey; icon: IconName }[] = [
  { key: 'studio.principle.offline', icon: 'shield' },
  { key: 'studio.principle.local', icon: 'lock' },
  { key: 'studio.principle.fast', icon: 'sparkles' },
];

/**
 * Create Studio — a tool launcher, not an editor yet.
 * The grouping is by intent (Photo / Video / Create / Smart) so people new to the app
 * can find "make a collage" without understanding file types.
 */
@Component({
  selector: 'app-create-studio-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AppIcon, IconButton, PageHeader],
  templateUrl: './create-studio.page.html',
  styleUrl: './create-studio.page.scss',
})
export class CreateStudioPage {
  protected readonly i18n = inject(TranslationService);
  protected readonly media = inject(MediaStore);
  private readonly router = inject(Router);

  protected readonly principles = PRINCIPLES;

  protected readonly groups = computed<readonly StudioGroup[]>(() =>
    CATEGORY_ORDER.map((category) => {
      const tools = toolsByCategory(category);
      return {
        category,
        labelKey: TOOL_CATEGORY_LABEL[category],
        count: this.i18n.t('studio.toolCount', { count: tools.length }),
        tools,
      };
    }),
  );

  protected readonly featured = computed<readonly Tool[]>(() =>
    ['statusmaker', 'collage']
      .map((id) => findTool(id))
      .filter((tool): tool is Tool => tool !== undefined),
  );

  protected readonly recentProject = computed(
    () => this.media.creationItems()[0]?.src ?? this.media.libraryItems()[3]?.src ?? '',
  );

  protected readonly creations = computed(() => this.media.creationItems().slice(0, 6));

  protected openCreation(id: string): void {
    void this.router.navigate(['/preview', id]);
  }

  protected openTool(id: string): void {
    const studio = studioRouteFor(id);
    void this.router.navigate([studio ?? `/tools/${id}`]);
  }

  protected exploreTools(): void {
    void this.router.navigate(['/tools']);
  }
}
