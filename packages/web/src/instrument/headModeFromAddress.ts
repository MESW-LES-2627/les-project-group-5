/**
 * True when the address asks for head mode with `?play=head` (US-E7-02).
 * Only for trying head mode until the "Play with" option in Settings (US-E7-03) replaces it.
 */
export function headModeFromAddress(search: string): boolean {
  return new URLSearchParams(search).get('play') === 'head';
}
