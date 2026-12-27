import { useEffect, useState } from 'react';
import { api } from './api';

export interface VoicePlaybackState {
  isSpeaking: boolean;
  isLoading: boolean;
  activeId: string | null;
  currentText: string;
  rate: number;
  autoSpeak: boolean;
}

type Listener = (state: VoicePlaybackState) => void;

const STORAGE_RATE = 'tg_web_tts_rate';
const STORAGE_AUTO_SPEAK = 'tg_web_tts_auto';

let currentState: VoicePlaybackState = {
  isSpeaking: false,
  isLoading: false,
  activeId: null,
  currentText: '',
  rate: Number(typeof window !== 'undefined' ? localStorage.getItem(STORAGE_RATE) || '1.05' : '1.05') || 1.05,
  autoSpeak: typeof window !== 'undefined' ? localStorage.getItem(STORAGE_AUTO_SPEAK) !== '0' : true,
};

const listeners = new Set<Listener>();
const blobUrlCache = new Map<string, string>();
let activeAudio: HTMLAudioElement | null = null;
let activeAbort: AbortController | null = null;
let cachedVoices: SpeechSynthesisVoice[] = [];
let onFinishCallback: (() => void) | null = null;

function emit() {
  const snap = { ...currentState };
  listeners.forEach((fn) => fn(snap));
}

// Khởi động sớm danh sách giọng đọc trình duyệt phòng khi mất mạng cần fallback
if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  const loadVoices = () => {
    try {
      cachedVoices = window.speechSynthesis.getVoices() || [];
    } catch {
      cachedVoices = [];
    }
  };
  loadVoices();
  window.speechSynthesis.onvoiceschanged = loadVoices;
}

/**
 * Chuẩn hóa ký hiệu kỹ thuật IoT, số đo thập phân và Markdown sang Tiếng Việt đọc mượt tự nhiên
 */
export function normalizeVietnameseForSpeech(raw: string): string {
  if (!raw) return '';
  let s = raw;

  // Bỏ code block, markdown, ký hiệu trang trí
  s = s.replace(/```[\s\S]*?```/g, ' ');
  s = s.replace(/`([^`]+)`/g, '$1');
  s = s.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
  s = s.replace(/[*#_~>|•·⚡🌡️💧📊📶🤖⚠️✅❌🔔🔊📡🛡️💡🔥🌬️🌧️☀️🌙👋✨]/g, ' ');

  // Chuẩn hóa tên trạm & vi điều khiển
  s = s.replace(/\bTram\s*1\b/gi, 'Trạm 1');
  s = s.replace(/\bTram\s*2\b/gi, 'Trạm 2');
  s = s.replace(/\bPICO[\s-]*1\b/gi, 'Pi cô 1');
  s = s.replace(/\bPico\s*2\s*W\b/gi, 'Pi cô 2 đúp lơ vê');
  s = s.replace(/\bESP32[\s-]*1\b/gi, 'E Ét Pê 32 một');
  s = s.replace(/\bESP32\b/gi, 'E Ét Pê 32');
  s = s.replace(/\bNodeMCU\b/gi, 'Nốt Em Xi U');
  s = s.replace(/\bThermoGuard\b/gi, 'Thơ mô Gát');

  // Đơn vị đo lường & số thập phân
  s = s.replace(/-\s*(\d+)\s*dBm\b/gi, 'âm $1 đê bê em');
  s = s.replace(/\bdBm\b/gi, 'đê bê em');
  s = s.replace(/(\d+)[.,](\d+)\s*°\s*C\b/gi, '$1 phẩy $2 độ C');
  s = s.replace(/(\d+)\s*°\s*C\b/gi, '$1 độ C');
  s = s.replace(/°C/g, ' độ C');
  s = s.replace(/(\d+)[.,](\d+)\s*%/g, '$1 phẩy $2 phần trăm');
  s = s.replace(/(\d+)\s*%/g, '$1 phần trăm');
  s = s.replace(/\b(\d+)\.(\d)\b/g, '$1 phẩy $2');

  // Thuật ngữ cảm biến & mạng
  s = s.replace(/\bTDS\b/gi, 'Tê Đê Ét');
  s = s.replace(/\bppm\b/gi, 'pê pê em');
  s = s.replace(/\bSHT30\b/gi, 'Ét Hát Tê 30');
  s = s.replace(/\bDS18B20\b/gi, 'Đê Ét 18 Bê 20');
  s = s.replace(/\bDHT11\b/gi, 'Đê Hát Tê 11');
  s = s.replace(/\bNEO-6M\b/gi, 'Nê ô 6 Em');
  s = s.replace(/\bSSD1306\b/gi, 'Ét Ét Đê 1306');
  s = s.replace(/\bMKE-S02\b/gi, 'quang trở ánh sáng');
  s = s.replace(/\bHMAC-SHA256\b/gi, 'Hát Mắc Ét Hát A 256');
  s = s.replace(/\bMQTT\b/gi, 'Em Quy Tê Tê');
  s = s.replace(/\bIFTTT\b/gi, 'tự động hóa thông minh');
  s = s.replace(/\bOLED\b/gi, 'màn hình Ô Lét');
  s = s.replace(/\bLED\b/gi, 'đèn Lét');
  s = s.replace(/\bGPIO\s*(\d+)\b/gi, 'chân G P I O $1');
  s = s.replace(/\bGP(\d+)\b/gi, 'chân G P $1');
  s = s.replace(/\bGPS\b/gi, 'Gi Pê Ét');
  s = s.replace(/\bGIS\b/gi, 'bản đồ số');
  s = s.replace(/\bOTA\b/gi, 'Ô Tê A');
  s = s.replace(/\bWi-Fi\b/gi, 'oai phai');
  s = s.replace(/\bWiFi\b/gi, 'oai phai');
  s = s.replace(/\bTINH KHIET\b/gi, 'tinh khiết');
  s = s.replace(/\bTRUNG BINH\b/gi, 'trung bình');
  s = s.replace(/\bCAN LOC\b/gi, 'cần lọc');
  s = s.replace(/\bO NHIEM\b/gi, 'ô nhiễm');
  s = s.replace(/\bONLINE\b/gi, 'trực tuyến');
  s = s.replace(/\bOFFLINE\b/gi, 'ngoại tuyến');
  s = s.replace(/\bAUTO\b/gi, 'tự động');
  s = s.replace(/--/g, 'chưa có số đo');

  s = s.replace(/\r?\n+/g, '. ');
  s = s.replace(/\s*[—–]\s*/g, ', ');
  s = s.replace(/\.{2,}/g, '.');
  s = s.replace(/\s{2,}/g, ' ').trim();
  return s;
}

function pickBestBrowserVietnameseVoice(): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const list = cachedVoices.length > 0 ? cachedVoices : window.speechSynthesis.getVoices();
  const viList = list.filter((v) => v.lang.toLowerCase().startsWith('vi'));
  if (viList.length === 0) return null;

  // Ưu tiên giọng Neural tự nhiên: Microsoft HoaiMy / NamMinh Online -> Google Tiếng Việt -> Linh (macOS)
  return (
    viList.find((v) => /hoaimy|namminh|natural/i.test(v.name)) ||
    viList.find((v) => /google/i.test(v.name)) ||
    viList.find((v) => /linh/i.test(v.name)) ||
    viList[0]
  );
}

export function stopVietnameseSpeech() {
  onFinishCallback = null;
  if (activeAbort) {
    try {
      activeAbort.abort();
    } catch {}
    activeAbort = null;
  }
  if (activeAudio) {
    try {
      activeAudio.pause();
      activeAudio.currentTime = 0;
    } catch {}
    activeAudio = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {}
  }
  if (currentState.isSpeaking || currentState.isLoading || currentState.activeId) {
    currentState = {
      ...currentState,
      isSpeaking: false,
      isLoading: false,
      activeId: null,
      currentText: '',
    };
    emit();
  }
}

export function setVietnameseVoiceRate(rate: number) {
  const clamped = Math.max(0.85, Math.min(1.35, Number(rate.toFixed(2))));
  currentState = { ...currentState, rate: clamped };
  if (typeof window !== 'undefined') {
    localStorage.setItem(STORAGE_RATE, String(clamped));
  }
  if (activeAudio) {
    activeAudio.playbackRate = clamped;
  }
  emit();
}

export function setVietnameseAutoSpeak(enabled: boolean) {
  currentState = { ...currentState, autoSpeak: enabled };
  if (typeof window !== 'undefined') {
    localStorage.setItem(STORAGE_AUTO_SPEAK, enabled ? '1' : '0');
  }
  if (!enabled) {
    stopVietnameseSpeech();
  } else {
    emit();
  }
}

function fallbackBrowserSpeak(cleanText: string, id: string, onEnd?: () => void) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    currentState = { ...currentState, isSpeaking: false, isLoading: false, activeId: null };
    emit();
    onEnd?.();
    return;
  }

  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(cleanText);
    utter.lang = 'vi-VN';
    utter.rate = currentState.rate;
    utter.pitch = 1.0;
    const best = pickBestBrowserVietnameseVoice();
    if (best) utter.voice = best;

    utter.onstart = () => {
      currentState = { ...currentState, isLoading: false, isSpeaking: true, activeId: id, currentText: cleanText };
      emit();
    };
    const finish = () => {
      currentState = { ...currentState, isLoading: false, isSpeaking: false, activeId: null, currentText: '' };
      emit();
      onEnd?.();
    };
    utter.onend = finish;
    utter.onerror = finish;
    window.speechSynthesis.speak(utter);
  } catch {
    currentState = { ...currentState, isSpeaking: false, isLoading: false, activeId: null };
    emit();
    onEnd?.();
  }
}

/**
 * Đọc Tiếng Việt tự nhiên chất lượng cao qua Cloud Neural TTS (/api/tts/speak) + tự động fallback trình duyệt
 */
export async function speakVietnameseText(
  rawText: string,
  options?: { id?: string; onEnd?: () => void }
): Promise<void> {
  if (typeof window === 'undefined') return;
  const clean = normalizeVietnameseForSpeech(rawText);
  if (!clean) return;

  const id = options?.id || `tts-${Date.now()}`;

  // Nếu bấm lại đúng đoạn đang phát -> dừng đọc (toggle)
  if ((currentState.isSpeaking || currentState.isLoading) && currentState.activeId === id) {
    stopVietnameseSpeech();
    return;
  }

  stopVietnameseSpeech();
  onFinishCallback = options?.onEnd || null;

  currentState = {
    ...currentState,
    isLoading: true,
    isSpeaking: false,
    activeId: id,
    currentText: clean,
  };
  emit();

  try {
    let blobUrl = blobUrlCache.get(clean);

    if (!blobUrl) {
      const ctrl = new AbortController();
      activeAbort = ctrl;
      const resp = await fetch(`${api.baseUrl}/api/tts/speak`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: clean }),
        signal: ctrl.signal,
      });

      if (!resp.ok) {
        throw new Error(`TTS HTTP ${resp.status}`);
      }

      const blob = await resp.blob();
      if (blob.size < 200) {
        throw new Error('Empty audio stream');
      }

      if (blobUrlCache.size >= 40) {
        const firstKey = blobUrlCache.keys().next().value;
        if (firstKey) {
          const oldUrl = blobUrlCache.get(firstKey);
          if (oldUrl) URL.revokeObjectURL(oldUrl);
          blobUrlCache.delete(firstKey);
        }
      }
      blobUrl = URL.createObjectURL(blob);
      blobUrlCache.set(clean, blobUrl);
    }

    // Kiểm tra xem người dùng có bấm dừng trong lúc đang tải không
    if (currentState.activeId !== id) return;

    const audio = new Audio(blobUrl);
    audio.playbackRate = currentState.rate;
    activeAudio = audio;

    audio.onplay = () => {
      currentState = { ...currentState, isLoading: false, isSpeaking: true, activeId: id, currentText: clean };
      emit();
    };

    const handleComplete = () => {
      if (activeAudio === audio) activeAudio = null;
      const cb = onFinishCallback;
      onFinishCallback = null;
      currentState = { ...currentState, isLoading: false, isSpeaking: false, activeId: null, currentText: '' };
      emit();
      cb?.();
    };

    audio.onended = handleComplete;
    audio.onerror = () => {
      if (activeAudio === audio) activeAudio = null;
      fallbackBrowserSpeak(clean, id, options?.onEnd);
    };

    await audio.play();
  } catch (err: any) {
    if (err?.name === 'AbortError') return;
    fallbackBrowserSpeak(clean, id, options?.onEnd);
  }
}

export function getVietnameseVoiceState(): VoicePlaybackState {
  return currentState;
}

export function useVietnameseVoice() {
  const [state, setState] = useState<VoicePlaybackState>(currentState);

  useEffect(() => {
    const listener: Listener = (next) => setState(next);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  return {
    ...state,
    speak: speakVietnameseText,
    stop: stopVietnameseSpeech,
    setRate: setVietnameseVoiceRate,
    setAutoSpeak: setVietnameseAutoSpeak,
  };
}
