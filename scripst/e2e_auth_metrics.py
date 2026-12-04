"""Замеры экрана входа и регистрации ALGEBRXX: положение подписи версии,
высота формы относительно первого экрана, кнопка отправки."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from e2e_lib import Tab, run, wait_for  # noqa: E402

URL = 'file:///home/z/my-project/algebrxx/dist/index.html'

RECTS_JS = """() => {
  const box = (sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height) };
  };
  const auth = document.querySelector('.auth');
  return {
    brand: box('.auth__brand'), form: box('.auth__form'), card: box('.auth__card'), tabs: box('.segmented'),
    version: box('.auth__version'), submit: box('.auth__card .btn--primary'), notice: box('.auth__notice'),
    scrollH: auth.scrollHeight, clientH: auth.clientHeight, scrollTop: auth.scrollTop, innerH: window.innerHeight, innerW: window.innerWidth,
  };
}"""

# Положение от начала прокручиваемого экрана (rect() даёт только видимую часть).
def absolute(rects, key):
    rect = rects[key]
    return {**rect, 'top': rect['top'] + rects['scrollTop'], 'bottom': rect['bottom'] + rects['scrollTop']}


def measure(context, label, report, tab='login'):
    page = context.new_page()
    t = Tab(page, label, report)
    page.goto(URL)
    wait_for(lambda: page.locator('.auth__card').count() == 1)
    if tab == 'register':
        page.get_by_role('tab', name='Регистрация').click()
        wait_for(lambda: page.locator('.auth__card .field').count() >= 4)
    page.wait_for_timeout(200)
    rects = page.evaluate(RECTS_JS)
    print(f'\n--- {label} ({tab})')
    for key, value in rects.items():
        print(f'  {key}: {value}')
    v = rects['version']
    c = rects['card']
    if v and c:
        side_by_side = v['left'] >= c['right'] - 1 and abs(v['top'] - c['top']) < c['h']
        print('  подпись версии сбоку от формы:', side_by_side)
        t.check('Подпись версии расположена под формой', not side_by_side, (v, c))
    if tab == 'register':
        submit = absolute(rects, 'submit')
        fits = submit['bottom'] <= rects['innerH']
        print('  кнопка отправки от начала экрана:', submit['bottom'], 'из', rects['innerH'])
        t.check('Кнопка регистрации видна без прокрутки', fits, submit['bottom'] - rects['innerH'])
    t.check('Экран входа занимает всю высоту окна', rects['clientH'] >= rects['innerH'] - 2, rects['clientH'])
    if label == 'mobile':
        t.check('Форма занимает почти всю ширину экрана', rects['card']['w'] >= 330, rects['card']['w'])
        if tab == 'login':
            submit = absolute(rects, 'submit')
            t.check('Кнопка «Войти» видна без прокрутки', submit['bottom'] <= rects['innerH'], submit['bottom'] - rects['innerH'])
    t.shot(f'21-auth-{tab}-{label}')
    t.check('Ошибок в консоли нет', not t.errors, t.errors[:3])
    page.close()


def scenario(browser, url, report):
    desktop = browser.new_context(viewport={'width': 1280, 'height': 800}, locale='ru-RU')
    measure(desktop, 'desktop', report, 'register')
    measure(desktop, 'desktop', report, 'login')
    desktop.close()
    mobile = browser.new_context(viewport={'width': 375, 'height': 800}, device_scale_factor=2, is_mobile=True, has_touch=True, locale='ru-RU')
    measure(mobile, 'mobile', report, 'register')
    measure(mobile, 'mobile', report, 'login')
    mobile.close()


if __name__ == '__main__':
    sys.exit(1 if run(scenario, '/home/z/my-project/scripts/e2e-auth-report.json') else 0)
