import { audioEngine } from '@/lib/audio/engine';

/**
 * Lets the page make sound later, from inside a tap. iPhones (and installed
 * web apps) only allow sound to start from a tap on that page, which a room's
 * session, started by the host's phone, never is. Playing a moment of silence
 * and waking the audio engine during the Join tap counts as that tap, so the
 * session's own recording can usually start by itself when the host starts it.
 *
 * Call synchronously from the tap's handler: anything after an await has
 * already lost the tap. Never throws; where it doesn't help, the room still
 * shows "Tap to listen".
 */
export function unlockAudio(): void {
  if (typeof window === 'undefined') return;
  try {
    const silence = new Audio(SILENT_WAV);
    silence.volume = 0;
    void silence.play().catch(() => undefined);
  } catch {
    // No audio element: nothing to unlock.
  }
  try {
    void audioEngine.resume().catch(() => false);
  } catch {
    // No Web Audio: nothing to wake.
  }
}

/** A tenth of a second of silence: 8 kHz, 8-bit mono WAV, as a data URI. */
const SILENT_WAV = (() => {
  const samples = 800;
  const bytes = new Uint8Array(44 + samples);
  const view = new DataView(bytes.buffer);
  const ascii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) bytes[offset + i] = text.charCodeAt(i);
  };
  ascii(0, 'RIFF');
  view.setUint32(4, 36 + samples, true);
  ascii(8, 'WAVE');
  ascii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, 8000, true); // sample rate
  view.setUint32(28, 8000, true); // byte rate
  view.setUint16(32, 1, true); // block align
  view.setUint16(34, 8, true); // bits per sample
  ascii(36, 'data');
  view.setUint32(40, samples, true);
  bytes.fill(128, 44); // 8-bit silence sits at the midpoint
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return `data:audio/wav;base64,${typeof btoa === 'function' ? btoa(binary) : ''}`;
})();
