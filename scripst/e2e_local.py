"""Сквозной тест ALGEBRXX в локальном режиме: две вкладки (два аккаунта),
личная переписка, вложения, реакции, группа, профиль, настройки, мобильный
вид и запуск единого файла с file://."""
import io
import os
import sys
from contextlib import contextmanager

from PIL import Image, ImageDraw

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from e2e_lib import Tab, run, wait_for  # noqa: E402

SHOTS = '/tmp/render/e2e'
LIST = '.panel--list'
MAIN = '.panel--main'
URL_FILE = 'file:///home/z/my-project/algebrxx/dist/index.html'


def png(width=640, height=400):
    buf = io.BytesIO()
    img = Image.new('RGB', (width, height), (77, 139, 67))
    draw = ImageDraw.Draw(img)
    draw.rectangle([20, 20, width - 20, height - 20], outline=(229, 229, 213), width=6)
    draw.line([0, 0, width, height], fill=(36, 61, 39), width=10)
    img.save(buf, 'PNG')
    return buf.getvalue()


def register(tab, name, username, password):
    tab.page.get_by_role('tab', name='Регистрация').click()
    tab.page.get_by_placeholder('Например: Carl Johnson').fill(name)
    tab.page.get_by_placeholder('cj_grove').fill(username)
    pw = tab.page.locator('input[autocomplete="new-password"]')
    pw.nth(0).fill(password)
    pw.nth(1).fill(password)
    tab.page.locator('button[type="submit"]').click()
    wait_for(lambda: tab.page.locator(f'{LIST} header .wordmark').count() == 1)


def send_text(tab, text):
    tab.page.locator(f'{MAIN} textarea.composer__input').fill(text)
    tab.page.locator(f'{MAIN} button[aria-label="Отправить"]').click()


def bubbles(tab):
    return tab.page.locator(f'{MAIN} .chat__scroll .bubble')


def last_text(tab):
    return tab.page.locator(f'{MAIN} .chat__scroll .bubble__text').last.inner_text()


def conv_row(tab, title):
    return tab.page.locator(f'{LIST} .conv', has_text=title)


class Steps:
    def __init__(self, report):
        self.report = report
        self.index = 0

    @contextmanager
    def run(self, name):
        self.index += 1
        try:
            yield
            print(f'-- шаг {self.index}: {name}')
        except Exception as err:  # noqa: BLE001
            self.report.append({'tab': 'сценарий', 'check': f'шаг {self.index}: {name}', 'ok': False, 'detail': repr(err)})
            print(f'[FAIL] шаг {self.index} «{name}»: {err!r}')


def scenario(browser, url, report):
    os.makedirs(SHOTS, exist_ok=True)
    steps = Steps(report)
    context = browser.new_context(viewport={'width': 1280, 'height': 800}, locale='ru-RU',
                                  permissions=['microphone', 'clipboard-read', 'clipboard-write'])
    a = Tab(context.new_page(), 'A (Carl)', report)
    b = Tab(context.new_page(), 'B (Sweet)', report)

    with steps.run('экран входа'):
        a.page.goto(url)
        wait_for(lambda: a.page.locator('.auth__wordmark').count() == 1)
        a.check('На экране входа — название ALGEBRXX', 'ALGEBR' in a.page.locator('.auth__wordmark').inner_text())
        a.check('Вход в локальном режиме не просит email', a.page.locator('input[type="email"]').count() == 0)
        a.shot('01-auth-desktop')

    with steps.run('неверный ввод при регистрации'):
        a.page.get_by_role('tab', name='Регистрация').click()
        a.page.get_by_placeholder('Например: Carl Johnson').fill('Carl Johnson')
        a.page.get_by_placeholder('cj_grove').fill('cj_grove')
        pw = a.page.locator('input[autocomplete="new-password"]')
        pw.nth(0).fill('grove123')
        pw.nth(1).fill('grove124')
        a.page.locator('button[type="submit"]').click()
        wait_for(lambda: a.page.locator('.error-text').count() == 1)
        a.check('Разные пароли дают ошибку', a.page.locator('.error-text').inner_text() == 'Пароли не совпадают')
        pw.nth(1).fill('grove123')
        a.page.locator('button[type="submit"]').click()
        wait_for(lambda: a.page.locator(f'{LIST} header .wordmark').count() == 1)

    with steps.run('регистрация второго аккаунта во второй вкладке'):
        b.page.goto(url)
        register(b, 'Sweet Johnson', 'sweet', 'families1')
        b.check('После регистрации открыт список чатов', b.page.locator(f'{LIST} .empty__title').inner_text() == 'Пока пусто')
        a.check('Пустой список подсказывает про вторую вкладку', 'второй вкладке' in a.page.locator(f'{LIST} .list-hint').inner_text())
        a.check('У первого аккаунта нет собеседников', a.page.locator(f'{LIST} .conv').count() == 0)

    with steps.run('поиск пользователей и начало личного диалога'):
        a.page.locator('button[aria-label="Новый чат"]').click()
        wait_for(lambda: a.page.locator('.user-picker .list-row').count() == 1)
        a.check('В поиске находится второй аккаунт', '@sweet' in a.page.locator('.user-picker .list-row').inner_text())
        a.page.locator('.user-picker .list-row').click()
        wait_for(lambda: a.page.locator(f'{MAIN} .chat__name').count() == 1)
        a.check('Открыт диалог с Sweet Johnson', a.page.locator(f'{MAIN} .chat__name').inner_text() == 'Sweet Johnson')
        wait_for(lambda: 'в сети' in a.page.locator(f'{MAIN} .chat__status').inner_text(), 12000)
        a.check('В шапке чата статус «в сети»', True)
        wait_for(lambda: a.page.locator(f'{LIST} .conv').count() >= 1, 10000)
        a.check('Личный диалог создан один раз', a.page.locator(f'{LIST} .conv').count() == 1, a.page.locator(f'{LIST} .conv').count())

    with steps.run('обмен текстовыми сообщениями и статус прочтения'):
        send_text(a, 'Привет с Grove Street!')
        wait_for(lambda: bubbles(a).count() == 1)
        a.check('Своё сообщение появилось в ленте', last_text(a) == 'Привет с Grove Street!')
        a.check('До прочтения стоит одна галочка', a.page.locator(f'{MAIN} .bubble__status--read').count() == 0)
        wait_for(lambda: conv_row(b, 'Carl Johnson').locator('.badge').count() == 1, 10000)
        b.check('У собеседника появился непрочитанный счётчик', conv_row(b, 'Carl Johnson').locator('.badge').inner_text() == '1')
        b.check('Заголовок вкладки показывает непрочитанные', '(1) ALGEBRXX' == b.page.title())
        b.check('В списке виден текст последнего сообщения', 'Привет с Grove Street!' in conv_row(b, 'Carl Johnson').inner_text())
        conv_row(b, 'Carl Johnson').click()
        wait_for(lambda: bubbles(b).count() == 1)
        b.check('Собеседник видит сообщение', last_text(b) == 'Привет с Grove Street!')
        wait_for(lambda: conv_row(b, 'Carl Johnson').locator('.badge').count() == 0, 10000)
        b.check('После открытия чат считается прочитанным', True)
        wait_for(lambda: a.page.locator(f'{MAIN} .bubble__status--read').count() == 1, 10000)
        a.check('У отправителя появились две галочки', True)
        send_text(b, 'Ах, чё надо, CJ?')
        wait_for(lambda: bubbles(a).count() == 2, 10000)
        a.check('Ответ доставлен отправителю', last_text(a) == 'Ах, чё надо, CJ?')
        b.check('Свой ответ виден сразу', bubbles(b).count() == 2)

    with steps.run('ссылки в тексте'):
        send_text(a, 'Смотри https://example.com/grove и www.grove-street.example')
        wait_for(lambda: a.page.locator(f'{MAIN} .bubble a').count() == 2)
        a.check('Ссылки в сообщении становятся кликабельными', a.page.locator(f'{MAIN} .bubble a').first.get_attribute('href') == 'https://example.com/grove')
        a.check('Ссылка www получает схему https', a.page.locator(f'{MAIN} .bubble a').nth(1).get_attribute('href') == 'https://www.grove-street.example')
        send_text(a, 'Опасная ссылка javascript://alert(1) не должна быть кликабельной')
        wait_for(lambda: bubbles(a).count() == 4)
        a.check('javascript-ссылка остаётся текстом', a.page.locator(f'{MAIN} .bubble a').count() == 2)

    with steps.run('реакции'):
        incoming = a.page.locator(f'{MAIN} .msg-row').nth(1)
        incoming.hover()
        incoming.locator('button[aria-label="Реакция ❤️"]').click()
        wait_for(lambda: a.page.locator(f'{MAIN} .reaction').count() == 1)
        a.check('Реакция появляется под сообщением', a.page.locator(f'{MAIN} .reaction').inner_text().startswith('❤️'))
        a.check('Своя реакция выделена', a.page.locator(f'{MAIN} .reaction--mine').count() == 1)
        wait_for(lambda: b.page.locator(f'{MAIN} .reaction').count() == 1, 10000)
        b.check('Реакция синхронизируется с собеседником', True)
        b.page.locator(f'{MAIN} .reaction').click()
        wait_for(lambda: b.page.locator(f'{MAIN} .reaction').inner_text().split()[-1] == '2', 10000,
                 probe=lambda: b.page.locator(f'{MAIN} .reaction').inner_text())
        b.check('Повторное нажатие добавляет второго участника', True)
        wait_for(lambda: a.page.locator(f'{MAIN} .reaction').inner_text().split()[-1] == '2', 10000,
                 probe=lambda: a.page.locator(f'{MAIN} .reaction').inner_text())
        b.page.locator(f'{MAIN} .reaction').click()
        wait_for(lambda: b.page.locator(f'{MAIN} .reaction').inner_text().split()[-1] == '1', 10000,
                 probe=lambda: b.page.locator(f'{MAIN} .reaction').inner_text())
        b.check('Снятие реакции уменьшает счётчик', True)
        a.shot('02-chat-desktop')

    with steps.run('эмодзи и стикеры'):
        a.page.locator(f'{MAIN} button[aria-label="Эмодзи и стикеры"]').click()
        wait_for(lambda: a.page.locator('.picker').count() == 1)
        a.page.locator('button[aria-label="Вставить 😎"]').click()
        a.check('Эмодзи вставляется в поле ввода', '😎' in a.page.locator(f'{MAIN} textarea.composer__input').input_value())
        a.page.locator('.picker__tab', has_text='Стикеры').click()
        wait_for(lambda: a.page.locator('.sticker-btn').count() == 12)
        a.page.locator('.sticker-btn').first.click()
        wait_for(lambda: a.page.locator(f'{MAIN} .msg-row--sticker').count() == 1)
        a.check('Стикер отправлен и отрисован', a.page.locator(f'{MAIN} .msg-row--sticker svg').count() >= 1)
        wait_for(lambda: b.page.locator(f'{MAIN} .msg-row--sticker').count() == 1, 10000)
        b.check('Стикер доставлен собеседнику', True)
        a.page.keyboard.press('Escape')
        wait_for(lambda: a.page.locator('.picker').count() == 0)
        a.check('Esc закрывает панель эмодзи', True)

    with steps.run('отправка изображения'):
        file_input = a.page.locator(f'{MAIN} .composer input[type="file"]')
        file_input.set_input_files({'name': 'photo.png', 'mimeType': 'image/png', 'buffer': png()})
        wait_for(lambda: a.page.locator(f'{MAIN} .attach-preview').count() == 1)
        a.check('Показывается предпросмотр вложения', '640 × 400' in a.page.locator(f'{MAIN} .attach-preview').inner_text())
        a.page.locator(f'{MAIN} textarea.composer__input').fill('Наш район')
        a.page.locator(f'{MAIN} button[aria-label="Отправить"]').click()
        wait_for(lambda: a.page.locator(f'{MAIN} .bubble--image img').count() == 1)
        wait_for(lambda: a.page.locator(f'{MAIN} .bubble--image img').first.evaluate('(img) => img.complete && img.naturalWidth > 0'))
        a.check('Фото отправлено и загружено', last_text(a) == 'Наш район')
        wait_for(lambda: b.page.locator(f'{MAIN} .bubble--image img').count() == 1, 10000)
        b.check('Фото доставлено собеседнику', True)
        b.page.locator(f'{MAIN} .bubble--image img').click()
        wait_for(lambda: b.page.locator('.lightbox').count() == 1)
        b.check('Фото открывается на весь экран', b.page.locator('.lightbox img').count() == 1)
        b.shot('03-lightbox-desktop')
        b.page.keyboard.press('Escape')
        wait_for(lambda: b.page.locator('.lightbox').count() == 0)
        b.check('Esc закрывает просмотр фото', True)

    with steps.run('голосовое сообщение'):
        a.page.locator(f'{MAIN} button[aria-label="Записать голосовое сообщение"]').click()
        wait_for(lambda: a.page.locator(f'{MAIN} .recorder').count() == 1)
        time_wait = 1.6
        a.page.wait_for_timeout(int(time_wait * 1000))
        a.page.locator(f'{MAIN} button[aria-label="Отправить голосовое"]').click()
        wait_for(lambda: a.page.locator(f'{MAIN} .voice').count() == 1)
        a.check('Голосовое появилось в ленте с длительностью', a.page.locator(f'{MAIN} .voice__time').first.inner_text() in ('0:01', '0:02'))
        wait_for(lambda: b.page.locator(f'{MAIN} .voice').count() == 1, 10000)
        b.page.locator(f'{MAIN} .voice__toggle').click()
        wait_for(lambda: b.page.locator(f'{MAIN} .voice__toggle').get_attribute('aria-label') == 'Пауза', 5000)
        b.check('Голосовое воспроизводится у собеседника', True)
        wait_for(lambda: b.page.locator(f'{MAIN} .voice__toggle').get_attribute('aria-label') == 'Слушать голосовое сообщение', 8000)
        b.check('Воспроизведение заканчивается', True)
        a.page.locator(f'{MAIN} button[aria-label="Записать голосовое сообщение"]').click()
        wait_for(lambda: a.page.locator(f'{MAIN} .recorder').count() == 1)
        a.page.locator(f'{MAIN} button[aria-label="Отменить запись"]').click()
        wait_for(lambda: a.page.locator(f'{MAIN} .recorder').count() == 0)
        a.check('Запись можно отменить', a.page.locator(f'{MAIN} .voice').count() == 1)
        a.shot('04-chat-media-desktop')

    with steps.run('меню сообщения: копирование и удаление'):
        own = a.page.locator(f'{MAIN} .msg-row--own').first
        own.hover()
        own.locator('button[aria-label="Ещё действия"]').click()
        wait_for(lambda: a.page.locator('.modal').count() == 1)
        a.page.locator('.modal button', has_text='Копировать текст').click()
        wait_for(lambda: a.page.locator('.toast').count() == 1)
        a.check('Текст скопирован в буфер обмена', a.page.evaluate('navigator.clipboard.readText()') == 'Привет с Grove Street!')
        own.hover()
        own.locator('button[aria-label="Удалить сообщение"]').click()
        wait_for(lambda: a.page.locator(f'{MAIN} .bubble--deleted').count() == 1)
        a.check('Своё сообщение удаляется', True)
        wait_for(lambda: b.page.locator(f'{MAIN} .bubble--deleted').count() == 1, 10000)
        b.check('Удаление синхронизируется с собеседником', 'Сообщение удалено' in b.page.locator(f'{MAIN} .bubble--deleted').first.inner_text())

    with steps.run('создание группы'):
        a.page.locator('button[aria-label="Новый чат"]').click()
        a.page.locator(f'{LIST} .list-row', has_text='Новая группа').click()
        wait_for(lambda: a.page.locator('.modal').count() == 1)
        a.page.get_by_placeholder('Например: Grove Street Families').fill('Grove Street Families')
        a.page.locator('.modal .user-picker .list-row', has_text='Sweet').click()
        a.page.locator('.modal input[type="file"]').set_input_files({'name': 'group.png', 'mimeType': 'image/png', 'buffer': png(300, 300)})
        a.page.locator('.modal button', has_text='Создать группу').click()
        wait_for(lambda: a.page.locator(f'{MAIN} .chat__name').inner_text() == 'Grove Street Families')
        a.check('Группа создана и открыта', '2 участника' in a.page.locator(f'{MAIN} .chat__status').inner_text())
        wait_for(lambda: a.page.locator(f'{LIST} .conv', has_text='Grove Street Families').count() == 1, 10000)
        a.check('Слева остаётся список чатов, и группа есть в списке', True)
        a.check('Чат остаётся открытым после закрытия диалога создания', a.page.locator(f'{MAIN} .chat__name').count() == 1)
        a.check('Фотография группы установлена', a.page.locator(f'{MAIN} .chat__user img').count() == 1)
        send_text(a, 'Всем привет')
        wait_for(lambda: bubbles(a).count() == 1)
        wait_for(lambda: conv_row(b, 'Grove Street Families').count() == 1, 10000)
        b.check('Группа появилась у собеседника', 'Carl Johnson: Всем привет' in conv_row(b, 'Grove Street Families').inner_text())
        conv_row(b, 'Grove Street Families').click()
        wait_for(lambda: b.page.locator(f'{MAIN} .msg__sender').count() == 1)
        b.check('В группе видно имя отправителя', b.page.locator(f'{MAIN} .msg__sender').first.inner_text() == 'Carl Johnson')
        send_text(b, 'Йо')
        wait_for(lambda: bubbles(a).count() == 2, 10000)
        a.check('Сообщение участника доставлено в группу', last_text(a) == 'Йо')
        a.shot('05-group-desktop')

    with steps.run('сведения о группе: переименование и участники'):
        a.page.locator(f'{MAIN} button[aria-label="Сведения о чате"]').click()
        wait_for(lambda: a.page.locator('.info__title').count() == 1)
        a.check('Открыты сведения о чате', a.page.locator('.info__title').inner_text() == 'Grove Street Families')
        a.check('В списке два участника', a.page.locator('.member-row').count() == 2)
        a.page.locator('button.action-list__item', has_text='Изменить название').click()
        wait_for(lambda: a.page.locator('.modal input').count() == 1)
        a.page.locator('.modal input').fill('Grove St. Families')
        a.page.locator('.modal button', has_text='Сохранить').click()
        wait_for(lambda: a.page.locator('.info__title').inner_text() == 'Grove St. Families', 10000)
        a.check('Название группы изменено', True)
        wait_for(lambda: b.page.locator(f'{MAIN} .chat__name').inner_text() == 'Grove St. Families', 10000)
        b.check('Новое название видно собеседнику', True)
        a.page.locator('button.action-list__item', has_text='Добавить участников').click()
        wait_for(lambda: a.page.locator('.modal .user-picker__hint').count() == 1 and 'уже в группе' in a.page.locator('.modal .user-picker__hint').inner_text(), 10000)
        a.check('Когда добавлять некого, показывается подсказка', True)
        a.page.locator('.modal button', has_text='Отмена').click()
        wait_for(lambda: a.page.locator('.modal').count() == 0)
        a.shot('06-group-info-desktop')

    with steps.run('выход из группы'):
        b.page.locator(f'{MAIN} button[aria-label="Сведения о чате"]').click()
        wait_for(lambda: b.page.locator('.info__title').count() == 1)
        b.page.locator('button.action-list__item', has_text='Покинуть группу').click()
        wait_for(lambda: b.page.locator('.modal').count() == 1)
        b.page.locator('.modal button', has_text='Покинуть').click()
        wait_for(lambda: conv_row(b, 'Grove').count() == 0, 10000)
        b.check('После выхода группа исчезает из списка', True)
        b.check('Список чатов снова доступен', b.page.locator(f'{LIST} header .wordmark').count() == 1)
        b.check('Навигация не ушла за пределы приложения', b.page.evaluate('history.state && history.state.ax') == 'nav')
        wait_for(lambda: a.page.locator('.member-row').count() == 1, 10000)
        a.check('У оставшегося участника один человек в списке', True)

    with steps.run('профиль: редактирование'):
        a.page.locator('button[aria-label="Мой профиль"]').click()
        wait_for(lambda: a.page.locator('.profile-hero__name').count() == 1)
        a.page.locator('.profile-hero + form .textarea').fill('Grove Street. Home.')
        a.page.locator('.profile-hero + form button[type="submit"]').click()
        wait_for(lambda: a.page.locator('.profile-hero + form button[type="submit"]').is_disabled(), 10000)
        a.check('«О себе» сохраняется', True)
        a.page.locator(f'{LIST} input[type="file"]').set_input_files({'name': 'me.png', 'mimeType': 'image/png', 'buffer': png(400, 400)})
        wait_for(lambda: a.page.locator('.profile-hero .avatar img').count() == 1, 10000)
        a.check('Фотография профиля устанавливается', True)
        conv_row(b, 'Carl Johnson').click()
        wait_for(lambda: b.page.locator(f'{MAIN} .chat__name').count() == 1)
        wait_for(lambda: b.page.locator(f'{MAIN} .chat__user img').count() == 1, 10000)
        b.check('Новая фотография видна собеседнику в шапке', True)
        a.page.locator(f'{LIST} button.action-list__item', has_text='Убрать фотографию').click()
        wait_for(lambda: a.page.locator('.profile-hero .avatar img').count() == 0, 10000)
        a.check('Фотографию можно убрать', True)
        a.shot('07-profile-desktop')
        a.page.locator(f'{LIST} header button[aria-label="Назад"]').click()
        wait_for(lambda: a.page.locator('input[aria-label="Поиск по чатам"]').count() == 1)

    with steps.run('профиль собеседника'):
        b.page.locator(f'{MAIN} .chat__user').click()
        wait_for(lambda: b.page.locator('.info__title').count() == 1)
        b.check('В сведениях о личном чате — «О себе» собеседника', 'Grove Street. Home.' in b.page.locator('.info .prewrap').inner_text())
        b.page.locator('button.action-list__item', has_text='Открыть профиль').click()
        wait_for(lambda: b.page.locator('.profile-hero__name').count() == 1)
        b.check('Профиль собеседника открывается', b.page.locator('.profile-hero__name').inner_text() == 'Carl Johnson')
        b.check('Статус собеседника «в сети»', 'в сети' in b.page.locator('.profile-hero__status').inner_text())
        b.page.locator('button.action-list__item', has_text='Написать сообщение').click()
        wait_for(lambda: b.page.locator(f'{MAIN} .chat__name').count() == 1)
        b.check('Из профиля открывается переписка', b.page.locator(f'{MAIN} .chat__name').inner_text() == 'Carl Johnson')

    with steps.run('поиск по чатам'):
        a.page.locator('input[aria-label="Поиск по чатам"]').fill('sweet')
        a.check('Поиск фильтрует список', a.page.locator(f'{LIST} .conv').count() == 1 and 'Sweet' in a.page.locator(f'{LIST} .conv').first.inner_text())
        a.page.locator('input[aria-label="Поиск по чатам"]').fill('zzz')
        wait_for(lambda: a.page.locator(f'{LIST} .list-row', has_text='Найти пользователей').count() == 1)
        a.page.locator(f'{LIST} .list-row', has_text='Найти пользователей').click()
        wait_for(lambda: a.page.locator('.user-picker__hint').count() == 1)
        a.check('Поиск пользователей передаёт запрос', a.page.locator('.user-picker input').input_value() == 'zzz')
        wait_for(lambda: 'Никого не найдено' in a.page.locator('.user-picker__hint').inner_text() or 'Других пользователей' in a.page.locator('.user-picker__hint').inner_text(), 10000)
        a.check('Ничего не найдено — показывается подсказка', True)
        a.page.locator(f'{LIST} header button[aria-label="Назад"]').click()
        wait_for(lambda: a.page.locator('input[aria-label="Поиск по чатам"]').count() == 1)

    with steps.run('настройки'):
        a.page.locator('button[aria-label="Настройки"]').click()
        wait_for(lambda: a.page.locator(f'{LIST} .card').count() == 2)
        a.check('В настройках есть режимы Локально и Supabase', a.page.locator(f'{LIST} .segmented__item').count() == 2)
        a.page.locator(f'{LIST} .segmented__item', has_text='Supabase').click()
        a.check('В режиме Supabase появляются поля адреса и ключа', a.page.locator(f'{LIST} textarea.textarea--mono').count() == 1)
        a.page.locator(f'{LIST} .segmented__item', has_text='Локально').click()
        a.page.locator(f'{LIST} header button[aria-label="Назад"]').click()
        wait_for(lambda: a.page.locator('input[aria-label="Поиск по чатам"]').count() == 1)
        a.check('Из настроек можно вернуться к списку', True)

    with steps.run('выход и повторный вход'):
        a.page.locator('button[aria-label="Мой профиль"]').click()
        wait_for(lambda: a.page.locator('button.action-list__item', has_text='Выйти').count() == 1)
        a.page.locator('button.action-list__item', has_text='Выйти').click()
        wait_for(lambda: a.page.locator('.auth__wordmark').count() == 1)
        a.page.get_by_placeholder('cj_grove').fill('cj_grove')
        a.page.locator('input[autocomplete="current-password"]').fill('wrongpass')
        a.page.locator('button[type="submit"]').click()
        wait_for(lambda: a.page.locator('.error-text').count() == 1, 10000)
        a.check('Неверный пароль даёт ошибку входа', True)
        a.page.locator('input[autocomplete="current-password"]').fill('grove123')
        a.page.locator('button[type="submit"]').click()
        wait_for(lambda: a.page.locator(f'{LIST} header .wordmark').count() == 1)
        wait_for(lambda: a.page.locator(f'{LIST} .conv').count() == 2, 10000)
        a.check('После входа чаты и «о себе» сохранены', a.page.locator('button[aria-label="Мой профиль"] .avatar__initials').count() == 1)

    with steps.run('кнопка «Назад» браузера закрывает экраны по одному'):
        a.page.locator(f'{LIST} .conv', has_text='Sweet').click()
        wait_for(lambda: a.page.locator(f'{MAIN} .chat__name').count() == 1)
        a.page.go_back()
        wait_for(lambda: a.page.locator(f'{MAIN} .placeholder-chat').count() == 1, 10000)
        a.check('Назад из чата возвращает к заглушке', True)
        a.page.locator(f'{LIST} .conv', has_text='Sweet').click()
        a.page.locator(f'{MAIN} button[aria-label="Эмодзи и стикеры"]').click()
        wait_for(lambda: a.page.locator('.picker').count() == 1)
        a.page.go_back()
        wait_for(lambda: a.page.locator('.picker').count() == 0, 10000)
        a.check('Назад при открытой панели закрывает только её', a.page.locator(f'{MAIN} .chat__name').count() == 1)

    with steps.run('перезагрузка вкладки сохраняет сессию'):
        a.page.reload()
        wait_for(lambda: a.page.locator(f'{LIST} .conv').count() == 2, 10000)
        a.check('После перезагрузки вход сохранён', a.page.locator(f'{LIST} header .wordmark').count() == 1)

    for tab in (a, b):
        tab.check('Ошибок в консоли нет', not tab.errors, tab.errors[:5])

    context.close()
    mobile(browser, url, steps, report)
    file_boot(browser, steps, report)


def no_overflow(tab):
    return tab.page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')


def long_press(locator):
    """Долгое нажатие пальцем: события pointer с типом touch."""
    box = locator.bounding_box()
    x = box['x'] + box['width'] / 2
    y = box['y'] + box['height'] / 2
    init = {'pointerType': 'touch', 'clientX': x, 'clientY': y, 'bubbles': True, 'pointerId': 1, 'isPrimary': True}
    locator.dispatch_event('pointerdown', init)
    locator.page.wait_for_timeout(650)
    locator.dispatch_event('pointerup', init)


def mobile(browser, url, steps, report):
    context = browser.new_context(viewport={'width': 375, 'height': 800}, is_mobile=True, has_touch=True,
                                  device_scale_factor=2, locale='ru-RU')
    m = Tab(context.new_page(), 'M (Big Smoke)', report)
    n = Tab(context.new_page(), 'N (Ryder)', report)

    with steps.run('мобильный вид: регистрация и список'):
        m.page.goto(url)
        wait_for(lambda: m.page.locator('.auth__wordmark').count() == 1)
        m.check('Экран входа не прокручивается вбок', no_overflow(m))
        m.shot('08-auth-mobile')
        register(m, 'Big Smoke', 'smoke', 'cluckin1')
        n.page.goto(url)
        register(n, 'Ryder', 'ryder', 'grove4life')
        m.check('Список чатов не прокручивается вбок', no_overflow(m))
        m.check('На телефоне видна только левая панель', m.page.locator('.shell').get_attribute('data-view') == 'list')
        m.shot('09-chats-mobile')

    with steps.run('мобильный вид: диалог'):
        m.page.locator('button[aria-label="Новый чат"]').click()
        wait_for(lambda: m.page.locator('.user-picker .list-row').count() == 1)
        m.page.locator('.user-picker .list-row').tap()
        wait_for(lambda: m.page.locator('.shell').get_attribute('data-view') == 'main')
        m.check('После выбора собеседника открывается переписка', m.page.locator(f'{MAIN} .chat__name').inner_text() == 'Ryder')
        m.check('В шапке есть кнопка «Назад»', m.page.locator(f'{MAIN} header .only-mobile').is_visible())
        m.page.locator(f'{MAIN} textarea.composer__input').fill('Собирай людей')
        wait_for(lambda: m.page.locator(f'{MAIN} button[aria-label="Отправить"]').count() == 1)
        m.page.locator(f'{MAIN} button[aria-label="Отправить"]').tap()
        wait_for(lambda: bubbles(m).count() == 1)
        m.check('Сообщение отправлено кнопкой (Enter на телефоне не отправляет)', last_text(m) == 'Собирай людей')
        wait_for(lambda: conv_row(n, 'Big Smoke').locator('.badge').count() == 1, 10000)
        conv_row(n, 'Big Smoke').tap()
        wait_for(lambda: bubbles(n).count() == 1)
        n.page.locator(f'{MAIN} textarea.composer__input').fill('Всё чисто, брат')
        n.page.locator(f'{MAIN} button[aria-label="Отправить"]').tap()
        wait_for(lambda: bubbles(m).count() == 2, 10000)
        m.check('Ответ доставлен в мобильной вкладке', last_text(m) == 'Всё чисто, брат')
        m.check('Переписка не прокручивается вбок', no_overflow(m))
        m.shot('10-chat-mobile')

    with steps.run('мобильный вид: долгое нажатие и системная кнопка «Назад»'):
        long_press(m.page.locator(f'{MAIN} .msg-row--own .bubble'))
        wait_for(lambda: m.page.locator('.modal').count() == 1)
        m.check('Долгое нажатие открывает меню сообщения', 'Сообщение' in m.page.locator('.modal__title').inner_text())
        m.page.go_back()
        wait_for(lambda: m.page.locator('.modal').count() == 0, 10000)
        m.check('Системный «Назад» закрывает меню, оставаясь в чате', m.page.locator(f'{MAIN} .chat__name').count() == 1)
        m.page.locator(f'{MAIN} button[aria-label="Сведения о чате"]').tap()
        wait_for(lambda: m.page.locator('.info__title').count() == 1)
        m.page.go_back()
        wait_for(lambda: m.page.locator(f'{MAIN} .chat__name').count() == 1, 10000)
        m.check('«Назад» из сведений возвращает в переписку', True)
        m.page.locator(f'{MAIN} button[aria-label="Эмодзи и стикеры"]').tap()
        wait_for(lambda: m.page.locator('.picker').count() == 1)
        m.check('Панель эмодзи не выходит за экран', no_overflow(m))
        m.shot('11-picker-mobile')
        m.page.locator('button[aria-label="Закрыть панель"]').tap()
        wait_for(lambda: m.page.locator('.picker').count() == 0)
        # Кнопка закрывает панель через history.back(): ждём, пока запись панели уйдёт.
        wait_for(lambda: m.page.evaluate("history.state && history.state.ax") == 'nav')
        m.page.go_back()
        wait_for(lambda: m.page.locator('.shell').get_attribute('data-view') == 'list', 10000)
        m.check('«Назад» из переписки возвращает к списку', m.page.locator('input[aria-label="Поиск по чатам"]').count() == 1)
        m.page.locator('button[aria-label="Настройки"]').tap()
        wait_for(lambda: m.page.locator(f'{LIST} .card').count() == 2)
        m.check('Настройки помещаются на экран', no_overflow(m))
        m.page.locator(f'{LIST} header button[aria-label="Назад"]').tap()
        wait_for(lambda: m.page.locator('input[aria-label="Поиск по чатам"]').count() == 1)
        m.page.locator('button[aria-label="Мой профиль"]').tap()
        wait_for(lambda: m.page.locator('.profile-hero__name').count() == 1)
        m.check('Профиль помещается на экран', no_overflow(m))
        m.shot('12-profile-mobile')

    for tab in (m, n):
        tab.check('Ошибок в консоли нет', not tab.errors, tab.errors[:5])
    context.close()


def file_boot(browser, steps, report):
    context = browser.new_context(viewport={'width': 1100, 'height': 760}, locale='ru-RU')
    f = Tab(context.new_page(), 'F (file://)', report)
    with steps.run('запуск единого файла с file://'):
        f.page.goto(URL_FILE)
        wait_for(lambda: f.page.locator('.auth__wordmark').count() == 1)
        register(f, 'Big Bear', 'bear', 'forest12')
        f.check('Единый файл работает с file:// без сервера', f.page.locator(f'{LIST} .empty__title').count() == 1)
        f.check('Ошибок в консоли нет', not f.errors, f.errors[:5])
    context.close()


if __name__ == '__main__':
    sys.exit(1 if run(scenario, '/home/z/my-project/scripts/e2e-report.json') else 0)
