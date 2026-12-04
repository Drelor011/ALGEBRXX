// Хук для всплывающих слоёв (диалоги, панели): кнопка «Назад» в браузере и на
// Android закрывает слой, клавиша Esc — тоже. При размонтировании слой сам
// удаляет свою запись из history.
import { useEffect, useRef } from 'react';
import { pushModal, popModal } from './history';

export function useDismissable(onClose) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const close = () => closeRef.current?.();
    const onKeyDown = (e) => {
      if (e.key === 'Escape') close();
    };
    pushModal(close);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      popModal(close);
    };
  }, []);
}
