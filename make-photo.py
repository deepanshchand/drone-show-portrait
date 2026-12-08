# Usage: python3 make-photo.py your-photo.jpg   -> writes photo.js next to this script
# The photo is embedded at (up to) 2048 px wide / JPEG q95 so the drone engine can use real photographic detail.
import sys, base64, io, os
from PIL import Image, ImageOps
MAX_W = 2048
im = ImageOps.exif_transpose(Image.open(sys.argv[1])).convert('RGB')   # honour iPhone rotation
if im.width > MAX_W: im = im.resize((MAX_W, round(im.height * MAX_W / im.width)), Image.LANCZOS)
b = io.BytesIO(); im.save(b, 'JPEG', quality=95, subsampling=0, optimize=True)
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'photo.js')
open(out, 'w').write('window.PHOTO_SRC = "data:image/jpeg;base64,' + base64.b64encode(b.getvalue()).decode() + '";\n')
print('wrote', out, im.size, round(len(b.getvalue()) / 1024), 'KB')
