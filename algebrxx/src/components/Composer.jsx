// Поле ввода внизу чата: текст, подпись и отправка изображений, запись
// голосовых сообщений, эмодзи и стикеры. Черновик текста сохраняется
// при переключении между чатами.
import { useEffect, useRef, useState } from 'react';
import { Mic, Paperclip, SendHorizontal, Smile, Trash2, X } from 'lucide-react';
import { sendMessage, toast } from '../store/app';
import { prepareImage } from '../lib/image';
import { VoiceRecorder } from '../lib/audio';
import { fmtDuration, isImageFile } from '../lib/util';
import { LIMITS } from '../lib/config';
import Picker from './Picker';

const drafts = new Map();
const MIN_VOICE_MS = 500;
const MAX_INPUT_HEIGHT = 132;
const LIVE_BARS = 44;
// На телефоне Enter переносит строку — для отправки есть отдельная кнопка.
const enterToSend = () => typeof window !== 'undefined' && !window.matchMedia('(pointer: coarse)').matches;

export default function Composer({ conversationId }) {
  const [text, setText] = useState(() => drafts.get(conversationId) ?? '');
  const [attach, setAttach] = useState(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [sending, setSending] = useState(false);
  // Сразу после отправки кнопка на короткое время остаётся на месте: второй клик
  // по «Отправить» (двойное нажатие) не должен попадать в кнопку микрофона.
  const [justSent, setJustSent] = useState(false);
  const [recording, setRecording] = useState(null);
  const inputRef = useRef(null);
  const fileRef = useRef(null);
  const recorderRef = useRef(null);
  const tickRef = useRef(null);
  const limitRef = useRef(null);
  const sentTimerRef = useRef(null);

  useEffect(() => {
    drafts.set(conversationId, text);
  }, [conversationId, text]);

  // Поле растёт вместе с текстом до MAX_INPUT_HEIGHT, дальше прокручивается.
  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.style.height = 'auto';
    input.style.height = `${Math.min(input.scrollHeight, MAX_INPUT_HEIGHT)}px`;
  }, [text]);

  const clearAttach = () => {
    setAttach((current) => {
      if (current) URL.revokeObjectURL(current.url);
      return null;
    });
  };

  const releaseRecorder = async (send) => {
    const recorder = recorderRef.current;
    if (!recorder) return null;
    recorderRef.current = null;
    clearInterval(tickRef.current);
    clearTimeout(limitRef.current);
    const result = send ? await recorder.stop() : await recorder.cancel();
    setRecording(null);
    return result;
  };

  // Остановка записи при уходе из чата: несохранённая запись сбрасывается.
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearTimeout(sentTimerRef.current);
      releaseRecorder(false);
    };
  }, []);

  const submit = async () => {
    const body = text.trim();
    if (sending || recording || (!attach && !body)) return;
    // Поле освобождается сразу, до записи в базу: текст, введённый во время
    // отправки, не должен исчезнуть, а кнопка «Отправить» — подмениться микрофоном.
    const attached = attach;
    setText('');
    clearAttach();
    setSending(true);
    try {
      const payload = attached
        ? { type: 'image', body, blob: attached.blob, mimeType: attached.mimeType, meta: { width: attached.width, height: attached.height } }
        : { type: 'text', body };
      await sendMessage(conversationId, payload);
      setJustSent(true);
      clearTimeout(sentTimerRef.current);
      sentTimerRef.current = setTimeout(() => setJustSent(false), 400);
    } finally {
      setSending(false);
    }
  };

  const onKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && enterToSend()) {
      e.preventDefault();
      submit();
    }
  };

  const onFiles = async (files) => {
    const file = files?.[0];
    if (!file) return;
    if (!isImageFile(file)) {
      toast('Можно прикрепить только изображение', 'error');
      return;
    }
    if (file.size > LIMITS.imageMaxBytes) {
      toast(`Изображение слишком большое — не больше ${LIMITS.imageMaxBytes / 1024 / 1024} МБ`, 'error');
      return;
    }
    try {
      const { blob, width, height, mimeType } = await prepareImage(file);
      clearAttach();
      setAttach({ blob, url: URL.createObjectURL(blob), width, height, mimeType, name: file.name });
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const startRecording = async () => {
    if (recorderRef.current) return;
    const recorder = new VoiceRecorder({
      onLevel: (levels) => setRecording({ levels: levels.slice(-LIVE_BARS), elapsed: recorder.elapsed }),
    });
    try {
      await recorder.start();
    } catch {
      toast('Нет доступа к микрофону. Разрешите запись звука для приложения или сайта', 'error');
      return;
    }
    // Разрешение могли дать уже после ухода из чата — микрофон освобождаем.
    if (!mountedRef.current) {
      await recorder.cancel();
      return;
    }
    recorderRef.current = recorder;
    setRecording({ levels: [], elapsed: 0 });
    tickRef.current = setInterval(() => setRecording((current) => (current ? { ...current, elapsed: recorder.elapsed } : current)), 200);
    // Запись не может длиться дольше лимита: по его достижении сообщение отправляется само.
    limitRef.current = setTimeout(() => releaseRecorder(true).then((result) => {
      if (result) deliverVoice(result);
    }), LIMITS.voiceMaxMs);
  };

  const deliverVoice = (result) => {
    if (result.durationMs < MIN_VOICE_MS) {
      toast('Запись слишком короткая — удерживайте дольше', 'error');
      return;
    }
    return sendMessage(conversationId, {
      type: 'voice',
      blob: result.blob,
      mimeType: result.mimeType,
      meta: { durationMs: result.durationMs, waveform: result.waveform },
    });
  };

  const stopRecording = async () => deliverVoice(await releaseRecorder(true));

  const sendSticker = (stickerId) => sendMessage(conversationId, { type: 'sticker', stickerId });

  const insertEmoji = (emoji) => {
    const input = inputRef.current;
    const start = input?.selectionStart ?? text.length;
    const end = input?.selectionEnd ?? text.length;
    setText(`${text.slice(0, start)}${emoji}${text.slice(end)}`);
    requestAnimationFrame(() => {
      input?.focus();
      input?.setSelectionRange(start + emoji.length, start + emoji.length);
    });
  };

  const canSend = !!attach || !!text.trim();
  const overLimit = text.length > LIMITS.messageLength;

  return (
    <div className="composer">
      {pickerOpen ? (
        <>
          <div className="picker-backdrop" onClick={() => setPickerOpen(false)} />
          <Picker onEmoji={insertEmoji} onSticker={sendSticker} onClose={() => setPickerOpen(false)} />
        </>
      ) : null}

      {attach ? (
        <div className="attach-preview">
          <img src={attach.url} alt="" />
          <div className="attach-preview__body">
            <div className="attach-preview__name truncate">{attach.name}</div>
            <div className="hint">{attach.width} × {attach.height} · будет отправлено в JPEG</div>
          </div>
          <button type="button" className="icon-btn" aria-label="Убрать вложение" onClick={clearAttach}><X size={18} /></button>
        </div>
      ) : null}

      {recording ? (
        <div className="composer__inner" role="group" aria-label="Запись голосового сообщения">
          <div className="recorder">
            <span className="recorder__dot" />
            <span className="recorder__timer">{fmtDuration(recording.elapsed)}</span>
            <div className="recorder__bars" aria-hidden="true">
              {recording.levels.map((level, i) => (
                <span key={i} className="recorder__bar" style={{ height: `${Math.max(4, Math.round(level * 30))}px` }} />
              ))}
            </div>
          </div>
          <button type="button" className="icon-btn icon-btn--danger" aria-label="Отменить запись" onClick={() => releaseRecorder(false)}>
            <Trash2 size={20} />
          </button>
          <button type="button" className="composer__send" aria-label="Отправить голосовое" onClick={stopRecording}>
            <SendHorizontal size={20} />
          </button>
        </div>
      ) : (
        <div className="composer__inner">
          <button type="button" className="icon-btn" aria-label="Прикрепить изображение" onClick={() => fileRef.current?.click()}>
            <Paperclip size={22} />
          </button>
          <div className="composer__box">
            <textarea
              ref={inputRef}
              className="composer__input"
              rows={1}
              value={text}
              placeholder={attach ? 'Подпись к фото…' : 'Сообщение'}
              aria-label={attach ? 'Подпись к фото' : 'Текст сообщения'}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={onKeyDown}
              onPaste={(e) => { if (e.clipboardData?.files?.length) onFiles(e.clipboardData.files); }}
            />
            <button
              type="button"
              className="icon-btn icon-btn--sm"
              aria-label="Эмодзи и стикеры"
              aria-expanded={pickerOpen}
              onClick={() => setPickerOpen((open) => !open)}
            >
              <Smile size={22} />
            </button>
          </div>
          {canSend || sending || justSent ? (
            <button type="button" className="composer__send" aria-label="Отправить" disabled={sending || overLimit || !canSend} onClick={submit}>
              <SendHorizontal size={20} />
            </button>
          ) : (
            <button type="button" className="icon-btn icon-btn--accent" aria-label="Записать голосовое сообщение" onClick={startRecording}>
              <Mic size={22} />
            </button>
          )}
        </div>
      )}

      {overLimit ? <div className="composer__limit">Сообщение длиннее {LIMITS.messageLength} символов</div> : null}

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          onFiles(e.target.files);
          e.target.value = '';
        }}
      />
    </div>
  );
}
