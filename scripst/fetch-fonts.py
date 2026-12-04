"""Загружает шрифты из Google Fonts (лицензия OFL), оставляет только кириллицу,
латиницу и базовую пунктуацию и генерирует src/styles/fonts.css.

Запуск: python3 scripts/fetch-fonts.py
"""
import re
import subprocess
import urllib.request
from pathlib import Path

ROOT = Path('/home/z/my-project/algebrxx')
FONTS = ROOT / 'src/assets/fonts'
UA = ('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) '
      'Chrome/130.0 Safari/537.36')
UNICODES = ('U+0020-007E,U+00A0-00FF,U+0400-045F,U+0490-0491,U+2013-2014,'
            'U+2018-201D,U+2026,U+2116,U+20BD,U+2190-2193,U+2713')
WANTED = {'cyrillic', 'latin'}

FAMILIES = [
    ('Oswald', 'Oswald', [500, 600]),
    ('IBM Plex Sans', 'Plex Sans', [400, 600]),
    ('IBM Plex Mono', 'Plex Mono', [400]),
]


def fetch(url):
    req = urllib.request.Request(url, headers={'User-Agent': UA})
    with urllib.request.urlopen(req, timeout=30) as resp:
        return resp.read()


def main():
    FONTS.mkdir(parents=True, exist_ok=True)
    for old in FONTS.glob('*.woff2'):
        old.unlink()
    css_out, total = [], 0
    for query_family, file_family, weights in FAMILIES:
        axis = ';'.join(str(w) for w in weights)
        url = f'https://fonts.googleapis.com/css2?family={query_family.replace(" ", "+")}:wght@{axis}&display=swap'
        css = fetch(url).decode('utf-8')
        blocks = re.findall(r'/\*\s*(\w[\w-]*)\s*\*/\s*@font-face\s*{(.*?)}', css, re.S)
        seen = set()
        # Google отдаёт вариативные шрифты одним файлом на subset: группируем по
        # subset и описываем диапазон начертаний, чтобы не хранить одинаковые файлы.
        by_subset = {}
        for subset, body in blocks:
            if subset not in WANTED:
                continue
            weight = int(re.search(r'font-weight:\s*(\d+)', body).group(1))
            src = re.search(r'url\((https://[^)]+)\)', body).group(1)
            # unicode-range обязателен: без него файлы кириллицы и латиницы
            # одного семейства перекрывают друг друга.
            rng = re.search(r'unicode-range:\s*([^;]+);', body).group(1).strip()
            by_subset.setdefault(subset, {'weights': set(), 'src': src, 'range': rng})['weights'].add(weight)
        for subset, item in by_subset.items():
            weight = ' '.join(str(w) for w in sorted(item['weights']))
            name = f'{file_family.replace(" ", "")}-{subset}'
            raw = FONTS / f'{name}.src.woff2'
            out = FONTS / f'{name}.woff2'
            raw.write_bytes(fetch(item['src']))
            subprocess.run(['pyftsubset', str(raw), f'--unicodes={UNICODES}', '--flavor=woff2',
                            f'--output-file={out}', '--layout-features=*'], check=True)
            raw.unlink()
            total += out.stat().st_size
            seen |= item['weights']
            css_out.append(
                '@font-face {\n'
                f"  font-family: '{query_family}';\n"
                f'  font-style: normal;\n  font-weight: {weight};\n  font-display: swap;\n'
                f'  unicode-range: {item["range"]};\n'
                f"  src: url('../assets/fonts/{name}.woff2') format('woff2');\n"
                '}')
        missing = set(weights) - seen
        if missing:
            raise SystemExit(f'{query_family}: не найдены начертания {missing}')
    (ROOT / 'src/styles/fonts.css').write_text('\n'.join(css_out) + '\n', encoding='utf-8')
    print(f'Шрифтов: {len(css_out)}, всего {total / 1024:.0f} КБ')


if __name__ == '__main__':
    main()
