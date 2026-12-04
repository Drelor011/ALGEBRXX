// Кнопка «Назад» в браузере и на Android (Capacitor) должна закрывать верхний
// попап, а не покидать приложение. Каждый попап при открытии добавляет запись
// в history; popstate закрывает верхний попап из стека.

const modals = [];
// Действия, которые нужно выполнить после того, как закрывающиеся попапы
// уберут свои записи из history (иначе их «назад» закрыл бы новый экран).
const afterPop = [];

/** Открывает попап: close будет вызван системной кнопкой «Назад». */
export function pushModal(close) {
  modals.push(close);
  history.pushState({ ax: 'modal' }, '');
}

/** Закрывает попап через интерфейс самого приложения. */
export function popModal(close) {
  const index = modals.lastIndexOf(close);
  if (index === -1) return;
  modals.splice(index, 1);
  if (index === modals.length) history.back();
}

/** Обработчик системного «Назад», когда открытых попапов нет. */
export function onBack(handler) {
  window.addEventListener('popstate', (e) => {
    const next = afterPop.shift();
    if (next) {
      next();
      return;
    }
    const close = modals.pop();
    if (close) {
      close();
      return;
    }
    handler(e);
  });
}

export const modalCount = () => modals.length;

/** Забывает все открытые попапы без обратной навигации — только для сброса навигации (navHome). */
export function forgetModals() {
  modals.length = 0;
}

/**
 * Закрывает все попапы, затем вызывает fn. Пока попап открыт, его запись лежит
 * в history поверх экранов; новый экран нужно открывать после того, как она
 * уйдёт, иначе обратный переход по history закроет уже открытый экран.
 */
export function closeModalsThen(fn) {
  const closes = modals.splice(0);
  closes.forEach((close) => close());
  if (!closes.length) {
    fn();
    return;
  }
  afterPop.push(fn);
  history.go(-closes.length);
}

/** Служебные состояния history, оставшиеся от прошлой сессии, не используются. */
export function resetHistoryState() {
  if (!history.state || history.state.ax !== 'nav') {
    history.replaceState({ ax: 'nav', depth: 1 }, '');
  }
}
