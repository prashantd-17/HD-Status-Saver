import { ChangeDetectionStrategy, Component, input, model, output } from '@angular/core';
import { IonModal } from '@ionic/angular/standalone';

import { Button } from '../button/button';

export type DialogTone = 'primary' | 'danger';

/**
 * Confirmation / short-form dialog. Destructive actions always describe the
 * consequence before the user commits.
 */
@Component({
  selector: 'hds-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonModal, Button],
  template: `
    <ion-modal
      class="hds-modal hds-modal--dialog"
      [isOpen]="open()"
      [backdropDismiss]="dismissible()"
      [keyboardClose]="dismissible()"
      (didDismiss)="onDismissed()"
    >
      <ng-template>
        <div class="dialog" role="dialog" [attr.aria-label]="title()">
          <h2 class="dialog__title">{{ title() }}</h2>
          @if (message()) {
            <p class="dialog__message">{{ message() }}</p>
          }
          <div class="dialog__content">
            <ng-content />
          </div>
          <div class="dialog__actions">
            <hds-button variant="secondary" (pressed)="cancel.emit()">
              {{ cancelLabel() }}
            </hds-button>
            <hds-button [variant]="tone() === 'danger' ? 'danger' : 'primary'" (pressed)="confirm.emit()">
              {{ confirmLabel() }}
            </hds-button>
          </div>
        </div>
      </ng-template>
    </ion-modal>
  `,
  styleUrl: './dialog.scss',
})
export class Dialog {
  readonly open = model.required<boolean>();
  readonly title = input.required<string>();
  readonly message = input<string>('');
  readonly confirmLabel = input.required<string>();
  readonly cancelLabel = input.required<string>();
  readonly tone = input<DialogTone>('primary');
  readonly dismissible = input(true);

  readonly confirm = output<void>();
  readonly cancel = output<void>();

  protected onDismissed(): void {
    this.open.set(false);
    this.cancel.emit();
  }
}
