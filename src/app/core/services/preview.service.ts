import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';

import type { MediaItem } from '../models/media.model';

/**
 * Opens the immersive preview with the list the user was looking at, so previous/next
 * stay inside the current tab or filter instead of jumping across the whole library.
 * The id list travels in router state and survives back/forward navigation.
 */
@Injectable({ providedIn: 'root' })
export class PreviewService {
  private readonly router = inject(Router);

  open(item: MediaItem, ids?: readonly string[]): void {
    const state = ids?.length ? { ids: [...ids] } : undefined;
    void this.router.navigate(['/preview', item.id], { state });
  }
}
