"""Описывает скриншоты через z-ai vision (CLI печатает баннер перед JSON,
поэтому ответ забирается из файла --output). Использование:
python3 scripts/vlm_describe.py "<вопрос>" файл1.jpg [файл2.jpg ...]"""
import json
import subprocess
import sys
import tempfile

prompt = sys.argv[1]
for path in sys.argv[2:]:
    with tempfile.NamedTemporaryFile(suffix='.json', delete=False) as tmp:
        out = tmp.name
    proc = subprocess.run(['z-ai', 'vision', '-p', prompt, '-i', path, '-o', out],
                          capture_output=True, text=True, timeout=180)
    print(f'=================== {path}')
    try:
        data = json.load(open(out, encoding='utf-8'))
        print(data['choices'][0]['message']['content'])
    except Exception as err:  # noqa: BLE001
        print('ОШИБКА VLM:', err, proc.stdout[-300:], proc.stderr[-300:])
