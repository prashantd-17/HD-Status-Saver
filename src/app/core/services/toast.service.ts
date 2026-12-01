import { Injectable, signal } from '@angular/core';

import type { TranslationKey } from '../../i18n/translations/en';
import type { TranslationParams } from '../../i18n/translation.service';

export type ToastTone = 'success' | 'error' | 'info';

export interface ToastMessage {
  readonly id: number;
  readonly key: TranslationKey;
  readonly params?: TranslationParams;
  readonly tone: ToastTone;
}

let nextId = 1;

/**
 * Non-blocking feedback. Messages are stored as translation keys so that a toast
 * stays correct if the user switches language while it is on screen.
 */
@Injectable({ providedIn: 'root' })
export class ToastService {
  private readonly timers = new Map<number, ReturnType<typeof setTimeout>>();
  readonly messages = signal<readonly ToastMessage[]>([]);

  show(key: TranslationKey, options: { tone?: ToastTone; params?: TranslationParams } = {}): void {
    const toast: ToastMessage = {
      id: nextId++,
      key,
      params: options.params,
      tone: options.tone ?? 'success',
    };

    this.messages.update((current) => [...current.slice(-2), toast]);
    this.timers.set(
      toast.id,
      setTimeout(() => this.dismiss(toast.id), 3600),
    );
  }

  dismiss(id: number): void {
    const timer = this.timers.get(id);
    if (timer) {
      clearTimeout(timer);
      this.timers.delete(id);
    }
    this.messages.update((current) => current.filter((toast) => toast.id !== id));
  }
}
