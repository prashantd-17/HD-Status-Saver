import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { TOOLS } from '../../core/data/tools.data';
import {
  TOOL_SECTION_LABEL,
  type Tool,
  type ToolSection,
} from '../../core/models/tool.model';
import { toolRouteFor } from '../../core/smart/tool-routes';
import { TranslationService } from '../../i18n/translation.service';
import type { TranslationKey } from '../../i18n/translations/en';
import { ListItem } from '../../shared/ui/list-item/list-item';
import { PageHeader } from '../../shared/ui/page-header/page-header';
import { SearchField } from '../../shared/ui/search-field/search-field';
import { StateView } from '../../shared/ui/state-view/state-view';
import { Chip } from '../../shared/ui/chip/chip';

type SectionFilter = 'all' | ToolSection;

interface ToolGroup {
  readonly section: ToolSection;
  readonly labelKey: TranslationKey;
  readonly tools: readonly Tool[];
}

const SECTION_ORDER: readonly ToolSection[] = [
  'downloads',
  'video',
  'image',
  'ai',
  'privacy',
  'storage',
];

/**
 * Tools directory.
 * Everything the product will do offline is visible here on day one, marked clearly as
 * "Soon" until the engine ships — no dead ends, no hidden features.
 */
@Component({
  selector: 'app-tools-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Chip, ListItem, PageHeader, RouterLink, SearchField, StateView],
  templateUrl: './tools.page.html',
  styleUrl: './tools.page.scss',
})
export class ToolsPage {
  protected readonly i18n = inject(TranslationService);
  private readonly router = inject(Router);

  protected readonly query = signal('');
  protected readonly section = signal<SectionFilter>('all');
  protected readonly allTools = TOOLS;

  /** Tools matching the search text, before the section filter. */
  private readonly searchMatches = computed(() => {
    const query = this.query().trim().toLowerCase();
    if (!query) return this.allTools;
    return this.allTools.filter((tool) => this.haystack(tool).includes(query));
  });

  protected readonly sectionChips = computed(() => {
    const matches = this.searchMatches();
    return [
      { value: 'all' as SectionFilter, label: this.i18n.t('tools.categories.all'), count: matches.length },
      ...SECTION_ORDER.map((section) => ({
        value: section as SectionFilter,
        label: this.i18n.t(TOOL_SECTION_LABEL[section]),
        count: matches.filter((tool) => tool.section === section).length,
      })),
    ];
  });

  /** Search results narrowed by the selected section. */
  private readonly filtered = computed<readonly Tool[]>(() => {
    const section = this.section();
    const matches = this.searchMatches();
    return section === 'all' ? matches : matches.filter((tool) => tool.section === section);
  });

  protected readonly groups = computed<readonly ToolGroup[]>(() => {
    const sections = this.section() === 'all' ? SECTION_ORDER : [this.section() as ToolSection];
    return sections
      .map((entry) => ({
        section: entry,
        labelKey: TOOL_SECTION_LABEL[entry],
        tools: this.filtered().filter((tool) => tool.section === entry),
      }))
      .filter((group) => group.tools.length > 0);
  });

  protected readonly resultCount = computed(() =>
    this.i18n.t('tools.resultCount', { count: this.filtered().length }),
  );

  protected readonly hasResults = computed(() => this.filtered().length > 0);

  protected setQuery(value: string): void {
    this.query.set(value);
  }

  protected setSection(value: SectionFilter): void {
    this.section.set(value);
  }

  protected resetFilters(): void {
    this.query.set('');
    this.section.set('all');
  }

  protected open(tool: Tool): void {
    const route = toolRouteFor(tool.id);
    void this.router.navigate([route ?? `/tools/${tool.id}`]);
  }

  private haystack(tool: Tool): string {
    return [
      tool.id,
      this.i18n.t(tool.nameKey),
      this.i18n.t(tool.descKey),
      ...(tool.keywords ?? []),
    ]
      .join(' ')
      .toLowerCase();
  }
}
