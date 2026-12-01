import { useLayoutEffect, useRef, useState } from 'react';
import { cameraErrorMessage } from '../lib/camera';

export function CameraScanner({ onScan }: { onScan: (value: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const callback = useRef(onScan);
  callback.current = onScan;
  const [error, setError] = useState('');
  useLayoutEffect(() => {
    const video = videoRef.current!;
    const canvas = document.createElement('canvas');
    let active = true, timer = 0, stream: MediaStream | undefined;
    function release() {
      stream?.getTracks().forEach(track => track.stop());
      if (video.srcObject === stream) video.srcObject = null;
      window.clearTimeout(timer);
    }
    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera unavailable');
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      if (!active) { release(); return; }
      video.srcObject = stream;
      await video.play();
      const [{ Html5QrcodeShim }, { Html5QrcodeSupportedFormats, BaseLoggger }] = await Promise.all([
        import('html5-qrcode/esm/code-decoder'), import('html5-qrcode/esm/core')
      ]);
      const decoder = new Html5QrcodeShim([Html5QrcodeSupportedFormats.QR_CODE],true,false,new BaseLoggger(false));
      async function frame() {
        if (!active) return;
        if (video.readyState >= 2 && video.videoWidth && video.videoHeight) {
          canvas.width = Math.min(video.videoWidth, 1280);
          canvas.height = Math.round(video.videoHeight * canvas.width / video.videoWidth);
          canvas.getContext('2d')!.drawImage(video,0,0,canvas.width,canvas.height);
          const result = await decoder.decodeRobustlyAsync(canvas).catch(() => null);
          if (active && result) { release(); callback.current(result.text); return; }
        }
        if (active) timer = window.setTimeout(() => { void frame().catch(failed); },150);
      }
      await frame();
    }
    function failed(err: unknown) { release(); if (active) setError(cameraErrorMessage(err)); }
    void start().catch(failed);
    return () => { active = false; release(); canvas.width = canvas.height = 0; };
  }, []);
  return <>{error && <p className="form-error" role="alert">{error}</p>}<video ref={videoRef} muted playsInline style={{ maxWidth: '100%', maxHeight: 360 }}/></>;
}
