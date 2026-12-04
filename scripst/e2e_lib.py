"""Обвязка для сквозных тестов ALGEBRXX: статический сервер, браузер, вкладка
с накоплением ошибок консоли и помощники ожидания."""
import json
import threading
import time
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

from playwright.sync_api import sync_playwright

PROJECT = '/home/z/my-project/algebrxx'
SHOTS = '/tmp/render/e2e'


def serve(directory):
    """Отдаёт каталог сборки по HTTP на свободном порту; возвращает (url, stop)."""
    handler = partial(SimpleHTTPRequestHandler, directory=directory)
    handler.log_message = lambda *args: None
    server = ThreadingHTTPServer(('127.0.0.1', 0), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    url = f'http://127.0.0.1:{server.server_port}/index.html'
    return url, server.shutdown


class Tab:
    """Страница браузера со списком ошибок и проверками."""

    def __init__(self, page, name, report):
        self.page = page
        self.name = name
        self.report = report
        self.errors = []
        page.set_default_timeout(8000)
        page.on('console', self._on_console)
        page.on('pageerror', lambda err: self.errors.append(f'pageerror: {err}'))
        page.on('requestfailed', lambda req: self.errors.append(f'requestfailed: {req.url}'))
        page.on('response', lambda res: self.errors.append(f'http {res.status}: {res.url}') if res.status >= 400 else None)

    def _on_console(self, msg):
        if msg.type in ('error',):
            self.errors.append(f'console.error: {msg.text}')

    def check(self, name, condition, detail=''):
        ok = bool(condition)
        self.report.append({'tab': self.name, 'check': name, 'ok': ok, 'detail': str(detail)[:300]})
        mark = 'OK  ' if ok else 'FAIL'
        print(f'[{mark}] {self.name}: {name}' + (f' — {str(detail)[:200]}' if detail and not ok else ''))
        return ok

    def shot(self, label):
        self.page.screenshot(path=f'{SHOTS}/{label}.jpg', type='jpeg', quality=70)


def wait_for(fn, timeout=8000, interval=0.05, probe=None):
    """Ждёт, пока fn() вернёт истину; ошибки селекторов считаются «ещё нет».
    probe() описывает последнее состояние в сообщении об ошибке."""
    deadline = time.time() + timeout / 1000
    last = None
    while time.time() < deadline:
        try:
            last = fn()
            if last:
                return last
        except Exception as err:  # noqa: BLE001 — элемент может ещё не существовать
            last = err
        time.sleep(interval)
    if probe:
        try:
            last = probe()
        except Exception as err:  # noqa: BLE001
            last = err
    raise AssertionError(f'ожидание превысило {timeout} мс; последнее: {last}')


def run(scenario, out_path):
    """Запускает scenario(browser, url) и сохраняет отчёт."""
    report = []
    url, stop = serve(f'{PROJECT}/dist')
    with sync_playwright() as p:
        browser = p.chromium.launch(args=[
            '--use-fake-ui-for-media-stream',
            '--use-fake-device-for-media-stream',
            '--autoplay-policy=no-user-gesture-required',
        ])
        try:
            scenario(browser, url, report)
        finally:
            browser.close()
            stop()
    failed = [item for item in report if not item['ok']]
    with open(out_path, 'w', encoding='utf-8') as fh:
        json.dump({'total': len(report), 'failed': failed, 'items': report}, fh, ensure_ascii=False, indent=2)
    print(f'\nИтог: {len(report) - len(failed)} из {len(report)} проверок пройдено')
    return len(failed)
