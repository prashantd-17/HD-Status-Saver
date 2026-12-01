import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';

import { AppIcon } from '../icon/app-icon';

/**
 * Search input used on Statuses, Library and Tools. 16px text prevents iOS zoom,
 * and the clear action is a real button for keyboard and screen-reader users.
 */
@Component({
  selector: 'hds-search-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AppIcon],
  template: `
    <div class="search" role="search">
      <hds-icon class="search__icon" name="search" [size]="18" />
      <input
        #input
        class="search__input"
        type="search"
        autocomplete="off"
        enterkeyhint="search"
        [value]="value()"
        [attr.placeholder]="placeholder()"
        [attr.aria-label]="ariaLabel() || placeholder()"
        (input)="onInput($event)"
      />
      @if (value()) {
        <button
          type="button"
          class="search__clear"
          [attr.aria-label]="clearLabel()"
          (click)="clear(input)"
        >
          <hds-icon name="close" [size]="15" />
        </button>
      }
    </div>
  `,
  styleUrl: './search-field.scss',
})
export class SearchField {
  readonly value = model<string>('');
  readonly placeholder = input<string>('');
  readonly ariaLabel = input<string>('');
  readonly clearLabel = input('Clear');

  protected onInput(event: Event): void {
    this.value.set((event.target as HTMLInputElement).value);
  }

  protected clear(input: HTMLInputElement): void {
    this.value.set('');
    input.focus();
  }
}
