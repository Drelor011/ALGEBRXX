"""Точные замеры вёрстки ALGEBRXX в headless-браузере: промежутки между
сообщениями, положение панели действий, время голосового, «@» в поле имени."""
import io
import sys
import os

from PIL import Image, ImageDraw

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from e2e_lib import Tab, run, wait_for  # noqa: E402
from e2e_local import register, send_text, bubbles, LIST, MAIN  # noqa: E402


def png(width=640, height=400):
    buf = io.BytesIO()
    img = Image.new('RGB', (width, height), (77, 139, 67))
    ImageDraw.Draw(img).line([0, 0, width, height], fill=(36, 61, 39), width=10)
    img.save(buf, 'PNG')
    return buf.getvalue()


ROWS_JS = """() => [...document.querySelectorAll('.panel--main .msg-row')].map((row) => {
  const bubble = row.querySelector('.bubble');
  const r = row.getBoundingClientRect();
  const b = bubble.getBoundingClientRect();
  const meta = bubble.querySelector('.bubble__meta');
  const m = meta ? meta.getBoundingClientRect() : null;
  const text = bubble.querySelector('.bubble__text');
  let lastLineEnd = null;
  if (text) {
    const range = document.createRange();
    range.selectNodeContents(text);
    const rects = [...range.getClientRects()].filter((x) => x.width > 1);
    const last = rects[rects.length - 1];
    if (last) lastLineEnd = Math.round(last.right);
  }
  return { cls: row.className.replace('msg-row ', ''), top: Math.round(r.top), bottom: Math.round(r.bottom), h: Math.round(r.height),
    bubbleLeft: Math.round(b.left), bubbleRight: Math.round(b.right), bubbleTop: Math.round(b.top),
    meta: m ? { left: Math.round(m.left), right: Math.round(m.right), top: Math.round(m.top), bottom: Math.round(m.bottom), w: Math.round(m.width) } : null,
    lastLineEnd, bubblePadRight: getComputedStyle(bubble).paddingRight };
})"""


def scenario(browser, url, report):
    context = browser.new_context(viewport={'width': 1280, 'height': 900}, locale='ru-RU')
    a = Tab(context.new_page(), 'A', report)
    b = Tab(context.new_page(), 'B', report)
    a.page.goto(url)
    register(a, 'Carl Johnson', 'cj_grove', 'grove123')
    b.page.goto(url)
    register(b, 'Sweet Johnson', 'sweet', 'families1')
    a.page.locator('button[aria-label="Новый чат"]').click()
    wait_for(lambda: a.page.locator('.user-picker .list-row').count() == 1)
    a.page.locator('.user-picker .list-row').click()
    wait_for(lambda: a.page.locator(f'{MAIN} .chat__name').count() == 1)

    send_text(a, 'Первое сообщение, короткое.')
    wait_for(lambda: bubbles(a).count() == 1)
    send_text(a, 'Второе сообщение в той же группе.')
    wait_for(lambda: bubbles(a).count() == 2)
    send_text(a, 'Третье сообщение с очень длинным текстом, которое должно занять несколько строк в пузыре, чтобы проверить, как время и галочки встают в конце последней строки и не наезжают на текст сообщения. ' * 2)
    try:
        wait_for(lambda: bubbles(a).count() == 3)
    except AssertionError:
        print('DEBUG errors', a.errors[:3])
        print('DEBUG recorder', a.page.locator('.recorder').count(), 'composer', a.page.locator('.composer__inner').count(),
              'textarea all', a.page.locator('textarea').count(), 'mic', a.page.locator('button[aria-label="Записать голосовое сообщение"]').count(),
              'fatal', a.page.locator('.fatal').count())
        print('DEBUG body', a.page.locator('body').inner_text()[-300:])
        raise
    a.page.locator(f'{MAIN} button[aria-label="Эмодзи и стикеры"]').click()
    wait_for(lambda: a.page.locator('.picker').count() == 1)
    a.page.locator('.picker__tab', has_text='Стикеры').click()
    wait_for(lambda: a.page.locator('.sticker-btn').count() == 12)
    a.page.locator('.sticker-btn').first.click()
    wait_for(lambda: a.page.locator(f'{MAIN} .msg-row--sticker').count() == 1)
    a.page.keyboard.press('Escape')
    wait_for(lambda: a.page.locator('.picker').count() == 0)
    a.page.locator(f'{MAIN} .composer input[type="file"]').set_input_files({'name': 'p.png', 'mimeType': 'image/png', 'buffer': png()})
    wait_for(lambda: a.page.locator(f'{MAIN} .attach-preview').count() == 1)
    a.page.locator(f'{MAIN} button[aria-label="Отправить"]').click()
    wait_for(lambda: a.page.locator(f'{MAIN} .bubble--image img').count() == 1)
    a.page.locator(f'{MAIN} button[aria-label="Записать голосовое сообщение"]').click()
    wait_for(lambda: a.page.locator(f'{MAIN} .recorder').count() == 1)
    a.page.wait_for_timeout(1200)
    a.page.locator(f'{MAIN} button[aria-label="Отправить голосовое"]').click()
    wait_for(lambda: a.page.locator(f'{MAIN} .voice').count() == 1)
    a.page.mouse.move(5, 5)

    rows = a.page.evaluate(ROWS_JS)
    print('\n--- строки сообщений (top..bottom, высота, пузырь, meta)')
    prev = None
    for r in rows:
        gap = r['top'] - prev['bottom'] if prev else None
        print(f"{r['cls']:<28} {r['top']:>4}..{r['bottom']:<4} h={r['h']:<4} gap={gap} bubble=[{r['bubbleLeft']},{r['bubbleRight']}] padR={r['bubblePadRight']} "
              f"meta={r['meta']} lastLineEnd={r['lastLineEnd']}")
        prev = r

    print('\n--- панель действий при наведении (2-я строка)')
    row = a.page.locator(f'{MAIN} .msg-row').nth(1)
    row.hover()
    a.page.wait_for_timeout(250)
    box = row.bounding_box()
    bar = row.locator('.msg-actions').bounding_box()
    print('row top', round(box['y']), 'toolbar', {k: round(v) for k, v in bar.items()})
    print('перекрытие с пузырём, px:', round(bar['y'] + bar['height'] - rows[1]['bubbleTop']))

    print('\n--- панель действий на первой строке (обрезка сверху)')
    # Середину короткой строки закрывает панель следующей, поэтому курсор
    # ставится в открытую верхнюю часть — так же, как это делает пользователь.
    # Лента прокручивается в начало: только там видно, не обрезана ли панель.
    a.page.evaluate("document.querySelector('.panel--main .chat__scroll').scrollTop = 0")
    a.page.wait_for_timeout(100)
    row = a.page.locator(f'{MAIN} .msg-row').nth(0)
    row.hover(position={'x': 12, 'y': 6})
    a.page.wait_for_timeout(250)
    bar = row.locator('.msg-actions').bounding_box()
    feed = a.page.locator(f'{MAIN} .chat__scroll').bounding_box()
    print('toolbar', {k: round(v) for k, v in bar.items()}, 'верх ленты', round(feed['y']))
    print('лента', a.page.evaluate("""() => {
      const s = document.querySelector('.panel--main .chat__scroll');
      const first = s.querySelector('.chat__col').firstElementChild;
      const r = first.getBoundingClientRect();
      return { scrollTop: s.scrollTop, scrollHeight: s.scrollHeight, clientHeight: s.clientHeight,
        first: first.className, firstTop: Math.round(r.top), firstH: Math.round(r.height), colTop: Math.round(s.querySelector('.chat__col').getBoundingClientRect().top) };
    }"""))
    a.check('Панель действий первой строки не обрезана сверху', bar['y'] >= feed['y'], round(bar['y'] - feed['y']))
    shown = row.locator('.msg-actions').evaluate('(el) => getComputedStyle(el).opacity')
    other = a.page.locator(f'{MAIN} .msg-row').nth(1).locator('.msg-actions').evaluate('(el) => getComputedStyle(el).opacity')
    print('opacity: первая', shown, 'вторая', other)
    a.check('Наведение на предыдущее сообщение показывает его панель', shown == '1' and other == '0', (shown, other))

    # Насколько панель каждой строки (26px над строкой, высота 34px) закрывает предыдущую.
    cover = a.page.evaluate("""() => [...document.querySelectorAll('.panel--main .msg-row')].map((row, i, all) => {
      if (!i) return null;
      const r = row.getBoundingClientRect();
      const p = all[i - 1].getBoundingClientRect();
      const bar = row.querySelector('.msg-actions').getBoundingClientRect();
      return { i, prevH: Math.round(p.height), freeTop: Math.round(bar.top - p.top), freeBottom: Math.round(p.bottom - bar.bottom) };
    })""")
    print('открытая часть предыдущей строки, px:', cover)

    print('\n--- голосовое: длительность и время сообщения')
    voice = a.page.evaluate("""() => {
      const v = document.querySelector('.panel--main .voice');
      const t = v.querySelector('.voice__time').getBoundingClientRect();
      const m = v.parentElement.querySelector('.bubble__meta--inline').getBoundingClientRect();
      const bubble = v.parentElement.getBoundingClientRect();
      return { durationBottom: Math.round(t.bottom), durationRight: Math.round(t.right), timeTop: Math.round(m.top), timeRight: Math.round(m.right),
        timeBottom: Math.round(m.bottom), bubbleBottom: Math.round(bubble.bottom), bubbleH: Math.round(bubble.height) };
    }""")
    print(voice)
    a.check('Время сообщения расположено под длительностью голосового', voice['timeTop'] >= voice['durationBottom'] - 1, voice)
    a.check('Длительность и время выровнены по правому краю', abs(voice['durationRight'] - voice['timeRight']) <= 3,
            voice['durationRight'] - voice['timeRight'])
    a.check('Время не выходит за пределы пузыря', voice['timeBottom'] <= voice['bubbleBottom'], (voice['timeBottom'], voice['bubbleBottom']))

    print('\n--- поле «@имя» на экране профиля')
    a.page.locator('button[aria-label="Мой профиль"]').click()
    wait_for(lambda: a.page.locator('.profile-hero__name').count() == 1)
    at = a.page.evaluate("""() => {
      const field = document.querySelector('.panel--list .prefix-field');
      const at = field.querySelector('.prefix-field__at');
      const input = field.querySelector('input');
      const cs = getComputedStyle(input);
      const r = at.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(at);
      const glyph = range.getClientRects()[0];
      return { atRight: Math.round(glyph.right), textStart: Math.round(input.getBoundingClientRect().left + parseFloat(cs.paddingLeft)),
        font: cs.fontFamily.slice(0, 30), atFont: getComputedStyle(at).fontFamily.slice(0, 30), fontSize: cs.fontSize };
    }""")
    print(at)
    a.check('Между «@» и текстом имени небольшой отступ', 1 <= at['textStart'] - at['atRight'] <= 4, at['textStart'] - at['atRight'])

    a.shot('20-metrics-desktop')
    a.check('Ошибок в консоли нет', not a.errors, a.errors[:3])
    context.close()


if __name__ == '__main__':
    sys.exit(1 if run(scenario, '/home/z/my-project/scripts/e2e-visual-report.json') else 0)
