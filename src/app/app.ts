import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';

import { ToastStack } from './shared/ui/toast-stack/toast-stack';

/**
 * Root component. Chrome lives in `AppShell`, but the toast host sits here so feedback
 * also reaches routes outside the shell (the immersive media preview).
 */
@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, ToastStack],
  template: `<router-outlet />
    <hds-toast-stack />`,
})
export class App {}
