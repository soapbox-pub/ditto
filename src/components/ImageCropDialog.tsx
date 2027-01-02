import { useState, useCallback } from 'react';
import { FormattedMessage } from 'react-intl';
import Cropper from 'react-easy-crop';
import type { Area, Point } from 'react-easy-crop';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { ZoomIn, ZoomOut, RotateCcw } from 'lucide-react';
import { isGifBytes, runGifCrop } from '@/lib/runGifCrop';

interface ImageCropDialogProps {
  open: boolean;
  imageSrc: string;
  aspect: number;
  title?: string;
  onCancel: () => void;
  onCrop: (croppedBlob: Blob) => void;
}

/** Whether any of it is see-through. Looks at a small copy, in which that still shows. */
function isSeeThrough(canvas: HTMLCanvasElement): boolean {
  const small = document.createElement('canvas');
  small.width = small.height = 64;
  const ctx = small.getContext('2d');
  if (!ctx) return false;
  ctx.drawImage(canvas, 0, 0, small.width, small.height);
  return ctx.getImageData(0, 0, small.width, small.height).data.some((value, i) => i % 4 === 3 && value < 250);
}

/** The part of a picture that was chosen: a JPEG, or a WebP (PNG in Safari) if it's see-through, which a JPEG would show as black. */
async function getCroppedBlob(imageSrc: string, pixelCrop: Area): Promise<Blob> {
  const source = await (await fetch(imageSrc)).blob();
  if (isGifBytes(new Uint8Array(await source.slice(0, 4).arrayBuffer()))) {
    return (await runGifCrop(source, pixelCrop)) ?? source;
  }
  const image = await createImageBitmap(source);
  const canvas = document.createElement('canvas');
  canvas.width = pixelCrop.width;
  canvas.height = pixelCrop.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas context unavailable');
  ctx.drawImage(
    image,
    pixelCrop.x,
    pixelCrop.y,
    pixelCrop.width,
    pixelCrop.height,
    0,
    0,
    pixelCrop.width,
    pixelCrop.height,
  );
  const type = source.type !== 'image/jpeg' && isSeeThrough(canvas) ? 'image/webp' : 'image/jpeg';
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to create blob'));
    }, type, 0.92);
  });
}

export function ImageCropDialog({ open, imageSrc, aspect, title, onCancel, onCrop }: ImageCropDialogProps) {
  const [crop, setCrop] = useState<Point>({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [croppedAreaPixels, setCroppedAreaPixels] = useState<Area | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  const onCropComplete = useCallback((_: Area, areaPixels: Area) => {
    setCroppedAreaPixels(areaPixels);
  }, []);

  const handleReset = () => {
    setCrop({ x: 0, y: 0 });
    setZoom(1);
  };

  const handleConfirm = async () => {
    if (!croppedAreaPixels) return;
    setIsProcessing(true);
    try {
      const blob = await getCroppedBlob(imageSrc, croppedAreaPixels);
      onCrop(blob);
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onCancel(); }}>
      <DialogContent className="sm:max-w-lg max-h-[calc(100dvh-2rem)] p-0 gap-0 flex flex-col overflow-y-auto">
        <DialogHeader className="px-5 pt-5 pb-3 shrink-0">
          <DialogTitle className="text-base">{title ?? <FormattedMessage id="imageCrop.title" defaultMessage={"Crop Image"} />}</DialogTitle>
        </DialogHeader>

        {/* Cropper area — shrinks on short viewports so the footer stays reachable */}
        <div className="relative bg-black h-80 min-h-32 shrink">
          <Cropper
            image={imageSrc}
            crop={crop}
            zoom={zoom}
            aspect={aspect}
            onCropChange={setCrop}
            onZoomChange={setZoom}
            onCropComplete={onCropComplete}
            style={{
              containerStyle: { borderRadius: 0 },
              cropAreaStyle: { border: '2px solid hsl(var(--primary))' },
            }}
          />
        </div>

        {/* Controls */}
        <div className="px-5 py-4 space-y-3 border-t shrink-0">
          <div className="flex items-center gap-3">
            <ZoomOut className="size-4 text-muted-foreground shrink-0" />
            <Slider
              min={1}
              max={3}
              step={0.01}
              value={[zoom]}
              onValueChange={([v]) => setZoom(v)}
              className="flex-1"
            />
            <ZoomIn className="size-4 text-muted-foreground shrink-0" />
          </div>
          <div className="flex justify-between items-center gap-3">
            <Button variant="ghost" size="sm" onClick={handleReset} className="text-xs gap-1.5 h-8 shrink-0">
              <RotateCcw className="size-3" />
              <FormattedMessage id="imageCrop.reset" defaultMessage={"Reset"} />
            </Button>
            <p className="text-xs text-muted-foreground text-right"><FormattedMessage id="imageCrop.hint" defaultMessage={"Drag to reposition · Pinch or scroll to zoom"} /></p>
          </div>
        </div>

        <DialogFooter className="px-5 pb-5 gap-2 flex-row justify-end shrink-0">
          <Button variant="outline" onClick={onCancel} disabled={isProcessing} size="sm">
            <FormattedMessage id="common.cancel" defaultMessage={"Cancel"} />
          </Button>
          <Button onClick={handleConfirm} disabled={isProcessing} size="sm">
            {isProcessing ? <FormattedMessage id="imageCrop.processing" defaultMessage={"Processing…"} /> : <FormattedMessage id="imageCrop.apply" defaultMessage={"Apply Crop"} />}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
