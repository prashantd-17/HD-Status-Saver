import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import {
  SMART_CATEGORY_BLURB,
  SMART_CATEGORY_LABEL,
  SMART_ENGINE_LABEL,
  SMART_TOOLS,
  type SmartCategory,
} from '../../core/smart/smart-types';
import { TranslationService } from '../../i18n/translation.service';
import { AppIcon } from '../../shared/ui/icon/app-icon';
import { PageHeader } from '../../shared/ui/page-header/page-header';

const ORDER: readonly SmartCategory[] = ['text', 'image', 'info', 'assistant'];

/**
 * Smart Tools hub.
 *
 * Four short sections, one line per tool. No decorative cards — the brief asks for a working
 * index, not a landing page.
 */
@Component({
  selector: 'hds-smart-home',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PageHeader, AppIcon, RouterLink],
  template: `
    <div class="page smart">
      <hds-page-header [title]="i18n.t('smart.title')" [subtitle]="i18n.t('smart.subtitle')" />

      <p class="smart__note">{{ i18n.t('smart.offlineNote') }}</p>

      @for (section of sections; track section.id) {
        <section class="smart__section">
          <h2 class="smart__heading">{{ i18n.t(section.labelKey) }}</h2>
          <p class="smart__blurb">{{ i18n.t(section.blurbKey) }}</p>
          <div class="smart__list">
            @for (tool of section.tools; track tool.id) {
              <a class="smart__row" [routerLink]="tool.route">
                <span class="smart__icon"><hds-icon [name]="tool.icon" [size]="18" /></span>
                <span class="smart__body">
                  <span class="smart__rowTitle">{{ i18n.t(tool.titleKey) }}</span>
                  <span class="smart__rowDesc">{{ i18n.t(tool.descKey) }}</span>
                </span>
                <span class="smart__tag" [attr.data-engine]="tool.engine">
                  {{ i18n.t(engineLabel(tool.engine)) }}
                </span>
              </a>
            }
          </div>
        </section>
      }
    </div>
  `,
})
export class SmartHomePage {
  protected readonly i18n = inject(TranslationService);

  protected readonly sections = ORDER.map((id) => ({
    id,
    labelKey: SMART_CATEGORY_LABEL[id],
    blurbKey: SMART_CATEGORY_BLURB[id],
    tools: SMART_TOOLS.filter((tool) => tool.category === id),
  }));

  protected engineLabel(engine: keyof typeof SMART_ENGINE_LABEL) {
    return SMART_ENGINE_LABEL[engine];
  }
}
