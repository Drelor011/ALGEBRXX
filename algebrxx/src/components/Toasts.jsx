// Короткие уведомления поверх интерфейса (ошибки, результат действий).
import { app } from '../store/app';

export default function Toasts() {
  const toasts = app.useStore((s) => s.toasts);
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast${t.kind === 'error' ? ' toast--error' : ''}`}>{t.text}</div>
      ))}
    </div>
  );
}
