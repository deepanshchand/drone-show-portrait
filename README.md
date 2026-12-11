# 🚁 Drone Show — Photo to Light in the Sky

**Turning photographs into a cinematic drone light show.**

Drone Show is a creative browser-based experience that transforms a photograph into a glowing aerial portrait using virtual drones. It combines JavaScript, Canvas rendering, animation, and visual effects to simulate the magic of a cinematic drone performance.

<p align="center">
  <a href="https://drone-show-portrait-alpha.vercel.app/"><strong>🌐 LIVE DEMO</strong></a>
  &nbsp; • &nbsp;
  <a href="https://github.com/deepanshchand/drone-show-portrait"><strong>📂 SOURCE CODE</strong></a>
</p>

---

## ✨ Features

- **Photo-to-Drone Transformation** — Converts a photograph into a glowing drone-inspired formation.
- **Canvas-Based Rendering** — Dynamic graphics rendered using HTML Canvas.
- **Drone Animations** — Coordinated movements and illuminated formations.
- **Cinematic Visuals** — Night-sky atmosphere, city skyline, and glowing effects.
- **Fireworks Effects** — Adds spectacular visual moments.
- **Sound Effects** — Audio enhances the experience.
- **PNG Export** — Save generated visuals as an image.
- **Local Photo Support** — Work with photographs directly on your device.

## 🖼️ Photo-to-drone rendering engine (v2)

The portrait is now reconstructed from the photograph instead of being drawn as line-art dots:

- **Hi-res photo layer** – the 360 px canvas is used only to find the subject and face. All colour and detail come from a layer that keeps the photo's own resolution (up to 1100 / 1600 / 2048 px wide depending on the device), downscaled with area-correct halving (no aliasing).
- **Soft matte + edge decontamination** – coarse mask decides inside/outside, real colours decide the thin edge band, a full-resolution flood fill removes leftover background, and background colour is subtracted from edge pixels (no white halo around hair).
- **Natural colour** – the old +45 % saturation / +35 % brightness "LED" boost is gone; only a half-strength levels/gamma on luminance is applied, chroma is untouched.
- **Adaptive sampling** – a hex lattice of drones is laid over the subject (≈30 000 – 64 000 drones depending on device and photo area). Each drone's colour is the area average of the photo under it plus a small local-detail term. Cells with high gradient (eyes, brows, lips, hair strands, silhouette) get a 4× denser lattice.
- **Photographic reconstruction** – drones are splatted with a gaussian kernel sized to their own spacing and normalised by the summed weights (real interpolation, anti-aliased, device-pixel resolution) into a cached layer that is drawn with the same breathing motion. The photographed hair sways in thin strips; the eyes are never altered.
- **Animations unchanged** – launch, globe, formation, fireworks, skyline, sound, replay, save, name, upload all work as before. While drones fly, a lead subset is drawn as glowing dots exactly like before and the photograph "resolves" out of them as they land.

**v3 - stable eyes and maximum photographic detail**
- **No blinking.** The artificial blink (timing array, eyelid patches, wipe animation) is gone. After formation the face - eyes, lashes, brows - is the photograph itself; the only motion left is the gentle whole-portrait breathing and the hair sway of the original show.
- **Resolution policy (what is capped, and why).**
  - Coarse 360 px pass: only finds the subject, face and background colours (more pixels change nothing there).
  - Photo layer: `min(photo width, 2 x what the screen can show, memory budget)` - up to 12 MP on strong desktops, 8 MP default, 4.5 MP on phones. It is never upscaled and never capped by a fixed width any more (the old 1100 / 1600 / 2048 px caps are gone). A 12 MP / 48 MP iPhone photo is area-resampled directly from the browser's decoded bitmap, so no giant intermediate copies are made.
  - Portrait layer: rendered at the real device density (1x, 2x and now 3x; the old 2x cap is gone) in horizontal bands, so even a very large portrait needs only a few MB of working memory; limit 5 / 9 / 14 MP by device class.
  - Anything beyond that cannot be shown on the screen, so it is not kept.
- **Drone count is a real limit.** The show uses 30 000 - 64 000 drones, so drones carry colour and shape; detail finer than the drone spacing (skin texture, lashes, strands, piping) is restored from the source photo, as in v2.
- **Decoding.** Uploads use object URLs (no Base64 copy), the browser applies EXIF orientation, PNG/WebP alpha is used as the matte, canvases are released immediately, and processing runs in time slices so the page never freezes. Busy / multi-coloured backgrounds that cannot be cut out reliably keep the whole photograph (feathered at the frame) instead of a broken cut-out.
- **HEIC / HEIF.** Opens wherever the browser can decode it (Safari, and Chrome/Edge with the OS HEIF codec). Otherwise a clear message is shown: export as JPEG (iPhone: Settings > Camera > Formats > Most Compatible). No HEIC decoder is bundled because the project has no dependencies.
- Fixed: bright skin could show blotchy flat patches (introduced in an earlier edge clean-up).

**v4 - smooth processing and the whole photograph**
- **Whole photo, correct fit.** Root cause of the "half photo" bug: the old loader re-cropped every photo with a small face to about 3.6 face-widths x 3.3 face-heights (a head-and-shoulders window; on a 48 MP portrait that was ~11% of the frame), and an always-on bust curve plus a 20% bottom fade darkened the lower part. Now the whole frame is analysed and fitted with one uniform "contain" scale (aspect ratio untouched, no stretching). Only margins that are completely empty after the background cut-out (and only if they exceed 40% of the frame) are trimmed, so every visible pixel of the subject stays. Close-up portraits keep the classic rounded bust look; wider framings (full body, small person) keep the whole picture with just a thin bottom feather.
- **Never a face-less cut-out.** The coarse background flood now follows smooth gradients (wall / sky falloff, vignetting) and stops at edges, skin colour inside the face is protected, subjects that are not in the middle of the frame are found, and busy backgrounds fall back to the full photograph.
- **Responsive.** Decode, analysis, the full-resolution matte, drone sampling and the photographic layer run in a Web Worker (created from a Blob URL, so it also works when `index.html` is opened from disk). Without Worker / OffscreenCanvas / createImageBitmap the same engine code runs on the main thread in short time slices. The render loop no longer touches the ~100,000 drones that are never drawn: only the animated lead drones exist on the main thread (about 70% fewer objects), and while the portrait is held only the name is iterated.
- **Memory.** Uploads are decoded from the original file (no Base64), the decoded bitmap is freed as soon as the working copies exist, canvases and bitmaps are released immediately, and results are cached so changing the name or replaying never recomputes the portrait.
- **Eyes.** No blink code exists any more (timing array, eyelid patches, wipe animation); the eyes are the photograph.

Debug helper: `index.html?t=10` freezes the show at second 10 (useful for screenshots).

`make-photo.py` now embeds up to 2048 px at JPEG q95 (it used to downscale to 1000 px) and honours iPhone EXIF rotation.

## 🛠️ Technologies Used

| Technology | Purpose                            |
| ---------- | ---------------------------------- |
| HTML5      | Website structure                  |
| CSS3       | Styling and visual presentation    |
| JavaScript | Application logic and animations   |
| Canvas API | Drone rendering and visual effects |
| Python     | Photo preparation utility          |

## 📸 Live Preview

Experience the project here:

**[Launch Drone Show →](https://drone-show-portrait-alpha.vercel.app/)**

## 📁 Project Structure

```text
drone-show-portrait/
│
├── index.html
├── style.css
├── drone-show.js
├── make-photo.py
├── README.md
│
├── photo.js       # Embedded photo (generated by make-photo.py)
└── me.jpg         # Sample photograph
```

## 🚀 Run Locally

### Prerequisites

- Git
- A modern web browser
- Python (if using the photo preparation utility)

### 1. Clone the Repository

```bash
git clone https://github.com/deepanshchand/drone-show-portrait.git
```

### 2. Open the Project Folder

```bash
cd drone-show-portrait
```

### 3. Prepare Your Photo

Add your own photograph and generate the required local photo asset using the provided photo preparation workflow.

**Important:** `photo.js` and `me.jpg` are excluded from the public repository. You need to prepare your own local photo assets before using photo-dependent features.

### 4. Launch the Website

Open `index.html` in your browser.

Alternatively, use the Live Server extension in Visual Studio Code.

## 🔐 Important: Privacy & Photo Handling

- Personal photo assets are intentionally excluded from the public GitHub repository.
- The project is designed to support local photo processing.
- No external photo-upload service is required for the local workflow.
- Your personal photo files should remain on your device unless you explicitly choose to share them.

**Note:** The deployed version may not include the personal photo used during local development. Photo-dependent features may require you to load or prepare your own image.

## 🎯 Project Objective

The objective of Drone Show is to explore creative frontend development by combining JavaScript, Canvas rendering, animation, and visual effects to simulate an aerial drone light show.

It demonstrates how standard web technologies can be used to create immersive and interactive visual experiences.

## 🔮 Future Improvements

- More realistic drone formations
- Improved animation smoothness and performance
- Advanced lighting and particle effects
- Additional interactive controls
- Enhanced mobile responsiveness

## 👨‍💻 Author

**Deepansh Chand**

BCA Student | Aspiring Software Engineer

- GitHub: [@deepanshchand](https://github.com/deepanshchand)

---

<p align="center">
  <strong>Turning pixels into lights. Bringing imagination to the sky. ✨</strong>
</p>
