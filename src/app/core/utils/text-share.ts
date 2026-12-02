/** Browser-side text sharing: Web Share when the platform has it, clipboard otherwise. */
export async function shareTextFallback(text: string, subject?: string): Promise<boolean> {
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  try {
    if (nav?.share) {
      await nav.share(subject ? { title: subject, text } : { text });
      return true;
    }
  } catch {
    /* user cancelled or share rejected — fall through to the clipboard */
  }
  try {
    if (nav?.clipboard) {
      await nav.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* clipboard blocked */
  }
  return false;
}
