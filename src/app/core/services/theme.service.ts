import { DestroyRef, Injectable, computed, effect, inject, signal } from '@angular/core';

import { STORAGE_KEYS } from '../constants';
import { StorageService } from './storage.service';

export type ThemeMode = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';
export type TextScale = 'small' | 'default' | 'large';

/**
 * Theme + text scaling.
 * `data-theme` drives every colour token; `data-text-scale` drives the root font size,
 * so a low-vision user gets larger type without the layout breaking.
 */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly storage = inject(StorageService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly _mode = signal<ThemeMode>(this.readMode());
  private readonly _textScale = signal<TextScale>(this.readTextScale());
  private readonly systemPrefersDark = signal(this.matchesDark());

  readonly mode = this._mode.asReadonly();
  readonly textScale = this._textScale.asReadonly();
  readonly resolved = computed<ResolvedTheme>(() => {
    const mode = this._mode();
    if (mode === 'system') return this.systemPrefersDark() ? 'dark' : 'light';
    return mode;
  });
  readonly isDark = computed(() => this.resolved() === 'dark');

  constructor() {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (event: MediaQueryListEvent) => this.systemPrefersDark.set(event.matches);
    media.addEventListener('change', onChange);
    this.destroyRef.onDestroy(() => media.removeEventListener('change', onChange));

    effect(() => {
      const root = document.documentElement;
      root.setAttribute('data-theme', this.resolved());
      root.setAttribute('data-text-scale', this._textScale());
    });
  }

  setMode(mode: ThemeMode): void {
    this._mode.set(mode);
    this.storage.write(STORAGE_KEYS.theme, mode);
  }

  setTextScale(scale: TextScale): void {
    this._textScale.set(scale);
    this.storage.write(STORAGE_KEYS.textScale, scale);
  }

  /** Quick switch used by the top-bar toggle (system → opposite of the current look). */
  toggleTheme(): void {
    this.setMode(this.resolved() === 'dark' ? 'light' : 'dark');
  }

  private readMode(): ThemeMode {
    const saved = this.storage.read(STORAGE_KEYS.theme);
    return saved === 'light' || saved === 'dark' || saved === 'system' ? saved : 'system';
  }

  private readTextScale(): TextScale {
    const saved = this.storage.read(STORAGE_KEYS.textScale);
    return saved === 'small' || saved === 'large' ? saved : 'default';
  }

  private matchesDark(): boolean {
    return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  }
}
