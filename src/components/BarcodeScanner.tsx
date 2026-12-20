import { useEffect, useRef, useState } from "react";

interface Props {
  onCode: (code: string) => void;
  onClose: () => void;
}

interface DetectorLike {
  detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]>;
}

const FORMATS = ["upc_a", "upc_e", "ean_13", "ean_8"];

async function makeDetector(): Promise<DetectorLike> {
  const native = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => DetectorLike }).BarcodeDetector;
  if (native) return new native({ formats: FORMATS });
  // Safari and Firefox have no native detector: the ponyfill decodes frames with a WASM build of ZXing.
  const { BarcodeDetector } = await import("barcode-detector/ponyfill");
  return new BarcodeDetector({ formats: FORMATS as never }) as unknown as DetectorLike;
}

/** Live camera barcode scanner with a type-the-digits fallback. Calls onCode once with the digits it read. */
export function BarcodeScanner({ onCode, onClose }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState("Starting camera…");
  const [camOk, setCamOk] = useState(true);
  const [manual, setManual] = useState("");

  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | null = null;
    let timer: number | undefined;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
        if (stopped) return stream.getTracks().forEach((t) => t.stop());
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();
        setStatus("Loading scanner…");
        const detector = await makeDetector();
        setStatus("Point the camera at the barcode.");
        let busy = false;
        timer = window.setInterval(async () => {
          if (busy || stopped || video.readyState < 2) return;
          busy = true;
          try {
            const hits = await detector.detect(video);
            const code = hits[0]?.rawValue;
            if (code && !stopped) {
              stopped = true;
              onCode(code.replace(/\D/g, ""));
            }
          } catch {
            // a frame that fails to decode is just skipped
          } finally {
            busy = false;
          }
        }, 250);
      } catch {
        setCamOk(false);
        setStatus("Couldn't use the camera (permission denied or unavailable). Type the number under the barcode instead.");
      }
    })();
    return () => {
      stopped = true;
      if (timer) window.clearInterval(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
    // onCode is intentionally read once: the scanner reports a single code then unmounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const digits = manual.replace(/\D/g, "");
  return (
    <div className="barcode-scanner">
      {camOk && <video ref={videoRef} className="barcode-scanner__video" playsInline muted />}
      <p className="muted">{status}</p>
      <div className="food-search__actions">
        <input
          inputMode="numeric"
          placeholder="Or type the barcode number"
          value={manual}
          onChange={(e) => setManual(e.target.value)}
        />
        <button type="button" className="primary" disabled={digits.length < 8} onClick={() => onCode(digits)}>
          Look up
        </button>
        <button type="button" onClick={onClose}>Cancel</button>
      </div>
    </div>
  );
}
