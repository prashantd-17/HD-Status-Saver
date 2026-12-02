import { Routes } from '@angular/router';

import { AppShell } from './layout/app-shell';

/**
 * Every destination is lazy-loaded so the initial bundle only contains the shell.
 * The immersive media preview sits outside the shell: it owns the full viewport and
 * deliberately has no navigation chrome.
 */
export const routes: Routes = [
  {
    path: 'onboarding',
    title: 'Welcome · HD Status Saver',
    loadComponent: () =>
      import('./features/onboarding/onboarding.page').then((m) => m.OnboardingPage),
  },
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
        path: 'library/collections',
        title: 'Collections · HD Status Saver',
        loadComponent: () =>
          import('./features/library/collections.page').then((m) => m.CollectionsPage),
      },
      {
        path: 'library/trash',
        title: 'Recently deleted · HD Status Saver',
        loadComponent: () => import('./features/library/trash.page').then((m) => m.TrashPage),
      },
      {
        path: 'library/downloads',
        title: 'Downloads · HD Status Saver',
        loadComponent: () =>
          import('./features/library/downloads.page').then((m) => m.DownloadsPage),
      },
      {
        path: 'settings/preferences',
        title: 'Preferences · HD Status Saver',
        loadComponent: () =>
          import('./features/settings/preferences.page').then((m) => m.PreferencesPage),
      },
      {
        path: 'settings/storage',
        title: 'Storage · HD Status Saver',
        loadComponent: () => import('./features/settings/storage.page').then((m) => m.StoragePage),
      },
      {
        path: 'settings/privacy',
        title: 'Privacy · HD Status Saver',
        loadComponent: () => import('./features/settings/privacy.page').then((m) => m.PrivacyPage),
      },
      {
        path: 'settings/help',
        title: 'Help · HD Status Saver',
        loadComponent: () => import('./features/settings/help.page').then((m) => m.HelpPage),
      },
      {
        path: 'settings/about',
        title: 'About · HD Status Saver',
        // Same page as Help, focused on its About card: one source of truth for the FAQ and
        // the build information.
        data: { focus: 'about' },
        loadComponent: () => import('./features/settings/help.page').then((m) => m.HelpPage),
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
        path: 'studio/photo',
        title: 'Photo editor · HD Status Saver',
        loadComponent: () =>
          import('./features/studio/photo-editor/photo-editor.page').then(
            (m) => m.PhotoEditorPage,
          ),
      },
      {
        path: 'studio/status',
        title: 'Status creator · HD Status Saver',
        data: { mode: 'status' },
        loadComponent: () =>
          import('./features/studio/scene-studio/scene-studio.page').then(
            (m) => m.SceneStudioPage,
          ),
      },
      {
        path: 'studio/quote',
        title: 'Quote card · HD Status Saver',
        data: { mode: 'quote' },
        loadComponent: () =>
          import('./features/studio/scene-studio/scene-studio.page').then(
            (m) => m.SceneStudioPage,
          ),
      },
      {
        path: 'studio/meme',
        title: 'Meme · HD Status Saver',
        data: { mode: 'meme' },
        loadComponent: () =>
          import('./features/studio/scene-studio/scene-studio.page').then(
            (m) => m.SceneStudioPage,
          ),
      },
      {
        path: 'studio/collage',
        title: 'Collage · HD Status Saver',
        loadComponent: () =>
          import('./features/studio/collage-maker/collage-maker.page').then(
            (m) => m.CollageMakerPage,
          ),
      },
      {
        path: 'studio/resize',
        title: 'Resize · HD Status Saver',
        data: { mode: 'resize' },
        loadComponent: () =>
          import('./features/studio/image-tools/image-tools.page').then((m) => m.ImageToolsPage),
      },
      {
        path: 'studio/compress',
        title: 'Compress · HD Status Saver',
        data: { mode: 'compress' },
        loadComponent: () =>
          import('./features/studio/image-tools/image-tools.page').then((m) => m.ImageToolsPage),
      },
      {
        path: 'studio/convert',
        title: 'Convert · HD Status Saver',
        data: { mode: 'convert' },
        loadComponent: () =>
          import('./features/studio/image-tools/image-tools.page').then((m) => m.ImageToolsPage),
      },
      {
        path: 'studio/video',
        title: 'Video studio · HD Status Saver',
        loadComponent: () =>
          import('./features/studio/video-studio/video-studio.page').then(
            (m) => m.VideoStudioPage,
          ),
      },
      {
        path: 'smart',
        loadComponent: () => import('./features/smart/smart-home.page').then((m) => m.SmartHomePage),
      },
      {
        path: 'smart/ocr',
        loadComponent: () => import('./features/smart/smart-ocr.page').then((m) => m.SmartOcrPage),
      },
      {
        path: 'smart/captions',
        data: { mode: 'captions' },
        loadComponent: () =>
          import('./features/smart/smart-captions.page').then((m) => m.SmartCaptionsPage),
      },
      {
        path: 'smart/description',
        data: { mode: 'description' },
        loadComponent: () =>
          import('./features/smart/smart-captions.page').then((m) => m.SmartCaptionsPage),
      },
      {
        path: 'smart/hashtags',
        loadComponent: () =>
          import('./features/smart/smart-hashtags.page').then((m) => m.SmartHashtagsPage),
      },
      {
        path: 'smart/enhance',
        loadComponent: () =>
          import('./features/smart/smart-enhance.page').then((m) => m.SmartEnhancePage),
      },
      {
        path: 'smart/background',
        loadComponent: () =>
          import('./features/smart/smart-background.page').then((m) => m.SmartBackgroundPage),
      },
      {
        path: 'smart/info',
        loadComponent: () => import('./features/smart/smart-info.page').then((m) => m.SmartInfoPage),
      },
      {
        path: 'smart/search',
        title: 'Search · HD Status Saver',
        loadComponent: () =>
          import('./features/smart/smart-search.page').then((m) => m.SmartSearchPage),
      },
      {
        path: 'smart/import',
        title: 'Import · HD Status Saver',
        loadComponent: () =>
          import('./features/smart/smart-import.page').then((m) => m.SmartImportPage),
      },
      {
        path: 'smart/vault',
        title: 'Private vault · HD Status Saver',
        loadComponent: () =>
          import('./features/smart/smart-vault.page').then((m) => m.SmartVaultPage),
      },
      {
        path: 'smart/assistant',
        loadComponent: () =>
          import('./features/smart/smart-assistant.page').then((m) => m.SmartAssistantPage),
      },
      {
        path: 'studio/merge',
        title: 'Merge videos · HD Status Saver',
        data: { mode: 'merge' },
        loadComponent: () =>
          import('./features/studio/video-studio/video-studio.page').then(
            (m) => m.VideoStudioPage,
          ),
      },
      {
        path: 'studio/gif',
        title: 'GIF creator · HD Status Saver',
        data: { mode: 'gif' },
        loadComponent: () =>
          import('./features/studio/video-studio/video-studio.page').then(
            (m) => m.VideoStudioPage,
          ),
      },
      {
        path: 'studio/convert',
        title: 'Video converter · HD Status Saver',
        data: { mode: 'convert' },
        loadComponent: () =>
          import('./features/studio/video-studio/video-studio.page').then(
            (m) => m.VideoStudioPage,
          ),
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
