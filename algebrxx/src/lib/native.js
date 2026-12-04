// Кнопка «Назад» на Android: нажатие передаётся в history приложения, поэтому
// попапы и экраны закрываются так же, как кнопкой «Назад» в браузере.
export async function setupNativeBackButton() {
  if (!window.Capacitor?.isNativePlatform?.()) return;
  try {
    const { App: CapacitorApp } = await import('@capacitor/app');
    await CapacitorApp.addListener('backButton', ({ canGoBack }) => {
      if (canGoBack) window.history.back();
      else CapacitorApp.minimizeApp();
    });
  } catch (err) {
    console.warn('ALGEBRXX: не удалось подключить кнопку «Назад»', err);
  }
}
