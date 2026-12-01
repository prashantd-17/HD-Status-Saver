import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';

/** Accessible switch: role="switch", real 48px hit area, visible focus ring. */
@Component({
  selector: 'hds-toggle',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button
      type="button"
      role="switch"
      class="toggle"
      [class.is-on]="checked()"
      [attr.aria-checked]="checked()"
      [attr.aria-label]="label()"
      [disabled]="disabled()"
      (click)="toggle()"
    >
      <span class="toggle__track"><span class="toggle__thumb"></span></span>
    </button>
  `,
  styleUrl: './toggle.scss',
})
export class Toggle {
  readonly checked = model.required<boolean>();
  readonly label = input.required<string>();
  readonly disabled = input(false);

  protected toggle(): void {
    this.checked.set(!this.checked());
  }
}
