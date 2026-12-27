// Web Audio API Alert Chime + Cloud Neural Vietnamese Voice Engine
import { speakVietnameseText, stopVietnameseSpeech } from './vietnameseVoice';

export function playAlertChime(severity: 'danger' | 'info' = 'danger') {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const freqs = severity === 'danger' ? [880, 660, 880] : [523.25, 659.25];
    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = severity === 'danger' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.16);
      gain.gain.setValueAtTime(0.001, now + idx * 0.16);
      gain.gain.exponentialRampToValueAtTime(0.16, now + idx * 0.16 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.16 + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.16);
      osc.stop(now + idx * 0.16 + 0.15);
    });
  } catch {
    // Browser autoplay policy may block before user gesture
  }
}

export function speakVietnamese(text: string, id?: string) {
  void speakVietnameseText(text, { id });
}

export function stopSpeakingVietnamese() {
  stopVietnameseSpeech();
}

export function triggerDangerVoiceAlert(message: string) {
  playAlertChime('danger');
  setTimeout(() => {
    void speakVietnameseText(message, { id: 'alert-voice' });
  }, 420);
}
