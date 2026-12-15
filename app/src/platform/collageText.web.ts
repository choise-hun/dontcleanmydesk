import { displayTitle, notes, type Item } from '@/data/notes';
import { collageConfig } from '@/desk/preview/collageLayout';

const colors = collageConfig.palette;

async function thumbnail(uri: string | null) {
  if (!uri) return null;
  try {
    const blob = await notes.readFile(uri);
    return blob && await createImageBitmap(blob);
  } catch {
    // A missing or undecodable local thumbnail keeps the procedural face.
    return null;
  }
}

export async function collageFace(item: Item, w: number, h: number, uri: string | null) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(w * 3);
  canvas.height = Math.ceil(h * 3);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');
  ctx.scale(canvas.width / w, canvas.height / h);
  const dark = item.type === 'music' || item.type === 'video';
  const ink = dark ? colors.paper : colors.ink;
  const fill = (color: string, x: number, y: number, width: number, height: number) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, width, height);
  };
  fill(dark ? colors.ink : colors.paper, 0, 0, w, h);
  ctx.strokeStyle = colors.paperBorder;
  ctx.strokeRect(0, 0, w, h);
  ctx.textBaseline = 'top';
  const line = (value: string, y: number, font: number, weight = 500) => {
    ctx.fillStyle = ink;
    ctx.font = weight + ' ' + font + 'px system-ui, sans-serif';
    let text = value;
    while (text && ctx.measureText(text).width > w - 16) text = text.slice(0, -1);
    ctx.fillText(text, 8, y);
  };

  const bitmap = await thumbnail(item.type === 'text' && item.thumbnailSource !== 'user' ? null : uri);
  if (item.type === 'text' && !bitmap) {
    fill(colors.paperBorder, w * 0.3, 0, w * 0.4, 6);
    let y = 12;
    if (item.title) {
      line(item.title, y, 12, 700);
      y += 17;
    }
    let text = '';
    ctx.font = '11px system-ui, sans-serif';
    for (const ch of Array.from(item.content).slice(0, 80)) {
      if (ch === '\n' || ctx.measureText(text + ch).width > w - 16) {
        line(text, y, 11);
        text = '';
        y += 15;
      }
      if (ch !== '\n') text += ch;
    }
    line(text, y, 11);
  } else {
    const video = item.type === 'video';
    const link = item.type === 'link';
    const x = video ? 11 : 7;
    const width = w - 2 * x;
    const height = h - (video ? 12 : link ? 40 : 28);
    fill(item.color, x, 6, width, height);
    if (bitmap) {
      const scale = Math.max(width / bitmap.width, height / bitmap.height);
      ctx.drawImage(bitmap, (bitmap.width - width / scale) / 2, (bitmap.height - height / scale) / 2,
        width / scale, height / scale, x, 6, width, height);
      bitmap.close();
    } else if (item.type === 'music') {
      for (const center of [w * 0.32, w * 0.68]) {
        ctx.beginPath();
        ctx.arc(center, 6 + height / 2, height / 5, 0, Math.PI * 2);
        ctx.fillStyle = colors.ink;
        ctx.fill();
      }
    }
    if (video) {
      for (let y = 5; y < h - 5; y += 9) {
        fill(colors.paper, 3, y, 4, 4);
        fill(colors.paper, w - 7, y, 4, 4);
      }
      ctx.beginPath();
      ctx.moveTo(w / 2 - 6, h / 2 - 10);
      ctx.lineTo(w / 2 + 10, h / 2);
      ctx.lineTo(w / 2 - 6, h / 2 + 10);
      ctx.fillStyle = colors.paper;
      ctx.fill();
    } else {
      line(item.title || item.linkMeta?.title || displayTitle(item), height + 10, 10, 600);
      if (link && item.sourceUrl && URL.canParse(item.sourceUrl)) {
        line(new URL(item.sourceUrl).hostname, height + 23, 9);
      }
    }
  }
  const png = await new Promise<Blob>((resolve, reject) => canvas.toBlob(
    blob => blob ? resolve(blob) : reject(new Error('PNG encoding failed'))));
  return new Uint8Array(await png.arrayBuffer());
}
