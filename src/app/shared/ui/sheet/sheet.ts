import { ChangeDetectionStrategy, Component, inject, input, model, output } from '@angular/core';
import { IonModal } from '@ionic/angular/standalone';

import { TranslationService } from '../../../i18n/translation.service';
import { AppIcon } from '../icon/app-icon';

/**
 * Bottom sheet, built on Ionic's modal primitive (gesture, backdrop, focus handling and
 * dismissal semantics come for free). Geometry is controlled by the global
 * `.hds-modal--sheet` rules so every sheet in the app is identical.
 */
@Component({
  selector: 'hds-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonModal, AppIcon],
  template: `
    <ion-modal
      class="hds-modal hds-modal--sheet"
      [isOpen]="open()"
      [backdropDismiss]="dismissible()"
      [keyboardClose]="dismissible()"
      [showBackdrop]="true"
      (didDismiss)="onDismissed()"
    >
      <ng-template>
        <div class="sheet" [class.sheet--compact]="compact()">
          <header class="sheet__head">
            <span class="sheet__grip" aria-hidden="true"></span>
            <div class="sheet__titles">
              <h2 class="sheet__title">{{ title() }}</h2>
              @if (description()) {
                <p class="sheet__desc">{{ description() }}</p>
              }
            </div>
            <button
              type="button"
              class="sheet__close"
              [attr.aria-label]="i18n.t('common.close')"
              (click)="close()"
            >
              <hds-icon name="close" [size]="18" />
            </button>
          </header>

          <div class="sheet__body">
            <ng-content />
          </div>

          <div class="sheet__foot">
            <ng-content select="[sheetFooter]" />
          </div>
        </div>
      </ng-template>
    </ion-modal>
  `,
  styleUrl: './sheet.scss',
})
export class Sheet {
  protected readonly i18n = inject(TranslationService);

  readonly open = model.required<boolean>();
  readonly title = input.required<string>();
  readonly description = input<string>('');
  readonly dismissible = input(true);
  readonly compact = input(false);

  /** Emitted after the modal has finished closing (used to reset transient state). */
  readonly dismissed = output<void>();

  close(): void {
    this.open.set(false);
  }

  protected onDismissed(): void {
    this.open.set(false);
    this.dismissed.emit();
  }
}
