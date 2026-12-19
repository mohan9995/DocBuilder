import React, { useState, useRef, useEffect } from 'react';
import {
  Video,
  Upload,
  Download,
  Loader2,
  Scissors,
  Volume2,
  VolumeX,
  Gauge,
  Sparkles,
  AlertCircle,
  XCircle,
  RefreshCw,
} from 'lucide-react';
import {
  VideoMetadata,
  VideoCompressionResult,
  readVideoMetadata,
  compressVideoOnDevice,
} from '../../services/videoCompressor';
import { saveFileNatively } from '../../services/nativeShare';
import { incrementDocumentCount } from '../../services/counterService';
import { sounds } from '../../services/soundService';

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, '0')}`;
}

export const VideoStudio: React.FC = () => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const [file, setFile] = useState<File | null>(null);
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [metadata, setMetadata] = useState<VideoMetadata | null>(null);

  const [maxWidth, setMaxWidth] = useState<number | undefined>(1280);
  const [bitrateMbps, setBitrateMbps] = useState<number>(1.5);
  const [fps, setFps] = useState<number>(30);
  const [muteAudio, setMuteAudio] = useState<boolean>(false);
  const [startTime, setStartTime] = useState<number>(0);
  const [endTime, setEndTime] = useState<number>(0);

  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<VideoCompressionResult | null>(null);
  const [resultUrl, setResultUrl] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      if (sourceUrl) URL.revokeObjectURL(sourceUrl);
      if (resultUrl) URL.revokeObjectURL(resultUrl);
    };
  }, [sourceUrl, resultUrl]);

  const handleSelectFile = async (selected: File) => {
    setError(null);
    setResult(null);
    if (resultUrl) {
      URL.revokeObjectURL(resultUrl);
      setResultUrl(null);
    }
    if (sourceUrl) {
      URL.revokeObjectURL(sourceUrl);
    }

    try {
      const meta = await readVideoMetadata(selected);
      const url = URL.createObjectURL(selected);
      setFile(selected);
      setSourceUrl(url);
      setMetadata(meta);
      setStartTime(0);
      setEndTime(Number(meta.duration.toFixed(1)));
      sounds.playDrop();
    } catch (err: any) {
      setError(err?.message || 'Unable to load this video file.');
    }
  };

  const handleCompress = async () => {
    if (!file || !metadata) return;
    setError(null);
    setIsProcessing(true);
    setProgress(0);
    setResult(null);
    if (resultUrl) {
      URL.revokeObjectURL(resultUrl);
      setResultUrl(null);
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const res = await compressVideoOnDevice(
        file,
        {
          maxWidth,
          videoBitrateMbps: bitrateMbps,
          fps,
          startTime,
          endTime: endTime || metadata.duration,
          muteAudio,
        },
        (pct) => setProgress(pct),
        controller.signal
      );

      const url = URL.createObjectURL(res.blob);
      setResult(res);
      setResultUrl(url);
      incrementDocumentCount();
      sounds.playSuccess();
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        setError('Compression cancelled.');
      } else {
        setError(err?.message || 'Video compression failed. Try lowering resolution or bitrate.');
      }
    } finally {
      setIsProcessing(false);
      abortControllerRef.current = null;
    }
  };

  const handleCancel = () => {
    abortControllerRef.current?.abort();
  };

  const estimatedBytes = metadata
    ? Math.round(
        Math.max(0.2, (endTime || metadata.duration) - startTime) *
          ((bitrateMbps * 1_000_000) / 8 + (muteAudio ? 0 : 128_000 / 8))
      )
    : 0;

  const savingsPct =
    result && file && result.size < file.size
      ? Math.round(((file.size - result.size) / file.size) * 100)
      : null;

  return (
    <div className="space-y-4 sm:space-y-5 animate-in fade-in duration-300">
      <div className="bg-slate-900/90 rounded-2xl sm:rounded-3xl border border-slate-800/80 p-4 sm:p-6 shadow-2xl backdrop-blur-xl">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-800 gap-2">
          <div className="flex items-center space-x-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400 flex items-center justify-center flex-shrink-0">
              <Video className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-bold text-white text-sm sm:text-base tracking-tight truncate">
                Video Compressor & Trimmer
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                100% on-device via Canvas & MediaRecorder — zero uploads
              </p>
            </div>
          </div>

          {file && (
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={isProcessing}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 text-xs font-semibold border border-slate-700"
            >
              Change Video
            </button>
          )}
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="video/mp4,video/webm,video/quicktime,video/*"
          className="hidden"
          onChange={(e) => {
            const selected = e.target.files?.[0];
            if (selected) handleSelectFile(selected);
            e.target.value = '';
          }}
        />

        {/* Upload Empty State */}
        {!file || !sourceUrl || !metadata ? (
          <div
            onClick={() => fileInputRef.current?.click()}
            className="mt-5 flex flex-col items-center justify-center py-12 px-6 rounded-2xl bg-slate-950/60 border border-dashed border-slate-700/80 hover:border-indigo-500/60 hover:bg-slate-900/40 cursor-pointer transition-all text-center group"
          >
            <div className="w-16 h-16 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-400 flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
              <Upload className="w-8 h-8" />
            </div>
            <h3 className="text-white font-bold text-base mb-1">
              Drop a video or browse your device
            </h3>
            <p className="text-xs text-slate-400 max-w-md mb-4">
              Supports MP4, WebM, and MOV videos. Processing happens in real time inside your browser memory with zero server uploads. Recommended for clips under 200 MB.
            </p>
            <span className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shadow-lg shadow-indigo-600/20">
              Choose Video
            </span>
          </div>
        ) : (
          <div className="mt-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Left: Preview */}
            <div className="lg:col-span-7 space-y-3">
              <div className="rounded-2xl overflow-hidden bg-black border border-slate-800 aspect-video flex items-center justify-center">
                <video
                  src={resultUrl || sourceUrl}
                  controls
                  playsInline
                  className="w-full h-full object-contain"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-slate-300">
                <span className="px-2.5 py-1 rounded-lg bg-slate-800/80 border border-slate-700/60 truncate max-w-[220px]">
                  {file.name}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-slate-800/80 border border-slate-700/60">
                  {metadata.width} × {metadata.height}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-slate-800/80 border border-slate-700/60">
                  {formatTime(metadata.duration)}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-slate-800/80 border border-slate-700/60">
                  Original: {formatBytes(metadata.size)}
                </span>
              </div>

              {result && (
                <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-emerald-300">
                    <div className="font-bold flex items-center space-x-1.5">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Compressed Ready: {formatBytes(result.size)}</span>
                      {savingsPct !== null && savingsPct > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px]">
                          {savingsPct}% smaller
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-emerald-400/80 mt-0.5 font-mono">
                      {result.width} × {result.height} • {formatTime(result.duration)}
                    </div>
                  </div>
                  <button
                    onClick={() => saveFileNatively(result.blob, result.fileName)}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center space-x-1.5 shadow-lg shadow-emerald-600/20"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Video</span>
                  </button>
                </div>
              )}
            </div>

            {/* Right: Controls */}
            <div className="lg:col-span-5 space-y-4">
              {/* Resolution */}
              <div className="bg-slate-950/50 border border-slate-800/80 rounded-2xl p-3.5 space-y-2">
                <span className="text-xs font-semibold text-slate-300 block">
                  Target Resolution
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { label: 'Original', val: undefined },
                    { label: '1080p', val: 1920 },
                    { label: '720p', val: 1280 },
                    { label: '480p', val: 854 },
                    { label: '360p', val: 640 },
                  ].map((opt) => (
                    <button
                      key={opt.label}
                      onClick={() => setMaxWidth(opt.val)}
                      disabled={isProcessing}
                      className={`px-2 py-1.5 rounded-xl text-xs font-mono font-semibold transition-all ${
                        maxWidth === opt.val
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-800 text-slate-400 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Bitrate */}
              <div className="bg-slate-950/50 border border-slate-800/80 rounded-2xl p-3.5 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-300 flex items-center space-x-1.5">
                    <Gauge className="w-3.5 h-3.5 text-indigo-400" />
                    <span>Video Bitrate</span>
                  </span>
                  <span className="font-mono font-bold text-indigo-400">
                    {bitrateMbps.toFixed(1)} Mbps
                  </span>
                </div>
                <input
                  type="range"
                  min="0.4"
                  max="5.0"
                  step="0.2"
                  disabled={isProcessing}
                  value={bitrateMbps}
                  onChange={(e) => setBitrateMbps(parseFloat(e.target.value))}
                  className="w-full accent-indigo-500 cursor-pointer h-2 bg-slate-800 rounded-lg"
                />
                <div className="flex justify-between text-[10px] text-slate-500 font-mono">
                  <span>Smaller File</span>
                  <span>Est. ~{formatBytes(estimatedBytes)}</span>
                  <span>Higher Quality</span>
                </div>
              </div>

              {/* Trim Controls */}
              <div className="bg-slate-950/50 border border-slate-800/80 rounded-2xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-300 flex items-center space-x-1.5">
                    <Scissors className="w-3.5 h-3.5 text-amber-400" />
                    <span>Trim Range</span>
                  </span>
                  <span className="font-mono text-slate-400">
                    {formatTime(startTime)} – {formatTime(endTime)}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="space-y-1">
                    <span className="text-[10px] text-slate-400 block">Start (sec)</span>
                    <input
                      type="number"
                      min={0}
                      max={Math.max(0, endTime - 0.5)}
                      step={0.5}
                      disabled={isProcessing}
                      value={startTime}
                      onChange={(e) =>
                        setStartTime(
                          Math.max(0, Math.min(parseFloat(e.target.value) || 0, Math.max(0, endTime - 0.5)))
                        )
                      }
                      className="w-full px-2.5 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs font-mono"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] text-slate-400 block">End (sec)</span>
                    <input
                      type="number"
                      min={Math.min(metadata.duration, startTime + 0.5)}
                      max={metadata.duration}
                      step={0.5}
                      disabled={isProcessing}
                      value={endTime}
                      onChange={(e) =>
                        setEndTime(
                          Math.max(
                            Math.min(metadata.duration, startTime + 0.5),
                            Math.min(parseFloat(e.target.value) || metadata.duration, metadata.duration)
                          )
                        )
                      }
                      className="w-full px-2.5 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs font-mono"
                    />
                  </label>
                </div>
              </div>

              {/* FPS & Mute */}
              <div className="flex items-center justify-between gap-2 bg-slate-950/50 border border-slate-800/80 rounded-2xl p-3">
                <div className="flex items-center space-x-1.5">
                  <span className="text-xs text-slate-400 mr-1">FPS:</span>
                  {[24, 30].map((f) => (
                    <button
                      key={f}
                      disabled={isProcessing}
                      onClick={() => setFps(f)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-mono font-semibold ${
                        fps === f ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>

                <button
                  disabled={isProcessing}
                  onClick={() => setMuteAudio((m) => !m)}
                  className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                    muteAudio
                      ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                      : 'bg-slate-800 border-slate-700 text-slate-300'
                  }`}
                >
                  {muteAudio ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                  <span>{muteAudio ? 'Muted' : 'Audio On'}</span>
                </button>
              </div>

              {/* Error */}
              {error && (
                <div className="flex items-start space-x-2 p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs">
                  <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {/* Action CTA */}
              {isProcessing ? (
                <div className="space-y-2.5">
                  <div className="w-full h-2.5 bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-indigo-500 to-rose-500 transition-all duration-200"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300 flex items-center space-x-1.5">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-400" />
                      <span>Compressing on-device… {progress}%</span>
                    </span>
                    <button
                      onClick={handleCancel}
                      className="text-rose-400 hover:text-rose-300 font-semibold flex items-center space-x-1"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Cancel</span>
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  onClick={handleCompress}
                  className="w-full py-3.5 rounded-2xl font-bold text-sm bg-gradient-to-r from-indigo-500 via-indigo-600 to-violet-600 hover:from-indigo-400 hover:to-violet-500 text-white shadow-xl shadow-indigo-600/25 flex items-center justify-center space-x-2 transition-all active:scale-95"
                >
                  {result ? <RefreshCw className="w-4 h-4" /> : <Sparkles className="w-4 h-4" />}
                  <span>{result ? 'Re-Compress Video' : 'Compress Video'}</span>
                </button>
              )}

              <p className="text-[10px] text-slate-500 text-center leading-relaxed">
                Keep this tab open while compressing — encoding runs in real time inside your browser memory.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
