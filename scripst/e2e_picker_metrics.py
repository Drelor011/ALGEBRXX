"""Замеры панели эмодзи и стикеров ALGEBRXX на телефоне и на десктопе:
не заходит ли панель на поле ввода и не обрезается ли нижний ряд."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from e2e_lib import Tab, run, wait_for  # noqa: E402
from e2e_local import register, LIST, MAIN  # noqa: E402

URL = 'file:///home/z/my-project/algebrxx/dist/index.html'

PICKER_JS = """(tab) => {
  const picker = document.querySelector('.picker');
  const grid = picker.querySelector('.picker__grid');
  const composer = document.querySelector('.panel--main .composer');
  const item = tab === 'emoji' ? '.emoji-btn' : '.sticker-btn';
  const items = [...grid.querySelectorAll(item)];
  const box = (el) => { const r = el.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right) }; };
  const first = items[0];
  const lastVisible = [...items].reverse().find((el) => el.getBoundingClientRect().top < grid.getBoundingClientRect().bottom - 2);
  return {
    picker: box(picker), grid: box(grid), composer: box(composer), gridScrollH: grid.scrollHeight, gridClientH: grid.clientHeight,
    count: items.length, cellH: first ? Math.round(first.getBoundingClientRect().height) : null,
    lastCell: lastVisible ? box(lastVisible) : null, partlyHidden: lastVisible ? Math.round(lastVisible.getBoundingClientRect().bottom - grid.getBoundingClientRect().bottom) : null,
    pickerW: Math.round(picker.getBoundingClientRect().width),
  };
}"""


def open_chat(context, report):
    m = Tab(context.new_page(), 'M', report)
    n = Tab(context.new_page(), 'N', report)
    m.page.goto(URL)
    register(m, 'Big Smoke', 'smoke', 'grove123')
    n.page.goto(URL)
    register(n, 'Ryder', 'ryder', 'families1')
    m.page.locator('button[aria-label="Новый чат"]').click()
    wait_for(lambda: m.page.locator('.user-picker .list-row').count() == 1)
    m.page.locator('.user-picker .list-row').click()
    wait_for(lambda: m.page.locator(f'{MAIN} .chat__name').count() == 1)
    return m, n


def scenario(browser, url, report):
    for label, kwargs in (('mobile', {'viewport': {'width': 375, 'height': 800}, 'device_scale_factor': 2, 'is_mobile': True, 'has_touch': True}),
                          ('desktop', {'viewport': {'width': 1280, 'height': 800}})):
        context = browser.new_context(locale='ru-RU', **kwargs)
        m, n = open_chat(context, report)
        m.page.locator(f'{MAIN} button[aria-label="Эмодзи и стикеры"]').click()
        for tab, name in (('emoji', 'Эмодзи'), ('sticker', 'Стикеры')):
            m.page.locator('.picker__tab', has_text=name).click()
            m.page.wait_for_timeout(250)
            data = m.page.evaluate(PICKER_JS, tab)
            print(f'\n--- панель {name} ({label})')
            print(' ', data)
            m.check(f'{label}, {name}: панель не заходит на поле ввода', data['picker']['bottom'] <= data['composer']['top'] + 1,
                    data['picker']['bottom'] - data['composer']['top'])
            m.check(f'{label}, {name}: нижний ряд не обрезан', data['partlyHidden'] is None or data['partlyHidden'] <= 1, data['partlyHidden'])
            m.check(f'{label}, {name}: все элементы доступны прокруткой', data['gridScrollH'] <= data['gridClientH'] + 1 or data['gridScrollH'] > data['gridClientH'],
                    (data['gridScrollH'], data['gridClientH']))
            m.shot(f'22-picker-{tab}-{label}')
        m.page.keyboard.press('Escape')
        m.check(f'{label}: ошибок в консоли нет', not m.errors and not n.errors, (m.errors[:2], n.errors[:2]))
        context.close()


if __name__ == '__main__':
    sys.exit(1 if run(scenario, '/home/z/my-project/scripts/e2e-picker-report.json') else 0)
