import React, {useEffect, useRef, useState} from 'react';
import {Eraser, RotateCcw, ShieldCheck} from 'lucide-react';

interface RedactionBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface ImageRedactionEditorProps {
  sourceDataUrl: string;
  fileName?: string | null;
  onRedactedChange: (redactedDataUrl: string, boxCount: number) => void;
}

/**
 * Interactive client-side privacy redaction editor.
 * Allows users to drag black redaction masks over sensitive fields (account numbers, phone numbers,
 * addresses, OTPs) directly on an HTML5 canvas BEFORE any bytes are transmitted to cloud Gemini AI.
 */
export const ImageRedactionEditor: React.FC<ImageRedactionEditorProps> = ({
  sourceDataUrl,
  fileName,
  onRedactedChange,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [boxes, setBoxes] = useState<RedactionBox[]>([]);
  const [draftBox, setDraftBox] = useState<RedactionBox | null>(null);
  const [loaded, setLoaded] = useState(false);

  // Reset redaction boxes when source image changes
  useEffect(() => {
    setBoxes([]);
    setDraftBox(null);
    setLoaded(false);

    const img = new Image();
    img.onload = () => {
      imgRef.current = img;
      setLoaded(true);
    };
    img.src = sourceDataUrl;
  }, [sourceDataUrl]);

  // Render image + redaction masks and emit flattened PNG when committed boxes change
  useEffect(() => {
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!loaded || !canvas || !img) return;

    canvas.width = img.naturalWidth || 760;
    canvas.height = img.naturalHeight || 920;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    // Draw committed opaque redaction masks
    for (const box of boxes) {
      ctx.fillStyle = '#0C1714';
      ctx.fillRect(box.x, box.y, box.w, box.h);
      ctx.strokeStyle = '#79D8AE';
      ctx.lineWidth = Math.max(2, Math.round(canvas.width / 350));
      ctx.strokeRect(box.x, box.y, box.w, box.h);
    }

    // Draw in-progress drag preview
    if (draftBox) {
      ctx.fillStyle = 'rgba(12, 23, 20, 0.72)';
      ctx.fillRect(draftBox.x, draftBox.y, draftBox.w, draftBox.h);
      ctx.strokeStyle = '#79D8AE';
      ctx.lineWidth = Math.max(2, Math.round(canvas.width / 350));
      ctx.strokeRect(draftBox.x, draftBox.y, draftBox.w, draftBox.h);
    }

    if (!draftBox) {
      // Export clean flattened image with solid black boxes (no decorative border) for AI upload
      if (boxes.length === 0) {
        onRedactedChange(sourceDataUrl, 0);
      } else {
        const exportCanvas = document.createElement('canvas');
        exportCanvas.width = canvas.width;
        exportCanvas.height = canvas.height;
        const ectx = exportCanvas.getContext('2d');
        if (ectx) {
          ectx.drawImage(img, 0, 0, exportCanvas.width, exportCanvas.height);
          ectx.fillStyle = '#000000';
          for (const box of boxes) {
            ectx.fillRect(box.x, box.y, box.w, box.h);
          }
          onRedactedChange(exportCanvas.toDataURL('image/png'), boxes.length);
        }
      }
    }
  }, [loaded, boxes, draftBox, sourceDataUrl, onRedactedChange]);

  const toCanvasCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return {x: 0, y: 0};
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = toCanvasCoords(e);
    setDraftBox({x: pt.x, y: pt.y, w: 0, h: 0});
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!draftBox) return;
    const pt = toCanvasCoords(e);
    setDraftBox((prev) => (prev ? {...prev, w: pt.x - prev.x, h: pt.y - prev.y} : null));
  };

  const handlePointerUp = () => {
    if (!draftBox) return;
    const norm: RedactionBox = {
      x: draftBox.w < 0 ? draftBox.x + draftBox.w : draftBox.x,
      y: draftBox.h < 0 ? draftBox.y + draftBox.h : draftBox.y,
      w: Math.abs(draftBox.w),
      h: Math.abs(draftBox.h),
    };
    setDraftBox(null);
    if (norm.w > 10 && norm.h > 10) {
      setBoxes((prev) => [...prev, norm]);
    }
  };

  return (
    <div className="space-y-2.5 pt-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-1.5 text-[#123D32] dark:text-[#79D8AE] font-semibold">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          <span>
            Pre-upload privacy redaction: drag on the image to black out sensitive info before
            uploading
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={boxes.length === 0}
            onClick={() => setBoxes((prev) => prev.slice(0, -1))}
            className="min-h-[34px] px-2.5 rounded-lg border border-[#DCE4DF] dark:border-[#243E35] text-xs font-medium flex items-center gap-1 disabled:opacity-40"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Undo</span>
          </button>
          <button
            type="button"
            disabled={boxes.length === 0}
            onClick={() => setBoxes([])}
            className="min-h-[34px] px-2.5 rounded-lg border border-[#DCE4DF] dark:border-[#243E35] text-xs font-medium flex items-center gap-1 disabled:opacity-40"
          >
            <Eraser className="w-3.5 h-3.5" />
            <span>Clear ({boxes.length})</span>
          </button>
        </div>
      </div>

      <div className="relative inline-block max-w-full rounded-xl overflow-hidden border border-[#DCE4DF] dark:border-[#243E35] bg-white">
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          className="block max-h-80 max-w-full w-auto h-auto cursor-crosshair touch-none"
        />
      </div>

      <p className="text-[11px] text-[#64748B] dark:text-[#94ACA3]">
        {fileName || 'Captured image'} ·{' '}
        {boxes.length > 0
          ? `${boxes.length} area${boxes.length === 1 ? '' : 's'} masked locally on-device before upload.`
          : 'No masks drawn yet — drag across any account number, phone, or personal ID to redact locally.'}
      </p>
    </div>
  );
};
