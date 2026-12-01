# Wavetable Maker Tool

A Windows desktop wavetable maker that turns images into 2048-sample single-cycle wavetables, exported as 32-bit float mono WAV files with Serum and Vital clm metadata.

![Wavetable Maker Tool screenshot](Screenshots/1.png)

**Available only for Windows**

Compiled with Tauri v2, React, Vite, Tailwind CSS and the Web Audio API.


## How It Works

![Wavetable Maker Tool screenshot](Screenshots/2.png)
- Select your image
- Move to tab two

![Wavetable Maker Tool screenshot](Screenshots/3.png)
- Adjust your settings
- Export WAV (goes directly to your Downloads folder)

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

## Prerequisites

- [Node.js](https://nodejs.org/) v18 or later
- [Rust and Cargo](https://rustup.rs/)
- Platform dependencies for Tauri v2. On Windows this means the Microsoft Visual Studio C++ Build Tools and WebView2. For macOS and Linux, see the [Tauri prerequisites guide](https://v2.tauri.app/start/prerequisites/).

## Download

Windows installer: [latest release](https://github.com/cavlaney/wavetablemakertool/releases/latest)

The installer is unsigned, so Windows SmartScreen or some antivirus engines may show a warning. The full source is in this repository if you would rather build it yourself.

## Getting started

### 1. Check your tools

After installing the prerequisites above, confirm each one works. Open a terminal (Command Prompt, PowerShell or Terminal) and run:

```bash
git --version
node --version
npm --version
rustc --version
cargo --version
```

Install what's missing.

### 2. Create a folder and get the source

Create a folder for your projects, move into it, and clone the repository with Git:

```bash
mkdir projects
cd projects
git clone https://github.com/cavlaney/wavetablemakertool.git
cd wavetablemakertool
```

This creates a `wavetablemakertool` folder containing the source. To get later updates, run `git pull` from inside that folder.

Don't want to use Git? On the repository page, choose **Code > Download ZIP**, extract it, and open a terminal inside the extracted folder.

### 3. Install dependencies

From inside the project folder:

```bash
npm install
```

This installs the front-end packages. The Rust packages are downloaded automatically the first time you run or build the app with Tauri.

### 4. Run in development mode

```bash
npm run tauri dev
```

Tauri starts the Vite dev server on port 1420 and opens the desktop window. The first run compiles the Rust side and can take several minutes. Later runs are much faster. Edits to files in `src/` reload automatically.

Port 1420 must be free. If it is in use, close whatever is using it and run the command again.

Running `npm run dev` on its own only starts the web page in a browser. Use `npm run tauri dev` for the real desktop app.

### 5. Build the installer

```bash
npm run tauri build
```

This builds the front end, compiles the Rust app in release mode and packages the installer. Output is written to `src-tauri/target/release/bundle/`. On Windows you will find:

- `nsis/` containing a `...-setup.exe` installer
- `msi/` containing an `.msi` installer

The standalone executable is in `src-tauri/target/release/`.

### Troubleshooting

- **`cargo` or `rustc` not found:** install Rust from https://rustup.rs, then open a new terminal.
- **Linker or `link.exe` errors on Windows:** install the Visual Studio C++ Build Tools and select the "Desktop development with C++" workload.
- **Blank window or WebView errors on Windows:** install the [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/).
- **Dependency errors after pulling updates:** run `npm install` again.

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

Tips are welcome and go towards building more Australian music - [cavlaney.gumroad.com/l/wavetablemakertool](https://cavlaney.gumroad.com/l/wavetablemakertool)
