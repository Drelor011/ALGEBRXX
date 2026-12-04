"""Собирает скриншоты E2E в контактные листы для визуальной проверки."""
from PIL import Image

SRC = '/tmp/render/e2e'
DST = '/tmp/render'


def sheet(names, out, cell, cols):
    rows = (len(names) + cols - 1) // cols
    w, h = cell
    canvas = Image.new('RGB', (w * cols + 8 * (cols - 1), h * rows + 8 * (rows - 1)), (255, 0, 255))
    for i, name in enumerate(names):
        img = Image.open(f'{SRC}/{name}.jpg').convert('RGB')
        img.thumbnail((w, h))
        x = (i % cols) * (w + 8)
        y = (i // cols) * (h + 8)
        canvas.paste(img, (x, y))
    canvas.save(f'{DST}/{out}.jpg', quality=72)
    print(out, canvas.size)


sheet(['01-auth-desktop', '02-chat-desktop', '03-lightbox-desktop', '04-chat-media-desktop'], 'sheet-desktop-1', (800, 500), 2)
sheet(['05-group-desktop', '06-group-info-desktop', '07-profile-desktop'], 'sheet-desktop-2', (800, 500), 2)
sheet(['08-auth-mobile', '09-chats-mobile', '10-chat-mobile', '11-picker-mobile', '12-profile-mobile'], 'sheet-mobile', (375, 800), 5)
