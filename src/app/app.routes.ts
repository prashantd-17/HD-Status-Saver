import { Routes } from '@angular/router';

import { AppShell } from './layout/app-shell';

/**
 * Every destination is lazy-loaded so the initial bundle only contains the shell.
 * The immersive media preview sits outside the shell: it owns the full viewport and
 * deliberately has no navigation chrome.
 */
export const routes: Routes = [
  {
    path: '',
    component: AppShell,
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'home' },
      {
        path: 'home',
        title: 'HD Status Saver',
        loadComponent: () => import('./features/home/home.page').then((m) => m.HomePage),
      },
      {
        path: 'statuses',
        title: 'Statuses · HD Status Saver',
        loadComponent: () =>
          import('./features/statuses/statuses.page').then((m) => m.StatusesPage),
      },
      {
        path: 'create',
        title: 'Create · HD Status Saver',
        loadComponent: () =>
          import('./features/create/create-studio.page').then((m) => m.CreateStudioPage),
      },
      {
        path: 'library',
        title: 'Library · HD Status Saver',
        loadComponent: () =>
          import('./features/library/library.page').then((m) => m.LibraryPage),
      },
      {
        path: 'tools',
        title: 'Tools · HD Status Saver',
        loadComponent: () => import('./features/tools/tools.page').then((m) => m.ToolsPage),
      },
      {
        path: 'tools/:toolId',
        title: 'Tool · HD Status Saver',
        loadComponent: () =>
          import('./features/tools/tool-detail.page').then((m) => m.ToolDetailPage),
      },
      {
        path: 'settings',
        title: 'Settings · HD Status Saver',
        loadComponent: () =>
          import('./features/settings/settings.page').then((m) => m.SettingsPage),
      },
      {
        path: 'settings/language',
        title: 'Language · HD Status Saver',
        loadComponent: () =>
          import('./features/settings/language.page').then((m) => m.LanguagePage),
      },
    ],
  },
  {
    path: 'preview/:itemId',
    title: 'Preview · HD Status Saver',
    loadComponent: () =>
      import('./features/preview/media-preview.page').then((m) => m.MediaPreviewPage),
  },
  { path: '**', redirectTo: '' },
];
