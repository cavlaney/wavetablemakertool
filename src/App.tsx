/// <reference types="vite/client" />
import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  Upload,
  Play,
  Square,
  Download,
  RefreshCw,
  FolderOpen,
  Volume2,
  Sliders,
  Eye,
  Waves,
  Sparkles,
  Music,
  Zap,
  HelpCircle
} from "lucide-react";
import appIcon from "./assets/app-icon.png";

interface ColorSwatch {
  hex: string;
  r: number;
  g: number;
  b: number;
  lum: number;
  percent: number;
}

type MappingMode = "luminance" | "rgb_additive" | "hsl_phase" | "color_diff";
type ScanDirection = "horizontal" | "vertical";
type SpectralShapingMode = "full" | "odd_only" | "even_only" | "comb" | "peak_sharpen";

const APP_ICON_URL = appIcon;

// Radix-2 FFT and Inverse FFT for 2048-sample spectral processing
function fftRadix2(re: Float32Array, im: Float32Array, inverse = false) {
  const n = re.length;
  let j = 0;
  for (let i = 0; i < n - 1; i++) {
    if (i < j) {
      const tr = re[i]; re[i] = re[j]; re[j] = tr;
      const ti = im[i]; im[i] = im[j]; im[j] = ti;
    }
    let k = n >> 1;
    while (k <= j) {
      j -= k;
      k >>= 1;
    }
    j += k;
  }

  for (let len = 2; len <= n; len <<= 1) {
    const halfLen = len >> 1;
    const angle = ((2 * Math.PI) / len) * (inverse ? 1 : -1);
    const wStepR = Math.cos(angle);
    const wStepI = Math.sin(angle);
    for (let i = 0; i < n; i += len) {
      let wr = 1;
      let wi = 0;
      for (let m = 0; m < halfLen; m++) {
        const uR = re[i + m];
        const uI = im[i + m];
        const vR = re[i + m + halfLen] * wr - im[i + m + halfLen] * wi;
        const vI = re[i + m + halfLen] * wi + im[i + m + halfLen] * wr;
        re[i + m] = uR + vR;
        im[i + m] = uI + vI;
        re[i + m + halfLen] = uR - vR;
        im[i + m + halfLen] = uI - vI;
        const nextWr = wr * wStepR - wi * wStepI;
        wi = wr * wStepI + wi * wStepR;
        wr = nextWr;
      }
    }
  }

  if (inverse) {
    for (let i = 0; i < n; i++) {
      re[i] /= n;
      im[i] /= n;
    }
  }
}

// 32-bit Float Mono WAV encoder with Serum CLM metadata chunk
function createSerumVitalWav(frames: Float32Array[], samplesPerFrame = 2048, sampleRate = 44100): ArrayBuffer {
  const numFrames = frames.length;
  const totalSamples = numFrames * samplesPerFrame;
  const bytesPerSample = 4;
  const dataSize = totalSamples * bytesPerSample;

  const clmString = "<!>2048 10000000 wavetable\0";
  const clmSize = clmString.length;
  const clmPaddedSize = clmSize + (clmSize % 2);
  const clmChunkTotal = 8 + clmPaddedSize;

  const fmtChunkSize = 16;
  const totalFileSize = 4 + (8 + fmtChunkSize) + clmChunkTotal + (8 + dataSize);

  const buffer = new ArrayBuffer(8 + totalFileSize);
  const view = new DataView(buffer);

  let offset = 0;
  const writeString = (s: string) => {
    for (let i = 0; i < s.length; i++) {
      view.setUint8(offset++, s.charCodeAt(i));
    }
  };

  writeString("RIFF");
  view.setUint32(offset, totalFileSize, true);
  offset += 4;
  writeString("WAVE");

  writeString("fmt ");
  view.setUint32(offset, fmtChunkSize, true);
  offset += 4;
  view.setUint16(offset, 3, true);
  offset += 2;
  view.setUint16(offset, 1, true);
  offset += 2;
  view.setUint32(offset, sampleRate, true);
  offset += 4;
  view.setUint32(offset, sampleRate * bytesPerSample, true);
  offset += 4;
  view.setUint16(offset, bytesPerSample, true);
  offset += 2;
  view.setUint16(offset, 32, true);
  offset += 2;

  writeString("clm ");
  view.setUint32(offset, clmPaddedSize, true);
  offset += 4;
  for (let i = 0; i < clmSize; i++) {
    view.setUint8(offset++, clmString.charCodeAt(i));
  }
  if (clmSize % 2 !== 0) {
    view.setUint8(offset++, 0);
  }

  writeString("data");
  view.setUint32(offset, dataSize, true);
  offset += 4;

  for (let f = 0; f < numFrames; f++) {
    const frame = frames[f];
    for (let s = 0; s < samplesPerFrame; s++) {
      view.setFloat32(offset, frame[s], true);
      offset += 4;
    }
  }

  return buffer;
}

export default function App() {
  const [stage, setStage] = useState<1 | 2>(1);
  const [activeMenu, setActiveMenu] = useState<string | null>(null);
  const [showAboutModal, setShowAboutModal] = useState<boolean>(false);

  // Stage 1 Image States
  const [imageSrc, setImageSrc] = useState<string | null>(null);
  const [imageName, setImageName] = useState<string>("NO_IMAGE.BMP");
  const [detectedColors, setDetectedColors] = useState<ColorSwatch[]>([]);
  const [isDragging, setIsDragging] = useState(false);

  // Stage 2 Parameters
  const [numFrames, setNumFrames] = useState<number>(128);
  const [scanDirection, setScanDirection] = useState<ScanDirection>("horizontal");
  const [mappingMode, setMappingMode] = useState<MappingMode>("luminance");
  const [smoothing, setSmoothing] = useState<number>(3);
  const [removeDc, setRemoveDc] = useState<boolean>(true);
  const [normalize, setNormalize] = useState<boolean>(true);
  const [loopWindowing, setLoopWindowing] = useState<boolean>(true);
  const [edgeTaper, setEdgeTaper] = useState<number>(48);
  const [invertWave, setInvertWave] = useState<boolean>(false);
  const [spectralTilt, setSpectralTilt] = useState<number>(0);
  const [spectralHarmonics, setSpectralHarmonics] = useState<number>(128);
  const [hpfCutoff, setHpfCutoff] = useState<number>(1);
  const [lpfCutoff, setLpfCutoff] = useState<number>(256);
  const [spectralShapeMode, setSpectralShapeMode] = useState<SpectralShapingMode>("full");
  const [waveDrive, setWaveDrive] = useState<number>(0);

  const [activeFrameIndex, setActiveFrameIndex] = useState<number>(0);
  const [wavetableFrames, setWavetableFrames] = useState<Float32Array[]>([]);

  // Audio Engine State
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [auditionPitch, setAuditionPitch] = useState<number>(130.81);
  const [volume, setVolume] = useState<number>(0.65);
  const [isLfoScanning, setIsLfoScanning] = useState<boolean>(false);

  // Refs
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const waterfallCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const oscilloscopeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rawImageRef = useRef<HTMLImageElement | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const audioBufferNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const lfoAnimFrameRef = useRef<number | null>(null);
  const sweepStartTimeRef = useRef<number>(0);
  const lastDrawnFrameRef = useRef<number>(-1);

  const analyzeColors = (img: HTMLImageElement) => {
    const offCanvas = document.createElement("canvas");
    const sampleSize = 128;
    offCanvas.width = sampleSize;
    offCanvas.height = sampleSize;
    const ctx = offCanvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(img, 0, 0, sampleSize, sampleSize);
    const imgData = ctx.getImageData(0, 0, sampleSize, sampleSize).data;
    const bucketCounts: { [key: string]: { count: number; r: number; g: number; b: number } } = {};
    const totalPixels = sampleSize * sampleSize;

    for (let i = 0; i < imgData.length; i += 4) {
      const qr = Math.floor(imgData[i] / 32) * 32;
      const qg = Math.floor(imgData[i + 1] / 32) * 32;
      const qb = Math.floor(imgData[i + 2] / 32) * 32;
      const key = qr + "," + qg + "," + qb;
      if (!bucketCounts[key]) {
        bucketCounts[key] = { count: 0, r: qr + 16, g: qg + 16, b: qb + 16 };
      }
      bucketCounts[key].count++;
    }

    const swatches: ColorSwatch[] = Object.values(bucketCounts)
      .sort((a, b) => b.count - a.count)
      .slice(0, 7)
      .map((b) => {
        const hex = "#" + b.r.toString(16).padStart(2, "0") + b.g.toString(16).padStart(2, "0") + b.b.toString(16).padStart(2, "0");
        const lum = (0.299 * b.r + 0.587 * b.g + 0.114 * b.b) / 255;
        const percent = Math.round((b.count / totalPixels) * 100);
        return { hex, r: b.r, g: b.g, b: b.b, lum, percent };
      });
    setDetectedColors(swatches);
  };

  const handleFileUpload = (file: File) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const result = e.target?.result as string;
      const img = new Image();
      img.src = result;
      img.onload = () => {
        rawImageRef.current = img;
        setImageSrc(result);
        setImageName(file.name.toUpperCase());
        analyzeColors(img);
      };
    };
    reader.readAsDataURL(file);
  };

  const generateWavetable = useCallback(() => {
    if (!rawImageRef.current) return;
    const img = rawImageRef.current;
    const SAMPLES_PER_FRAME = 2048;

    const offCanvas = document.createElement("canvas");
    offCanvas.width = scanDirection === "horizontal" ? SAMPLES_PER_FRAME : numFrames;
    offCanvas.height = scanDirection === "horizontal" ? numFrames : SAMPLES_PER_FRAME;

    const ctx = offCanvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(img, 0, 0, offCanvas.width, offCanvas.height);
    const imgData = ctx.getImageData(0, 0, offCanvas.width, offCanvas.height).data;
    const frames: Float32Array[] = [];

    for (let f = 0; f < numFrames; f++) {
      const frameBuffer = new Float32Array(SAMPLES_PER_FRAME);
      for (let s = 0; s < SAMPLES_PER_FRAME; s++) {
        const pixelIndex = (scanDirection === "horizontal" ? (f * SAMPLES_PER_FRAME + s) : (s * numFrames + f)) * 4;
        const r = imgData[pixelIndex];
        const g = imgData[pixelIndex + 1];
        const b = imgData[pixelIndex + 2];
        let sampleVal = 0;

        switch (mappingMode) {
          case "luminance":
            sampleVal = ((0.299 * r + 0.587 * g + 0.114 * b) / 127.5) - 1.0;
            break;
          case "rgb_additive": {
            const phase = (s / SAMPLES_PER_FRAME) * 2 * Math.PI;
            sampleVal = (r / 255) * Math.sin(phase) + (g / 255) * Math.sin(phase * 2) * 0.7 + (b / 255) * Math.sin(phase * 4) * 0.4;
            break;
          }
          case "hsl_phase": {
            const max = Math.max(r, g, b);
            const min = Math.min(r, g, b);
            const d = max - min;
            let h = 0;
            if (d !== 0) {
              if (max === r) h = ((g - b) / d) % 6;
              else if (max === g) h = (b - r) / d + 2;
              else h = (r - g) / d + 4;
              h *= 60;
            }
            sampleVal = Math.tanh(Math.sin((s / SAMPLES_PER_FRAME) * 2 * Math.PI + (h / 360) * Math.PI) * 2.0);
            break;
          }
          case "color_diff":
            sampleVal = ((r - b) / 255) * 0.7 + ((g / 255) * 2 - 1) * 0.3;
            break;
        }
        frameBuffer[s] = sampleVal;
      }

      if (smoothing > 0) {
        const smoothed = new Float32Array(SAMPLES_PER_FRAME);
        const radius = Math.floor(smoothing * 1.5);
        for (let s = 0; s < SAMPLES_PER_FRAME; s++) {
          let sum = 0, weightSum = 0;
          for (let k = -radius; k <= radius; k++) {
            const idx = (s + k + SAMPLES_PER_FRAME) % SAMPLES_PER_FRAME;
            const weight = Math.exp(-(k * k) / (2 * (smoothing * 0.8 || 1)));
            sum += frameBuffer[idx] * weight;
            weightSum += weight;
          }
          smoothed[s] = sum / weightSum;
        }
        frameBuffer.set(smoothed);
      }

      if (loopWindowing && edgeTaper > 0) {
        for (let s = 0; s < edgeTaper; s++) {
          const factor = 0.5 * (1 - Math.cos((s / edgeTaper) * Math.PI));
          const tailIdx = SAMPLES_PER_FRAME - 1 - s;
          frameBuffer[s] *= factor;
          frameBuffer[tailIdx] *= factor;
        }
      }

      const needsSpectral = spectralTilt !== 0 || hpfCutoff > 1 || lpfCutoff < 256 || spectralHarmonics < 128 || spectralShapeMode !== "full";
      if (needsSpectral) {
        const real = new Float32Array(SAMPLES_PER_FRAME);
        const imag = new Float32Array(SAMPLES_PER_FRAME);
        real.set(frameBuffer);
        fftRadix2(real, imag, false);
        const halfN = SAMPLES_PER_FRAME / 2;

        for (let k = 1; k < halfN; k++) {
          let mult = 1.0;

          if (hpfCutoff > 1 && k < hpfCutoff) {
            const roll = Math.sin((k / hpfCutoff) * (Math.PI / 2));
            mult *= roll * roll;
          }

          if (lpfCutoff < 256 && k > lpfCutoff) {
            const roll = Math.max(0, 1 - (k - lpfCutoff) / 16);
            mult *= roll * roll;
          }

          if (k > spectralHarmonics) mult = 0;
          else {
            if (spectralTilt !== 0) mult *= Math.pow(k / 16, spectralTilt / 60);
            if (spectralShapeMode === "odd_only" && k % 2 === 0) mult *= 0.05;
            if (spectralShapeMode === "even_only" && k % 2 !== 0 && k > 1) mult *= 0.05;
            if (spectralShapeMode === "comb") mult *= (Math.cos((k / 8) * Math.PI) + 1) * 0.5;
            if (spectralShapeMode === "peak_sharpen") mult *= Math.min(2.5, 0.4 + Math.hypot(real[k], imag[k]) * 3);
          }
          real[k] *= mult; imag[k] *= mult;
          real[SAMPLES_PER_FRAME - k] *= mult; imag[SAMPLES_PER_FRAME - k] *= mult;
        }
        fftRadix2(real, imag, true);
        frameBuffer.set(real);
      }

      if (invertWave) {
        for (let s = 0; s < SAMPLES_PER_FRAME; s++) frameBuffer[s] = -frameBuffer[s];
      }

      if (waveDrive > 0) {
        const driveGain = 1 + (waveDrive / 100) * 3.5;
        for (let s = 0; s < SAMPLES_PER_FRAME; s++) frameBuffer[s] = Math.tanh(frameBuffer[s] * driveGain);
      }

      if (removeDc) {
        let mean = 0;
        for (let s = 0; s < SAMPLES_PER_FRAME; s++) mean += frameBuffer[s];
        mean /= SAMPLES_PER_FRAME;
        for (let s = 0; s < SAMPLES_PER_FRAME; s++) frameBuffer[s] -= mean;
      }

      if (normalize) {
        let peak = 0;
        for (let s = 0; s < SAMPLES_PER_FRAME; s++) {
          const a = Math.abs(frameBuffer[s]);
          if (a > peak) peak = a;
        }
        if (peak > 0.001) {
          for (let s = 0; s < SAMPLES_PER_FRAME; s++) frameBuffer[s] = (frameBuffer[s] / peak) * 0.95;
        }
      }

      frames.push(frameBuffer);
    }

    setWavetableFrames(frames);
  }, [imageSrc, numFrames, scanDirection, mappingMode, smoothing, removeDc, normalize, loopWindowing, edgeTaper, hpfCutoff, lpfCutoff, invertWave, spectralTilt, spectralHarmonics, spectralShapeMode, waveDrive]);

  useEffect(() => {
    generateWavetable();
  }, [generateWavetable]);

  const initAudio = () => {
    if (!audioCtxRef.current) {
      const ctx = new AudioContext();
      const gain = ctx.createGain();
      gain.gain.value = volume;
      gain.connect(ctx.destination);
      audioCtxRef.current = ctx;
      gainNodeRef.current = gain;
    }
    if (audioCtxRef.current.state === "suspended") {
      audioCtxRef.current.resume();
    }
  };

  const startPlayback = useCallback((sweep: boolean, frameIdx?: number) => {
    if (!audioCtxRef.current || !gainNodeRef.current || wavetableFrames.length === 0) return;
    const ctx = audioCtxRef.current;
    const targetIdx = frameIdx !== undefined ? frameIdx : activeFrameIndex;

    if (audioBufferNodeRef.current) {
      try {
        audioBufferNodeRef.current.stop();
        audioBufferNodeRef.current.disconnect();
      } catch {}
      audioBufferNodeRef.current = null;
    }

    const baseFreq = ctx.sampleRate / 2048;
    const rateVal = auditionPitch / baseFreq;

    if (sweep) {
      const cyclesPerFrame = 2;
      const totalFrames = wavetableFrames.length;
      const totalSamples = totalFrames * cyclesPerFrame * 2048;
      const buffer = ctx.createBuffer(1, totalSamples, ctx.sampleRate);
      const ch = buffer.getChannelData(0);

      let offset = 0;
      for (let f = 0; f < totalFrames; f++) {
        const frame = wavetableFrames[f];
        for (let c = 0; c < cyclesPerFrame; c++) {
          ch.set(frame, offset);
          offset += 2048;
        }
      }

      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.playbackRate.value = rateVal;
      source.connect(gainNodeRef.current);
      source.start();
      audioBufferNodeRef.current = source;
      sweepStartTimeRef.current = ctx.currentTime;
    } else {
      const frame = wavetableFrames[targetIdx] || wavetableFrames[0];
      if (!frame) return;
      const buffer = ctx.createBuffer(1, 2048, ctx.sampleRate);
      buffer.getChannelData(0).set(frame);

      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.playbackRate.value = rateVal;
      source.connect(gainNodeRef.current);
      source.start();
      audioBufferNodeRef.current = source;
    }
  }, [wavetableFrames, auditionPitch, activeFrameIndex]);

  const togglePlay = () => {
    initAudio();
    if (isPlaying) {
      if (audioBufferNodeRef.current) {
        try { audioBufferNodeRef.current.stop(); } catch {}
      }
      setIsPlaying(false);
      setIsLfoScanning(false);
    } else {
      setIsPlaying(true);
      startPlayback(isLfoScanning, activeFrameIndex);
    }
  };

  const toggleSweep = () => {
    initAudio();
    if (!isPlaying) {
      setIsPlaying(true);
      setIsLfoScanning(true);
      startPlayback(true);
    } else {
      const nextSweep = !isLfoScanning;
      setIsLfoScanning(nextSweep);
      startPlayback(nextSweep, activeFrameIndex);
    }
  };

  useEffect(() => {
    if (isPlaying && !isLfoScanning) {
      startPlayback(false, activeFrameIndex);
    }
  }, [activeFrameIndex, isPlaying, isLfoScanning, startPlayback]);

  useEffect(() => {
    if (!isLfoScanning || !isPlaying) {
      if (lfoAnimFrameRef.current) cancelAnimationFrame(lfoAnimFrameRef.current);
      return;
    }

    const loop = () => {
      if (!audioCtxRef.current || wavetableFrames.length === 0) return;
      const ctx = audioCtxRef.current;
      const baseFreq = ctx.sampleRate / 2048;
      const rateVal = auditionPitch / baseFreq;
      const totalFrames = wavetableFrames.length;
      const cyclesPerFrame = 2;
      const totalSamples = totalFrames * cyclesPerFrame * 2048;
      const durationSeconds = totalSamples / (ctx.sampleRate * rateVal);

      const elapsed = (ctx.currentTime - sweepStartTimeRef.current) % durationSeconds;
      const phase = Math.max(0, Math.min(1, elapsed / durationSeconds));
      const currentF = Math.min(totalFrames - 1, Math.floor(phase * totalFrames));

      if (currentF !== lastDrawnFrameRef.current) {
        lastDrawnFrameRef.current = currentF;
        setActiveFrameIndex(currentF);
      }

      lfoAnimFrameRef.current = requestAnimationFrame(loop);
    };

    lfoAnimFrameRef.current = requestAnimationFrame(loop);
    return () => {
      if (lfoAnimFrameRef.current) cancelAnimationFrame(lfoAnimFrameRef.current);
    };
  }, [isLfoScanning, isPlaying, auditionPitch, wavetableFrames.length]);

  // Canvas Drawing
  useEffect(() => {
    const canvas = waterfallCanvasRef.current;
    if (!canvas || wavetableFrames.length === 0) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    canvas.width = w; canvas.height = h;
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, w, h);

    const totalF = wavetableFrames.length;
    const step = Math.max(1, Math.floor(totalF / 48));
    for (let f = 0; f < totalF; f += step) {
      const frame = wavetableFrames[f];
      const normF = f / totalF;
      const startX = 25 + normF * 55;
      const endX = w - 25 - (1 - normF) * 55;
      const baseY = 25 + normF * (h - 50);

      ctx.beginPath();
      for (let p = 0; p <= 100; p++) {
        const sIdx = Math.floor((p / 100) * 2047);
        const px = startX + (p / 100) * (endX - startX);
        const py = baseY - (frame[sIdx] || 0) * 16;
        if (p === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.lineTo(endX, baseY + 3); ctx.lineTo(startX, baseY + 3); ctx.closePath();
      ctx.fillStyle = "#000000"; ctx.fill();
      ctx.strokeStyle = Math.abs(f - activeFrameIndex) < step ? "#ffffff" : "#00ff00";
      ctx.lineWidth = Math.abs(f - activeFrameIndex) < step ? 2 : 1;
      ctx.stroke();
    }
  }, [wavetableFrames, activeFrameIndex, stage]);

  useEffect(() => {
    const canvas = oscilloscopeCanvasRef.current;
    if (!canvas || wavetableFrames.length === 0) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    canvas.width = w; canvas.height = h;
    ctx.fillStyle = "#000000"; ctx.fillRect(0, 0, w, h);
    const frame = wavetableFrames[activeFrameIndex] || wavetableFrames[0];
    if (!frame) return;

    ctx.strokeStyle = "#00ff00";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let p = 0; p < 200; p++) {
      const x = (p / 199) * w;
      const y = h / 2 - frame[Math.floor((p / 199) * 2047)] * (h * 0.42);
      if (p === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }, [wavetableFrames, activeFrameIndex, stage]);

  const handleExportWav = () => {
    if (wavetableFrames.length === 0) return;
    const wavBuffer = createSerumVitalWav(wavetableFrames, 2048, 44100);
    const blob = new Blob([wavBuffer], { type: "audio/wav" });
    const cleanName = imageName.replace(/\.[^/.]+$/, "");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "WT_" + cleanName + "_" + numFrames + "F.WAV";
    a.click();
  };

  return (
    <div className="min-h-screen w-full flex flex-col items-center justify-center p-2 bg-[#008080] font-sans text-xs select-none">
      <div className="w-full max-w-5xl bg-[#c0c0c0] border-2 border-t-white border-l-white border-b-black border-r-black shadow-2xl flex flex-col">
        {/* Title Bar */}
        <div className="bg-gradient-to-r from-[#000080] to-[#1084d0] px-2 py-1 flex items-center justify-between text-white font-bold">
          <div className="flex items-center gap-1.5">
            <img src={APP_ICON_URL} alt="icon" className="w-4 h-4 object-contain [image-rendering:pixelated]" />
            <span className="text-[12px]">Wavetable Maker Tool</span>
          </div>
        </div>

        {/* Windows 98 Menu Bar */}
        <div className="bg-[#c0c0c0] px-2 py-0.5 border-b border-[#808080] flex items-center gap-2 sm:gap-4 text-black text-[12px] relative flex-wrap">
          {/* File Menu */}
          <div className="relative">
            <button
              onClick={() => setActiveMenu(activeMenu === "file" ? null : "file")}
              className={"px-2 py-1 min-h-[28px] flex items-center hover:bg-[#000080] hover:text-white " + (activeMenu === "file" ? "bg-[#000080] text-white" : "")}
            >
              <span className="underline">F</span>ile
            </button>
            {activeMenu === "file" && (
              <div className="absolute left-0 top-full mt-0.5 w-44 bg-[#c0c0c0] border-2 border-t-white border-l-white border-b-black border-r-black shadow-md z-50 py-1">
                <button
                  onClick={() => {
                    fileInputRef.current?.click();
                    setActiveMenu(null);
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-[#000080] hover:text-white flex items-center gap-2"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  Open Image...
                </button>
                <button
                  onClick={() => {
                    handleExportWav();
                    setActiveMenu(null);
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-[#000080] hover:text-white flex items-center gap-2"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export .WAV
                </button>
              </div>
            )}
          </div>

          {/* View Menu */}
          <div className="relative">
            <button
              onClick={() => setActiveMenu(activeMenu === "view" ? null : "view")}
              className={"px-2 py-1 min-h-[28px] flex items-center hover:bg-[#000080] hover:text-white " + (activeMenu === "view" ? "bg-[#000080] text-white" : "")}
            >
              <span className="underline">V</span>iew
            </button>
            {activeMenu === "view" && (
              <div className="absolute left-0 top-full mt-0.5 w-44 bg-[#c0c0c0] border-2 border-t-white border-l-white border-b-black border-r-black shadow-md z-50 py-1">
                <button
                  onClick={() => {
                    setStage(1);
                    setActiveMenu(null);
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-[#000080] hover:text-white"
                >
                  Tab: Graphic Acquisition
                </button>
                <button
                  onClick={() => {
                    setStage(2);
                    setActiveMenu(null);
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-[#000080] hover:text-white"
                >
                  Tab: Wavetable Editor
                </button>
              </div>
            )}
          </div>

          {/* Help Menu */}
          <button
            onClick={() => setShowAboutModal(true)}
            className="px-2 py-1 min-h-[28px] flex items-center hover:bg-[#000080] hover:text-white font-bold"
          >
            <span className="underline">H</span>elp
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-2 pt-2 bg-[#c0c0c0] flex items-end gap-1 border-b border-white">
          <button
            onClick={() => setStage(1)}
            className={"px-3 py-1 text-[12px] border-t-2 border-l-2 border-r-2 " + (
              stage === 1 ? "bg-[#c0c0c0] border-t-white border-l-white border-r-black font-bold -mb-[2px] pb-1.5 z-10" : "bg-[#b0b0b0]"
            )}
          >
            Stage 1: Graphic Acquisition
          </button>
          <button
            onClick={() => setStage(2)}
            className={"px-3 py-1 text-[12px] border-t-2 border-l-2 border-r-2 " + (
              stage === 2 ? "bg-[#c0c0c0] border-t-white border-l-white border-r-black font-bold -mb-[2px] pb-1.5 z-10" : "bg-[#b0b0b0]"
            )}
          >
            Stage 2: Wavetable Editor & DSP
          </button>
        </div>

        {/* Content Area */}
        <div className="p-3 bg-[#c0c0c0] border-l-2 border-r-2 border-b-2 border-l-white border-r-black border-b-black flex-1 flex flex-col gap-3">
          {stage === 1 && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <fieldset className="md:col-span-8 border-2 border-t-[#808080] border-l-[#808080] border-b-white border-r-white p-3 flex flex-col gap-2">
                <legend className="px-1 text-black font-bold">Graphic Viewport</legend>
                <div
                  onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragging(false);
                    if (e.dataTransfer.files?.[0]) handleFileUpload(e.dataTransfer.files[0]);
                  }}
                  className={"w-full aspect-square max-h-[380px] bg-black border-2 border-t-[#808080] border-l-[#808080] border-b-white border-r-white relative flex items-center justify-center " + (isDragging ? "outline-dashed outline-2 outline-green-400" : "")}
                >
                  {imageSrc ? (
                    <img src={imageSrc} alt="source" className="w-full h-full object-contain" />
                  ) : (
                    <div className="text-center font-mono text-gray-500">
                      <div className="text-green-400 font-bold">[ NO GRAPHIC LOADED ]</div>
                      <div>Drop an image or click Browse below</div>
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-2 pt-2 border-t border-[#808080]">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => { if (e.target.files?.[0]) handleFileUpload(e.target.files[0]); }}
                  />
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    className="px-3 py-1 bg-[#c0c0c0] border-2 border-t-white border-l-white border-b-black border-r-black font-bold flex items-center gap-1.5"
                  >
                    <FolderOpen className="w-3.5 h-3.5" /> Browse Image...
                  </button>
                  <span className="font-mono text-xs px-2 py-0.5 bg-white border border-[#808080]">{imageName}</span>
                  <button
                    onClick={() => { if (imageSrc) setStage(2); }}
                    className="ml-auto px-4 py-1 bg-[#000080] text-white border-2 border-t-white border-l-white border-b-black border-r-black font-bold"
                  >
                    Next: Edit Wavetable &gt;&gt;
                  </button>
                </div>
              </fieldset>

              <fieldset className="md:col-span-4 border-2 border-t-[#808080] border-l-[#808080] border-b-white border-r-white p-3 flex flex-col gap-2">
                <legend className="px-1 text-black font-bold">Detected Palette</legend>
                {detectedColors.map((col, idx) => (
                  <div key={idx} className="flex items-center justify-between p-1 bg-white border border-[#808080] font-mono text-[11px]">
                    <div className="flex items-center gap-2">
                      <div className="w-4 h-4 border border-black" style={{ backgroundColor: col.hex }} />
                      <span>{col.hex}</span>
                    </div>
                    <span>{col.percent}%</span>
                  </div>
                ))}
              </fieldset>
            </div>
          )}

          {stage === 2 && (
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                <fieldset className="md:col-span-8 border-2 border-t-[#808080] border-l-[#808080] border-b-white border-r-white p-2 flex flex-col gap-1.5">
                  <legend className="px-1 text-black font-bold">3D Waterfall Vector Oscilloscope</legend>
                  <div className="w-full h-64 bg-black border-2 border-t-[#808080] border-l-[#808080] border-b-white border-r-white">
                    <canvas ref={waterfallCanvasRef} className="w-full h-full cursor-pointer" />
                  </div>
                  <div className="flex items-center gap-2 pt-1 font-mono">
                    <span className="font-bold">FRAME:</span>
                    <input
                      type="range"
                      min={0}
                      max={numFrames - 1}
                      value={activeFrameIndex}
                      onChange={(e) => setActiveFrameIndex(Number(e.target.value))}
                      className="flex-1 accent-[#000080]"
                    />
                    <span className="bg-white px-2 py-0.5 border border-[#808080] font-bold">{activeFrameIndex + 1}/{numFrames}</span>
                  </div>
                </fieldset>

                <div className="md:col-span-4 flex flex-col gap-3">
                  <fieldset className="border-2 border-t-[#808080] border-l-[#808080] border-b-white border-r-white p-2 flex flex-col gap-1">
                    <legend className="px-1 text-black font-bold">Single Cycle Vector</legend>
                    <div className="w-full h-24 bg-black border-2 border-t-[#808080] border-l-[#808080] border-b-white border-r-white">
                      <canvas ref={oscilloscopeCanvasRef} className="w-full h-full" />
                    </div>
                  </fieldset>

                  <fieldset className="border-2 border-t-[#808080] border-l-[#808080] border-b-white border-r-white p-2 flex flex-col gap-2">
                    <legend className="px-1 text-black font-bold">Synth Audition Deck</legend>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        onClick={togglePlay}
                        className={"py-1.5 px-2 font-bold border-2 border-t-white border-l-white border-b-black border-r-black flex items-center justify-center gap-1.5 " + (
                          isPlaying ? "bg-red-600 text-white" : "bg-[#c0c0c0] text-black"
                        )}
                      >
                        {isPlaying ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 fill-current" />}
                        {isPlaying ? "HALT" : "PLAY"}
                      </button>
                      <button
                        onClick={toggleSweep}
                        className={"py-1.5 px-2 font-bold border-2 border-t-white border-l-white border-b-black border-r-black flex items-center justify-center gap-1 " + (
                          isLfoScanning ? "bg-[#000080] text-white" : "bg-[#c0c0c0] text-black"
                        )}
                      >
                        <RefreshCw className={"w-3 h-3 " + (isLfoScanning ? "animate-spin" : "")} />
                        SWEEP
                      </button>
                    </div>

                    <div className="flex items-center gap-2 pt-1 border-t border-[#808080]">
                      <Volume2 className="w-3.5 h-3.5" />
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.01}
                        value={volume}
                        onChange={(e) => setVolume(Number(e.target.value))}
                        className="w-full accent-[#000080]"
                      />
                    </div>

                    {/* Octave Selection */}
                    <div className="flex items-center justify-between text-[11px] font-mono pt-1 border-t border-[#808080]">
                      <span className="font-bold">PITCH:</span>
                      <div className="flex items-center gap-1">
                        {[
                          { l: "C1", f: 32.70 },
                          { l: "C2", f: 65.41 },
                          { l: "C3", f: 130.81 },
                          { l: "C4", f: 261.63 },
                          { l: "C5", f: 523.25 },
                        ].map((n, i) => (
                          <button
                            key={i}
                            onClick={() => setAuditionPitch(n.f)}
                            className={"px-1.5 py-0.5 border-2 text-[10px] " + (
                              auditionPitch === n.f
                                ? "bg-[#000080] text-white border-t-black border-l-black border-b-white border-r-white font-bold"
                                : "bg-[#c0c0c0] text-black border-t-white border-l-white border-b-black border-r-black"
                            )}
                          >
                            {n.l}
                          </button>
                        ))}
                      </div>
                    </div>
                  </fieldset>
                </div>
              </div>

              {/* DSP Parameter Controls */}
              <fieldset className="border-2 border-t-[#808080] border-l-[#808080] border-b-white border-r-white p-2.5 flex flex-col gap-3">
                <legend className="px-1 text-black font-bold">Wavetable Parameters</legend>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                  <div className="flex flex-col gap-1">
                    <label className="font-bold">Mapping Mode:</label>
                    <select
                      value={mappingMode}
                      onChange={(e) => setMappingMode(e.target.value as MappingMode)}
                      className="bg-white border-2 border-t-[#808080] border-l-[#808080] border-b-white border-r-white p-1"
                    >
                      <option value="luminance">Luminance (Heightmap)</option>
                      <option value="rgb_additive">RGB Additive Harmonics</option>
                      <option value="hsl_phase">HSL Phase & Drive</option>
                      <option value="color_diff">Color Diff (R-B Contrast)</option>
                    </select>
                  </div>

                  <div className="flex flex-col gap-1">
                    <label className="font-bold">Frames:</label>
                    <div className="grid grid-cols-4 gap-1">
                      {[32, 64, 128, 256].map((f) => (
                        <button
                          key={f}
                          onClick={() => setNumFrames(f)}
                          className={"py-1 font-mono border-2 " + (
                            numFrames === f ? "bg-[#000080] text-white border-t-black border-l-black border-b-white border-r-white font-bold" : "bg-[#c0c0c0]"
                          )}
                        >
                          {f}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-col gap-1">
                    <label className="font-bold">Scan Axis:</label>
                    <div className="grid grid-cols-2 gap-1">
                      <button
                        onClick={() => setScanDirection("horizontal")}
                        className={"py-1 border-2 " + (scanDirection === "horizontal" ? "bg-[#000080] text-white font-bold" : "bg-[#c0c0c0]")}
                      >
                        Horiz
                      </button>
                      <button
                        onClick={() => setScanDirection("vertical")}
                        className={"py-1 border-2 " + (scanDirection === "vertical" ? "bg-[#000080] text-white font-bold" : "bg-[#c0c0c0]")}
                      >
                        Vert
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-col gap-1">
                    <div className="flex justify-between font-bold">
                      <span>Anti-Alias:</span>
                      <span>{smoothing}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={8}
                      value={smoothing}
                      onChange={(e) => setSmoothing(Number(e.target.value))}
                      className="accent-[#000080]"
                    />
                  </div>
                </div>

                {/* Advanced Spectral & Shaping Box */}
                <fieldset className="border border-[#808080] p-2 flex flex-col gap-2 bg-[#b8b8b8]">
                  <legend className="px-1 text-black font-bold text-[11px]">
                    Advanced Spectral Shaping Engine (FFT 2048)
                  </legend>

                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                    <div className="flex flex-col gap-1">
                      <label className="text-[11px] font-bold">Harmonic Filter:</label>
                      <select
                        value={spectralShapeMode}
                        onChange={(e) => setSpectralShapeMode(e.target.value as SpectralShapingMode)}
                        className="bg-white border-2 border-t-[#808080] border-l-[#808080] border-b-[#ffffff] border-r-[#ffffff] p-1 text-[11px]"
                      >
                        <option value="full">Full Spectrum</option>
                        <option value="odd_only">Odd Harmonics Only (Square)</option>
                        <option value="even_only">Even Harmonics Only (Octave)</option>
                        <option value="comb">Comb Resonator (Flange)</option>
                        <option value="peak_sharpen">Formant Sharpening</option>
                      </select>
                    </div>

                    <div className="flex flex-col gap-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-bold">High Pass Filter (HPF):</span>
                        <span className="font-mono">{hpfCutoff === 1 ? "OFF" : "Bin " + hpfCutoff}</span>
                      </div>
                      <input
                        type="range"
                        min={1}
                        max={48}
                        value={hpfCutoff}
                        onChange={(e) => setHpfCutoff(Number(e.target.value))}
                        className="accent-[#000080]"
                      />
                    </div>

                    <div className="flex flex-col gap-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-bold">Low Pass Filter (LPF):</span>
                        <span className="font-mono">{lpfCutoff >= 256 ? "FULL" : "Bin " + lpfCutoff}</span>
                      </div>
                      <input
                        type="range"
                        min={16}
                        max={256}
                        value={lpfCutoff}
                        onChange={(e) => setLpfCutoff(Number(e.target.value))}
                        className="accent-[#000080]"
                      />
                    </div>

                    <div className="flex flex-col gap-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-bold text-[#000080]">Edge Taper to 0:</span>
                        <span className="font-mono">{edgeTaper} smp</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={128}
                        value={edgeTaper}
                        onChange={(e) => setEdgeTaper(Number(e.target.value))}
                        className="accent-[#000080]"
                      />
                    </div>

                    <div className="flex flex-col gap-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-bold">Spectral Tilt:</span>
                        <span className="font-mono">{spectralTilt}%</span>
                      </div>
                      <input
                        type="range"
                        min={-80}
                        max={80}
                        value={spectralTilt}
                        onChange={(e) => setSpectralTilt(Number(e.target.value))}
                        className="accent-[#000080]"
                      />
                    </div>

                    <div className="flex flex-col gap-1">
                      <span className="font-bold text-[11px]">Harmonics Bins:</span>
                      <div className="grid grid-cols-4 gap-1">
                        {[16, 32, 64, 128].map((h) => (
                          <button
                            key={h}
                            onClick={() => setSpectralHarmonics(h)}
                            className={"py-0.5 text-[10px] font-mono border-2 " + (
                              spectralHarmonics === h
                                ? "bg-[#000080] text-white border-t-black border-l-black border-b-white border-r-white font-bold"
                                : "bg-[#c0c0c0] text-black border-t-white border-l-white border-b-black border-r-black"
                            )}
                          >
                            {h}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-col gap-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-bold">Wave Drive / Sat:</span>
                        <span className="font-mono">{waveDrive}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={waveDrive}
                        onChange={(e) => setWaveDrive(Number(e.target.value))}
                        className="accent-[#000080]"
                      />
                    </div>
                  </div>
                </fieldset>

                {/* Classic Win98 Checkboxes */}
                <div className="flex flex-wrap items-center gap-4 pt-1 font-sans text-[11px]">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={removeDc}
                      onChange={(e) => setRemoveDc(e.target.checked)}
                      className="accent-[#000080]"
                    />
                    <span>DC Offset Filter</span>
                  </label>

                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={normalize}
                      onChange={(e) => setNormalize(e.target.checked)}
                      className="accent-[#000080]"
                    />
                    <span>Peak Normalize</span>
                  </label>

                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={loopWindowing}
                      onChange={(e) => setLoopWindowing(e.target.checked)}
                      className="accent-[#000080]"
                    />
                    <span>Loop Zero-Crossing Window</span>
                  </label>

                  <label className="flex items-center gap-1.5 cursor-pointer font-bold">
                    <input
                      type="checkbox"
                      checked={invertWave}
                      onChange={(e) => setInvertWave(e.target.checked)}
                      className="accent-[#000080]"
                    />
                    <span>Invert Image / Polarity</span>
                  </label>
                </div>
              </fieldset>

              <div className="flex items-center justify-between p-2 bg-[#d0d0d0] border-2 border-t-white border-l-white border-b-[#808080] border-r-[#808080]">
                <div className="font-mono text-gray-800">Target: 32-bit Float Mono WAV (2048 smp/frame)</div>
                <button
                  onClick={handleExportWav}
                  className="px-5 py-1.5 bg-[#008000] hover:bg-[#00aa00] text-white font-bold border-2 border-t-white border-l-white border-b-black border-r-black flex items-center gap-2"
                >
                  <Download className="w-4 h-4" />
                  EXPORT WAVETABLE (.WAV)
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {showAboutModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-[9999] pointer-events-auto">
          <div className="w-full max-w-sm bg-[#c0c0c0] border-2 border-t-[#ffffff] border-l-[#ffffff] border-b-[#000000] border-r-[#000000] shadow-2xl flex flex-col">
            <div className="bg-gradient-to-r from-[#000080] to-[#1084d0] px-2 py-1 flex items-center justify-between text-white font-bold text-[11px]">
              <span>About Wavetable Maker Tool</span>
              <button
                onClick={() => setShowAboutModal(false)}
                className="w-4 h-4 bg-[#c0c0c0] text-black font-bold flex items-center justify-center text-[10px] border border-t-white border-l-white border-b-black border-r-black active:border-t-black active:border-l-black"
              >
                ✕
              </button>
            </div>
            <div className="p-4 flex flex-col gap-3 text-[12px] font-sans">
              <div className="flex items-start gap-3">
                <img
                  src={APP_ICON_URL}
                  alt="icon"
                  className="w-10 h-10 object-contain border border-black shadow-inner [image-rendering:pixelated] shrink-0"
                />
                <div className="flex flex-col gap-0.5">
                  <div className="font-bold text-[13px] text-black">Wavetable Maker Tool v1.0</div>
                  <div className="text-[11px] text-gray-800">Created by Cavlaney</div>
                  <div className="text-[11px] text-[#000080] font-mono">cavlaney.wordpress.com</div>
                </div>
              </div>

              <div className="border-t border-[#808080] border-b border-b-white my-1" />

              <div className="text-[11px] text-gray-800 font-mono">
                Standard 2048-sample Wavetable Builder
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  onClick={() => setShowAboutModal(false)}
                  className="px-5 py-1 bg-[#c0c0c0] text-black font-bold border-2 border-t-white border-l-white border-b-black border-r-black active:border-t-black active:border-l-black"
                >
                  OK
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
