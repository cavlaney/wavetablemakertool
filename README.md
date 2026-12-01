# Wavetable Maker Tool v1.0

A desktop wavetable maker that turns images into 2048-sample single-cycle wavetables, exported as 32-bit float mono WAV files with Serum and Vital `clm ` metadata.

Built with Tauri v2, React, Vite, Tailwind CSS and the Web Audio API.

## Features

- **Image to wavetable:** load an image (File > Open Image, or drag and drop) and scan it into a wavetable of 2048-sample frames.
- **Mapping modes:** luminance, RGB additive, HSL phase and colour difference.
- **Scan direction:** read the image horizontally or vertically.
- **Frame count:** choose how many frames the wavetable contains.
- **Waveform processing:** smoothing, DC removal, normalization, loop windowing with edge taper, polarity invert and wave drive.
- **Spectral shaping:** spectral tilt, harmonic limit, high-pass and low-pass cutoffs, plus full, odd-only, even-only, comb and peak-sharpen modes.
- **Audition:** play a single frame or sweep through all frames at an adjustable pitch and volume.
- **Visual feedback:** waterfall view of all frames and an oscilloscope for the active frame.
- **Export:** 32-bit float mono WAV, 2048 samples per frame, with a `clm ` chunk (`<!>2048 10000000 wavetable`) so Serum and Vital recognise it as a wavetable.

## Download

Windows installer: [Releases](https://github.com/cavlaney/wavetablemakertool/releases/latest)

The installer is unsigned, so Windows SmartScreen or some antivirus engines may warn about it. The full source is in this repo if you'd rather build it yourself.

## Prerequisites

- [Node.js](https://nodejs.org/) v18 or later
- [Rust and Cargo](https://rustup.rs/)
- Platform dependencies for Tauri v2. On Windows this means the Microsoft Visual Studio C++ Build Tools and WebView2. For macOS and Linux, see the [Tauri prerequisites guide](https://v2.tauri.app/start/prerequisites/).

## Getting started

```bash
# 1. Install dependencies
npm install

# 2. Start the desktop app in development mode
npm run tauri dev

# 3. Build a production executable and installer
npm run tauri build
```

Build output is written to `src-tauri/target/release/bundle/`.

## Usage

1. **Graphic Acquisition:** open an image. The tool shows a preview and its dominant colours.
2. **Wavetable settings:** pick a mapping mode, scan direction and frame count, then adjust the processing and spectral controls. The wavetable regenerates as you change settings.
3. **Audition:** use the play and sweep controls to hear the result.
4. **Export:** choose File > Export .WAV, or use the export button, then load the file into Serum, Vital or any synth that reads `clm ` wavetables.

## Project structure

```
src/            React front end (App.tsx holds the UI, DSP and WAV encoder)
src-tauri/      Tauri v2 Rust shell, config and capabilities
public/         Static assets
```

## Privacy

All processing happens locally on your computer. The app makes no network requests and does not collect any data.

## License

Released under the [MIT License](LICENSE).

## Author

Created by Cavlaney. Website: [cavlaney.wordpress.com](https://cavlaney.wordpress.com)
