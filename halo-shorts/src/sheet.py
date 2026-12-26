"""Tile frames into one contact sheet with the time on each. python3 sheet.py out.jpg cols frame_1.20.jpg ..."""
import sys, re, os
from PIL import Image, ImageDraw, ImageFont
out, cols, files = sys.argv[1], int(sys.argv[2]), sys.argv[3:]
im = [Image.open(f).convert('RGB') for f in files]; w, h = im[0].size; g = 6; rows = -(-len(im) // cols)
s = Image.new('RGB', (cols * (w + g) - g, rows * (h + g) - g), '#ff00ff'); d = ImageDraw.Draw(s)
font = ImageFont.truetype(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'fonts', 'CapSans.ttf'), max(12, w // 18))
for i, (f, p) in enumerate(zip(files, im)):
    x, y = (i % cols) * (w + g), (i // cols) * (h + g); s.paste(p, (x, y)); t = re.search(r'_([\d.]+)\.jpg$', f)
    if t: d.text((x + 6, y + 4), t.group(1) + 's', font=font, fill='white', stroke_width=2, stroke_fill='black')
s.save(out, quality=88)
