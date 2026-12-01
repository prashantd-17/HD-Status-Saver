import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Router } from '@angular/router';

import { findTool } from '../../core/data/tools.data';
import { TOOL_SECTION_LABEL, type Tool } from '../../core/models/tool.model';
import { TranslationService } from '../../i18n/translation.service';
import type { TranslationKey } from '../../i18n/translations/en';
import type { IconName } from '../../shared/icons';
import { AppIcon } from '../../shared/ui/icon/app-icon';
import { Button } from '../../shared/ui/button/button';
import { PageHeader } from '../../shared/ui/page-header/page-header';
import { StateView } from '../../shared/ui/state-view/state-view';

const PRINCIPLES: readonly { key: TranslationKey; icon: IconName }[] = [
  { key: 'studio.principle.offline', icon: 'shield' },
  { key: 'studio.principle.local', icon: 'lock' },
  { key: 'studio.principle.fast', icon: 'sparkles' },
];

/**
 * Tool destination screen.
 * Phase 1 is explicit here: the screen explains what the tool will do and states that
 * the working version arrives in a later phase. Nothing pretends to process media.
 */
@Component({
  selector: 'app-tool-detail-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AppIcon, Button, PageHeader, StateView],
  templateUrl: './tool-detail.page.html',
  styleUrl: './tool-detail.page.scss',
})
export class ToolDetailPage {
  protected readonly i18n = inject(TranslationService);
  private readonly router = inject(Router);

  readonly toolId = input.required<string>();

  protected readonly tool = computed<Tool | undefined>(() => findTool(this.toolId()));
  protected readonly principles = PRINCIPLES;
  protected readonly sectionLabel = computed(() => {
    const tool = this.tool();
    return tool ? this.i18n.t(TOOL_SECTION_LABEL[tool.section]) : '';
  });

  protected back(): void {
    this.router.navigate(['/tools']);
  }

  protected openStudio(): void {
    void this.router.navigate(['/create']);
  }

  protected exploreTools(): void {
    void this.router.navigate(['/tools']);
  }
}
