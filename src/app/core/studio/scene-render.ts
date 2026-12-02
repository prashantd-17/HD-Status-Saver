import {
  FONT_STACKS,
  type Scene,
  type SceneBackground,
  type SceneElement,
  type SceneText,
} from './scene.model';

export type AssetMap = ReadonlyMap<string, CanvasImageSource>;

/**
 * Draws a scene into a 2D context.
 *
 * One renderer serves the live preview and the export, which is what keeps "what you see"
 * and "what you save" identical. No document state is read here — everything comes from
 * the scene plus the asset map.
 */
export function renderScene(
  ctx: CanvasRenderingContext2D,
  scene: Scene,
  assets: AssetMap,
  scale = 1,
): void {
  ctx.save();
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, scene.width, scene.height);
  drawBackground(ctx, scene.background, scene.width, scene.height, assets);
  for (const element of scene.elements) {
    if (element.opacity <= 0.01) continue;
    ctx.save();
    ctx.globalAlpha = Math.min(1, Math.max(0, element.opacity));
    ctx.translate(element.x + element.width / 2, element.y + element.height / 2);
    ctx.rotate((element.rotation * Math.PI) / 180);
    ctx.beginPath();
    switch (element.type) {
      case 'text':
        drawText(ctx, element);
        break;
      case 'image':
        drawImage(ctx, element, assets);
        break;
      case 'shape':
        drawShape(ctx, element);
        break;
      case 'sticker':
        drawSticker(ctx, element);
        break;
    }
    ctx.restore();
  }
  ctx.restore();
}

function drawBackground(
  ctx: CanvasRenderingContext2D,
  background: SceneBackground,
  width: number,
  height: number,
  assets: AssetMap,
): void {
  switch (background.kind) {
    case 'solid':
      ctx.fillStyle = background.color;
      ctx.fillRect(0, 0, width, height);
      return;
    case 'gradient': {
      const radians = ((background.angle - 90) * Math.PI) / 180;
      const x = Math.cos(radians) * width;
      const y = Math.sin(radians) * height;
      const gradient = ctx.createLinearGradient(
        (width - x) / 2,
        (height - y) / 2,
        (width + x) / 2,
        (height + y) / 2,
      );
      gradient.addColorStop(0, background.from);
      gradient.addColorStop(1, background.to);
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, width, height);
      return;
    }
    case 'pattern':
      ctx.fillStyle = background.color;
      ctx.fillRect(0, 0, width, height);
      drawPattern(ctx, background.pattern, background.accent, width, height);
      return;
    case 'image': {
      const asset = assets.get(background.assetId);
      if (!asset) {
        ctx.fillStyle = '#183b35';
        ctx.fillRect(0, 0, width, height);
        return;
      }
      drawCover(ctx, asset, sourceSize(asset), { x: 0, y: 0, width, height });
      return;
    }
  }
}

function drawPattern(
  ctx: CanvasRenderingContext2D,
  pattern: string,
  accent: string,
  width: number,
  height: number,
): void {
  ctx.save();
  ctx.strokeStyle = accent;
  ctx.fillStyle = accent;
  ctx.globalAlpha = 0.18;
  const step = Math.round(Math.min(width, height) / 14);
  switch (pattern) {
    case 'dots':
      for (let y = step; y < height; y += step) {
        for (let x = step; x < width; x += step) {
          ctx.beginPath();
          ctx.arc(x, y, step / 7, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      break;
    case 'grid':
      ctx.lineWidth = Math.max(1, step / 24);
      for (let x = 0; x <= width; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
        ctx.stroke();
      }
      for (let y = 0; y <= height; y += step) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }
      break;
    case 'waves':
      ctx.lineWidth = Math.max(2, step / 10);
      for (let y = step; y < height; y += step) {
        ctx.beginPath();
        for (let x = 0; x <= width; x += 6) {
          const offset = Math.sin((x / step) * Math.PI) * (step / 5);
          if (x === 0) ctx.moveTo(x, y + offset);
          else ctx.lineTo(x, y + offset);
        }
        ctx.stroke();
      }
      break;
    case 'rays': {
      const centerX = width / 2;
      const centerY = height / 2;
      const radius = Math.hypot(width, height);
      for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 14) {
        ctx.beginPath();
        ctx.moveTo(centerX, centerY);
        ctx.lineTo(centerX + Math.cos(angle) * radius, centerY + Math.sin(angle) * radius);
        ctx.stroke();
      }
      break;
    }
    default:
      break;
  }
  ctx.restore();
}

function drawImage(
  ctx: CanvasRenderingContext2D,
  element: Extract<SceneElement, { type: 'image' }>,
  assets: AssetMap,
): void {
  const asset = assets.get(element.assetId);
  const width = element.width;
  const height = element.height;
  const left = -width / 2;
  const top = -height / 2;
  ctx.save();
  roundedPath(ctx, left, top, width, height, element.radius);
  ctx.clip();
  if (!asset) {
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(left, top, width, height);
  } else if (element.fit === 'cover') {
    drawCover(ctx, asset, sourceSize(asset), { x: left, y: top, width, height });
  } else {
    const size = sourceSize(asset);
    const scale = Math.min(width / size.width, height / size.height);
    const drawWidth = size.width * scale;
    const drawHeight = size.height * scale;
    ctx.drawImage(asset, left + (width - drawWidth) / 2, top + (height - drawHeight) / 2, drawWidth, drawHeight);
  }
  ctx.restore();
}

function drawText(
  ctx: CanvasRenderingContext2D,
  element: SceneText,
): void {
  const text = element.uppercase ? element.text.toLocaleUpperCase() : element.text;
  ctx.font = `${element.fontWeight} ${element.fontSize}px ${FONT_STACKS[element.fontFamily]}`;
  ctx.textAlign = element.align === 'center' ? 'center' : element.align === 'end' ? 'right' : 'left';
  ctx.textBaseline = 'top';
  if (typeof (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing === 'string') {
    (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${element.letterSpacing}px`;
  }

  const lines = wrapText(ctx, text, Math.max(24, element.width - element.padding * 2));
  const lineHeight = element.fontSize * element.lineHeight;
  const blockHeight = lines.length * lineHeight;
  const startY = -element.height / 2 + element.padding + Math.max(0, (element.height - element.padding * 2 - blockHeight) / 2);
  const anchorX =
    element.align === 'center'
      ? 0
      : element.align === 'end'
        ? element.width / 2 - element.padding
        : -element.width / 2 + element.padding;

  if (element.background) {
    ctx.save();
    roundedPath(ctx, -element.width / 2, -element.height / 2, element.width, element.height, element.radius);
    ctx.fillStyle = element.background;
    ctx.fill();
    ctx.restore();
  }

  ctx.shadowColor = element.shadow ? 'rgba(0,0,0,0.45)' : 'transparent';
  ctx.shadowBlur = element.shadow ? Math.max(6, element.fontSize / 8) : 0;
  ctx.shadowOffsetY = element.shadow ? Math.max(2, element.fontSize / 24) : 0;

  lines.forEach((line, index) => {
    const y = startY + index * lineHeight;
    if (element.stroke) {
      ctx.lineWidth = Math.max(2, element.fontSize / 14);
      ctx.strokeStyle = element.strokeColor;
      ctx.lineJoin = 'round';
      ctx.strokeText(line, anchorX, y);
    }
    ctx.fillStyle = element.color;
    ctx.fillText(line, anchorX, y);
  });
}

function drawShape(
  ctx: CanvasRenderingContext2D,
  element: Extract<SceneElement, { type: 'shape' }>,
): void {
  const width = element.width;
  const height = element.height;
  ctx.fillStyle = element.fill;
  ctx.strokeStyle = element.strokeColor;
  ctx.lineWidth = element.strokeWidth;
  switch (element.shape) {
    case 'circle':
      ctx.beginPath();
      ctx.ellipse(0, 0, width / 2, height / 2, 0, 0, Math.PI * 2);
      ctx.fill();
      if (element.strokeWidth) ctx.stroke();
      break;
    case 'ring':
      ctx.beginPath();
      ctx.ellipse(0, 0, width / 2, height / 2, 0, 0, Math.PI * 2);
      ctx.lineWidth = Math.max(element.strokeWidth, Math.min(width, height) / 8);
      ctx.stroke();
      break;
    case 'line':
      ctx.fillRect(-width / 2, -height / 2, width, height);
      break;
    default:
      roundedPath(ctx, -width / 2, -height / 2, width, height, Math.min(24, Math.min(width, height) / 6));
      ctx.fill();
      if (element.strokeWidth) ctx.stroke();
      break;
  }
}

function drawSticker(
  ctx: CanvasRenderingContext2D,
  element: Extract<SceneElement, { type: 'sticker' }>,
): void {
  const size = Math.min(element.width, element.height);
  ctx.font = `${size * 0.86}px ${FONT_STACKS.sans}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = element.color;
  ctx.fillText(element.glyph, 0, 0);
}

/** Greedy word wrap; also breaks single words that are longer than the line. */
export function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const paragraphs = text.split('\n');
  const lines: string[] = [];
  for (const paragraph of paragraphs) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    if (!words.length) {
      lines.push('');
      continue;
    }
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
        continue;
      }
      if (current) lines.push(current);
      if (ctx.measureText(word).width > maxWidth) {
        let chunk = '';
        for (const char of word) {
          if (ctx.measureText(chunk + char).width > maxWidth && chunk) {
            lines.push(chunk);
            chunk = char;
          } else {
            chunk += char;
          }
        }
        current = chunk;
      } else {
        current = word;
      }
    }
    lines.push(current);
  }
  return lines;
}

function drawCover(
  ctx: CanvasRenderingContext2D,
  asset: CanvasImageSource,
  size: { width: number; height: number },
  target: { x: number; y: number; width: number; height: number },
): void {
  const scale = Math.max(target.width / size.width, target.height / size.height);
  const drawWidth = size.width * scale;
  const drawHeight = size.height * scale;
  ctx.drawImage(
    asset,
    target.x + (target.width - drawWidth) / 2,
    target.y + (target.height - drawHeight) / 2,
    drawWidth,
    drawHeight,
  );
}

export function roundedPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.max(0, Math.min(radius, Math.min(width, height) / 2));
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, width, height, r);
    return;
  }
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export function sourceSize(asset: CanvasImageSource): { width: number; height: number } {
  if (typeof ImageBitmap !== 'undefined' && asset instanceof ImageBitmap) {
    return { width: asset.width, height: asset.height };
  }
  const image = asset as HTMLImageElement;
  return {
    width: image.naturalWidth || image.width,
    height: image.naturalHeight || image.height,
  };
}

/** Hit test in the element's own rotated frame. */
export function hitTest(
  element: SceneElement,
  pointX: number,
  pointY: number,
): boolean {
  const centerX = element.x + element.width / 2;
  const centerY = element.y + element.height / 2;
  const radians = (-element.rotation * Math.PI) / 180;
  const dx = pointX - centerX;
  const dy = pointY - centerY;
  const localX = dx * Math.cos(radians) - dy * Math.sin(radians);
  const localY = dx * Math.sin(radians) + dy * Math.cos(radians);
  return Math.abs(localX) <= element.width / 2 && Math.abs(localY) <= element.height / 2;
}
