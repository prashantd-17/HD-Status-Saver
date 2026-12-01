import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { ToastService, type ToastTone } from '../../../core/services/toast.service';
import { TranslationService } from '../../../i18n/translation.service';
import type { IconName } from '../../icons';
import { AppIcon } from '../icon/app-icon';

/** Global toast host. Mounted once in the app shell. */
@Component({
  selector: 'hds-toast-stack',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AppIcon],
  template: `
    <div class="toasts" role="status" aria-live="polite" aria-atomic="false">
      @for (message of toasts.messages(); track message.id) {
        <div class="toast" [attr.data-tone]="message.tone">
          <hds-icon class="toast__icon" [name]="iconFor(message.tone)" [size]="18" />
          <p class="toast__text">{{ i18n.t(message.key, message.params) }}</p>
          <button
            type="button"
            class="toast__close"
            [attr.aria-label]="i18n.t('common.close')"
            (click)="toasts.dismiss(message.id)"
          >
            <hds-icon name="close" [size]="14" />
          </button>
        </div>
      }
    </div>
  `,
  styleUrl: './toast-stack.scss',
})
export class ToastStack {
  protected readonly toasts = inject(ToastService);
  protected readonly i18n = inject(TranslationService);

  protected iconFor(tone: ToastTone): IconName {
    switch (tone) {
      case 'error':
        return 'alert';
      case 'info':
        return 'info';
      default:
        return 'select';
    }
  }
}
