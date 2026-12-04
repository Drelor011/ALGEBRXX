// Воспроизведение голосового сообщения: кнопка play/pause, «волна» с подсветкой
// проигранной части и длительность (webm-файлы из MediaRecorder её не сообщают).
import { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { VoicePlayer } from '../lib/audio';
import { fmtDuration } from '../lib/util';
import { toast } from '../store/app';

const BAR_COUNT = 32;

export default function VoiceMessage({ msg }) {
  const [progress, setProgress] = useState(0);
  const [playing, setPlaying] = useState(false);
  const playerRef = useRef(null);

  // Смена вложения (например, замена временного адреса окончательным) сбрасывает плеер.
  useEffect(() => {
    setProgress(0);
    setPlaying(false);
    return () => {
      playerRef.current?.dispose();
      playerRef.current = null;
    };
  }, [msg.mediaUrl]);

  const durationMs = msg.meta?.durationMs ?? 0;
  const levels = msg.meta?.waveform?.length === BAR_COUNT ? msg.meta.waveform : new Array(BAR_COUNT).fill(0.35);
  const playedBars = progress * BAR_COUNT;

  const toggle = async () => {
    if (!msg.mediaUrl) {
      toast('Голосовое сообщение недоступно', 'error');
      return;
    }
    playerRef.current ??= new VoicePlayer(msg.mediaUrl, durationMs, {
      onProgress: setProgress,
      onState: (state) => setPlaying(state === 'playing'),
    });
    try {
      await playerRef.current.toggle();
    } catch {
      toast('Не удалось воспроизвести сообщение', 'error');
    }
  };

  return (
    <div className="voice">
      <button type="button" className="voice__toggle" aria-label={playing ? 'Пауза' : 'Слушать голосовое сообщение'} onClick={toggle}>
        {playing ? <Pause size={18} /> : <Play size={18} style={{ marginLeft: 2 }} />}
      </button>
      <div className="voice__bars" aria-hidden="true">
        {levels.map((level, i) => (
          <span key={i} className={`voice__bar${i < playedBars ? ' voice__bar--played' : ''}`} style={{ height: `${Math.max(10, Math.round(level * 28))}px` }} />
        ))}
      </div>
      <span className="voice__time">{fmtDuration(durationMs)}</span>
    </div>
  );
}
