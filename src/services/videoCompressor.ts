export interface VideoMetadata {
  duration: number;
  width: number;
  height: number;
  size: number;
  type: string;
}

export interface VideoCompressionOptions {
  maxWidth?: number; // undefined = original
  videoBitrateMbps: number; // e.g. 0.5 to 5.0
  fps: number; // 24, 30
  startTime: number; // seconds
  endTime: number; // seconds
  muteAudio: boolean;
}

export interface VideoCompressionResult {
  blob: Blob;
  fileName: string;
  size: number;
  mimeType: string;
  duration: number;
  width: number;
  height: number;
}

function selectSupportedMimeType(): { mimeType: string; ext: string } {
  const candidates = [
    { mimeType: 'video/webm;codecs=vp9,opus', ext: 'webm' },
    { mimeType: 'video/webm;codecs=vp8,opus', ext: 'webm' },
    { mimeType: 'video/webm;codecs=vp9', ext: 'webm' },
    { mimeType: 'video/webm;codecs=vp8', ext: 'webm' },
    { mimeType: 'video/webm', ext: 'webm' },
    { mimeType: 'video/mp4', ext: 'mp4' },
  ];

  if (typeof MediaRecorder !== 'undefined') {
    for (const c of candidates) {
      if (MediaRecorder.isTypeSupported(c.mimeType)) {
        return c;
      }
    }
  }
  return { mimeType: 'video/webm', ext: 'webm' };
}

export async function readVideoMetadata(file: File): Promise<VideoMetadata> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;

    const cleanup = () => {
      video.onloadedmetadata = null;
      video.onerror = null;
      video.src = '';
      URL.revokeObjectURL(url);
    };

    video.onloadedmetadata = () => {
      const meta: VideoMetadata = {
        duration: Number.isFinite(video.duration) ? video.duration : 0,
        width: video.videoWidth || 0,
        height: video.videoHeight || 0,
        size: file.size,
        type: file.type || 'video/mp4',
      };
      cleanup();
      resolve(meta);
    };

    video.onerror = () => {
      cleanup();
      reject(new Error('Could not read video metadata. Please ensure the video format is supported by your browser.'));
    };

    video.src = url;
  });
}

/**
 * Compresses and optionally trims a video entirely on-device using Canvas + MediaRecorder.
 * Zero server uploads and zero external WASM downloads.
 */
export async function compressVideoOnDevice(
  file: File,
  options: VideoCompressionOptions,
  onProgress?: (percent: number) => void,
  signal?: AbortSignal
): Promise<VideoCompressionResult> {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Your browser does not support on-device MediaRecorder video compression.');
  }

  const baseName = file.name.substring(0, file.name.lastIndexOf('.')) || file.name;
  const sourceUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.src = sourceUrl;
  video.playsInline = true;
  video.crossOrigin = 'anonymous';
  video.muted = options.muteAudio;
  video.volume = options.muteAudio ? 0 : 1;

  // Keep video attached offscreen so browsers reliably decode every frame
  video.style.position = 'fixed';
  video.style.top = '-9999px';
  video.style.left = '-9999px';
  video.style.width = '1px';
  video.style.height = '1px';
  video.style.opacity = '0';
  video.style.pointerEvents = 'none';
  document.body.appendChild(video);

  const cleanup = () => {
    video.pause();
    video.src = '';
    video.remove();
    URL.revokeObjectURL(sourceUrl);
  };

  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error('Failed to load video for compression.'));
    });

    const origWidth = video.videoWidth || 640;
    const origHeight = video.videoHeight || 360;
    const fullDuration = Number.isFinite(video.duration) ? video.duration : 0;

    const startTime = Math.max(0, Math.min(options.startTime, Math.max(0, fullDuration - 0.2)));
    const endTime = Math.max(startTime + 0.2, Math.min(options.endTime || fullDuration, fullDuration));
    const targetDuration = Math.max(0.2, endTime - startTime);

    let outWidth = origWidth;
    let outHeight = origHeight;
    if (options.maxWidth && origWidth > options.maxWidth) {
      const ratio = options.maxWidth / origWidth;
      outWidth = Math.round(origWidth * ratio);
      outHeight = Math.round(origHeight * ratio);
    }
    // Keep even dimensions for video encoders
    outWidth = outWidth % 2 === 0 ? outWidth : outWidth - 1;
    outHeight = outHeight % 2 === 0 ? outHeight : outHeight - 1;

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(2, outWidth);
    canvas.height = Math.max(2, outHeight);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not initialize 2D canvas context for video processing.');
    }

    const canvasStream = canvas.captureStream(options.fps || 30);

    // Try attaching original audio track if not muted
    if (!options.muteAudio) {
      try {
        const videoAny = video as HTMLVideoElement & {
          captureStream?: () => MediaStream;
          mozCaptureStream?: () => MediaStream;
        };
        const sourceStream = videoAny.captureStream?.() || videoAny.mozCaptureStream?.();
        if (sourceStream) {
          sourceStream.getAudioTracks().forEach((track) => {
            canvasStream.addTrack(track);
          });
        }
      } catch {
        // Proceed without audio if browser restricts captureStream on the element
      }
    }

    const { mimeType, ext } = selectSupportedMimeType();
    const videoBitsPerSecond = Math.round(Math.max(0.25, options.videoBitrateMbps) * 1_000_000);

    const recorder = new MediaRecorder(canvasStream, {
      mimeType,
      videoBitsPerSecond,
    });

    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) {
        chunks.push(e.data);
      }
    };

    // Seek to trim start
    video.currentTime = startTime;
    await new Promise<void>((resolve) => {
      const onSeeked = () => {
        video.removeEventListener('seeked', onSeeked);
        resolve();
      };
      video.addEventListener('seeked', onSeeked);
      setTimeout(resolve, 600);
    });

    const resultBlob = await new Promise<Blob>((resolve, reject) => {
      let stopped = false;
      let rafId = 0;

      const stopRecording = () => {
        if (stopped) return;
        stopped = true;
        cancelAnimationFrame(rafId);
        video.pause();
        if (recorder.state !== 'inactive') {
          recorder.stop();
        }
      };

      const onAbort = () => {
        stopRecording();
        reject(new DOMException('Compression cancelled', 'AbortError'));
      };

      if (signal) {
        if (signal.aborted) {
          onAbort();
          return;
        }
        signal.addEventListener('abort', onAbort, { once: true });
      }

      recorder.onerror = () => {
        signal?.removeEventListener('abort', onAbort);
        reject(new Error('MediaRecorder encountered an error during video compression.'));
      };

      recorder.onstop = () => {
        signal?.removeEventListener('abort', onAbort);
        canvasStream.getTracks().forEach((t) => t.stop());
        resolve(new Blob(chunks, { type: mimeType }));
      };

      const drawFrame = () => {
        if (stopped) return;
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const elapsed = Math.max(0, video.currentTime - startTime);
        const pct = Math.min(99, Math.round((elapsed / targetDuration) * 100));
        onProgress?.(pct);

        if (video.ended || video.currentTime >= endTime) {
          onProgress?.(100);
          stopRecording();
          return;
        }

        rafId = requestAnimationFrame(drawFrame);
      };

      recorder.start(200);
      video
        .play()
        .then(() => {
          rafId = requestAnimationFrame(drawFrame);
        })
        .catch((err) => {
          stopRecording();
          reject(new Error(`Could not start video playback for encoding: ${err?.message || err}`));
        });
    });

    return {
      blob: resultBlob,
      fileName: `${baseName}_compressed.${ext}`,
      size: resultBlob.size,
      mimeType,
      duration: targetDuration,
      width: canvas.width,
      height: canvas.height,
    };
  } finally {
    cleanup();
  }
}
