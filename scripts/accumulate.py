# Average each group of N sub-frames (linear light) into one frame, downscale to 960x540.
import sys, glob, os
import numpy as np
from PIL import Image
src, dst, n = sys.argv[1], sys.argv[2], int(sys.argv[3])
import re
fs = sorted(glob.glob(os.path.join(src, '*.jpeg')), key=lambda p: int(re.findall(r'(\d+)\.jpeg$', p)[0]))  # numeric: names mix 3- and 4-digit padding
for i in range(len(fs) // n):
    acc = None
    for p in fs[i * n:(i + 1) * n]:
        a = (np.asarray(Image.open(p).convert('RGB'), dtype=np.float32) / 255) ** 2.2
        acc = a if acc is None else acc + a
    img = (np.clip(acc / n, 0, 1) ** (1 / 2.2) * 255 + 0.5).astype(np.uint8)
    Image.fromarray(img).resize((960, 540), Image.LANCZOS).save(os.path.join(dst, f'o-{i:04d}.png'))
print('accumulated', len(fs) // n, 'frames')
