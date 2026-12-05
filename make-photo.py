# Usage: python3 make-photo.py your-photo.jpg   -> writes photo.js next to this script
import sys, base64, io, os
from PIL import Image
im = Image.open(sys.argv[1]).convert('RGB')
if im.width > 1000: im = im.resize((1000, round(im.height * 1000 / im.width)), Image.LANCZOS)
b = io.BytesIO(); im.save(b, 'JPEG', quality=90)
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'photo.js')
open(out, 'w').write('window.PHOTO_SRC = "data:image/jpeg;base64,' + base64.b64encode(b.getvalue()).decode() + '";\n')
