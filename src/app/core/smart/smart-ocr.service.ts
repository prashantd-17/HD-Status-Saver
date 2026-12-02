import { Injectable } from '@angular/core';
import { Capacitor } from '@capacitor/core';

import { StatusSaver } from '../native/status-saver.plugin';

/**
 * On-device OCR, Android only.
 *
 * The Android build uses ML Kit's **bundled** text recognition (Latin + Devanagari), which
 * runs fully offline — the model ships inside the APK, so nothing is downloaded at first use
 * and no image ever leaves the device.
 *
 * Verified coverage for those two models is English (Latin) and Hindi/Marathi (Devanagari).
 * Bengali, Telugu, Tamil, Gujarati, Kannada, Malayalam, Punjabi and Urdu are **not** covered
 * by the selected engine; the page lists them as unsupported instead of producing garbage.
 * The browser build has no OCR engine at all and says so.
 */
export interface OcrOutcome {
  readonly text: string;
  readonly script: 'latin' | 'devanagari' | 'mixed' | 'unknown';
}

export const OCR_SUPPORTED_LANGUAGES = ['en', 'hi', 'mr'] as const;
export const OCR_UNSUPPORTED_LANGUAGES = ['bn', 'te', 'ta', 'gu', 'kn', 'ml', 'pa', 'ur'] as const;

@Injectable({ providedIn: 'root' })
export class SmartOcrService {
  readonly available = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';

  async recognize(uri: string): Promise<OcrOutcome> {
    if (!this.available) throw new Error('OCR_UNAVAILABLE');
    const result = await StatusSaver.recognizeText({ uri });
    return { text: result.text, script: result.script };
  }
}
