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
- **Photographic reconstruction** – drones are splatted with a gaussian kernel sized to their own spacing and normalised by the summed weights (real interpolation, anti-aliased, device-pixel resolution) into a cached layer that is drawn with the same breathing motion. Hair keeps swaying live; eyes blink with soft skin-coloured lids.
- **Animations unchanged** – launch, globe, formation, fireworks, skyline, sound, replay, save, name, upload all work as before. While drones fly, a lead subset is drawn as glowing dots exactly like before and the photograph "resolves" out of them as they land.

**Final quality pass (v2.1)**
- The held portrait reproduces the source photograph at full device resolution: drone colours form the base, and any detail finer than the drone spacing (skin texture, hair strands, collar piping, lashes) is restored from the photo itself.
- Edge rim removed (outer silhouette colours are taken from the solid subject just inside the edge); thin white details below the chin (collar piping) are detected and kept.
- Hair sways by warping the photographed hair in thin strips (no live hair dots).
- Blinking: the upper eyelid sweeps down and back up; the closed lid is inpainted from the real skin around each eye with a soft lash line.
- Transition: flying lead drones melt into the photograph as it resolves (about 7.0 - 8.4 s) and out again (19.3 - 20.6 s).
- Heavy work runs in small time slices so the page stays responsive; the photograph appears as soon as it is ready (a few seconds on slow devices).

Known limits: the blink is synthesised (it cannot be photographic); photos whose background is close in colour to clothing or skin may get a softer edge; frame rates were measured only in software-rendered headless Chromium.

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
