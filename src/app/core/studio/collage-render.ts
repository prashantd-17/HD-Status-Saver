import { coverCrop, frameRect, type CollageLayout } from './collage-layouts';
import { roundedPath } from './scene-render';

export interface CollageCell {
  readonly source: CanvasImageSource;
  readonly width: number;
  readonly height: number;
  /** Pan inside the frame, −1…1. */
  readonly offsetX: number;
  readonly offsetY: number;
  /** 1 = fit the frame, up to 4. */
  readonly zoom: number;
}

export interface CollageSpec {
  readonly width: number;
  readonly height: number;
  readonly background: string;
  readonly spacing: number;
  readonly radius: number;
  readonly layout: CollageLayout;
  readonly cells: readonly (CollageCell | null)[];
}

/**
 * Renders a collage. Frames come from the normalised layout, so the same spec produces a
 * correct result for a 1080² export and for a small preview square.
 */
export function renderCollage(ctx: CanvasRenderingContext2D, spec: CollageSpec): void {
  ctx.save();
  ctx.clearRect(0, 0, spec.width, spec.height);
  ctx.fillStyle = spec.background;
  ctx.fillRect(0, 0, spec.width, spec.height);

  spec.layout.frames.forEach((frame, index) => {
    const rect = frameRect(frame, spec.width, spec.height, spec.spacing);
    const cell = spec.cells[index];
    ctx.save();
    roundedPath(ctx, rect.x, rect.y, rect.width, rect.height, spec.radius);
    ctx.clip();
    if (cell) {
      const crop = coverCrop(
        cell.width,
        cell.height,
        rect.width,
        rect.height,
        cell.offsetX,
        cell.offsetY,
        cell.zoom,
      );
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(
        cell.source,
        crop.sx,
        crop.sy,
        crop.sw,
        crop.sh,
        rect.x,
        rect.y,
        rect.width,
        rect.height,
      );
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(rect.x, rect.y, rect.width, rect.height);
    }
    ctx.restore();

    if (spec.radius > 0) {
      ctx.save();
      roundedPath(ctx, rect.x, rect.y, rect.width, rect.height, spec.radius);
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = Math.max(1, Math.round(spec.width / 900));
      ctx.stroke();
      ctx.restore();
    }
  });
  ctx.restore();
}
