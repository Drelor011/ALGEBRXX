import { useSyncExternalStore } from 'react';

// Компактный внешний стор: иммутабельные обновления, подписка через useSyncExternalStore.
// Селекторы должны возвращать примитивы или уже хранящиеся в сторе объекты —
// иначе React будет видеть новое значение при каждом рендере.
export function createStore(initial) {
  let state = initial;
  const listeners = new Set();

  const set = (patch) => {
    const next = typeof patch === 'function' ? patch(state) : patch;
    if (next === state) return;
    state = { ...state, ...next };
    listeners.forEach((l) => l());
  };

  return {
    get: () => state,
    set,
    subscribe: (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    useStore: (selector) => useSyncExternalStore(
      (l) => {
        listeners.add(l);
        return () => listeners.delete(l);
      },
      () => selector(state),
      () => selector(state),
    ),
  };
}
