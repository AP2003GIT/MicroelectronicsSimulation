import type { ExperimentState } from './experiment-state';

export const PAPER_WIDTH = 760;
export const PAPER_HEIGHT = 1020;
export const PAPER_BACKGROUND = '#fffdf8';
export const PAPER_RULE = '#e9e0f3';
export const TEXT_FONT = '21px "Segoe UI", system-ui, sans-serif';
export const LINE_HEIGHT = 30;
export const TEXT_PAD = 8;
export const MAX_TEXT_LENGTH = 6000;
export const MAX_CAPTION_LENGTH = 220;

export interface Point {
  x: number;
  y: number;
}

interface PositionedItem extends Point {
  id: string;
  width: number;
  height: number;
}

export interface TextItem extends PositionedItem {
  kind: 'text';
  text: string;
  color: string;
}

export interface ImageItem extends PositionedItem {
  kind: 'image';
  source: string;
  caption?: string;
  snapshot?: { title: string; state: ExperimentState };
}

export interface LinkItem extends PositionedItem {
  kind: 'link';
  url: string;
}

export type PaperItem = TextItem | ImageItem | LinkItem;

export interface Stroke {
  tool: 'pen' | 'highlighter' | 'eraser';
  color: string;
  width: number;
  points: Point[];
}

export interface Paper {
  version: 1;
  id: string;
  title: string;
  items: PaperItem[];
  strokes: Stroke[];
}

export function webLink(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > 2048 || !/^https?:\/\//i.test(value) || /[\s\u0000-\u001f\u007f]/u.test(value)) return;
  try {
    const url = new URL(value);
    return !url.username && !url.password && url.href.length <= 2048 ? url.href : undefined;
  } catch {
    return undefined;
  }
}

export function decodePaper(payload: unknown, id: string): Paper {
  const value = payload as Paper;
  const color = (candidate: unknown) => typeof candidate === 'string' && /^#[0-9a-f]{6}$/i.test(candidate);
  const number = (candidate: unknown, min: number, max: number) =>
    typeof candidate === 'number' && Number.isFinite(candidate) && candidate >= min && candidate <= max;
  const position = (point: Point) => point && number(point.x, 0, PAPER_WIDTH) && number(point.y, 0, PAPER_HEIGHT);
  if (!value || value.version !== 1 || value.id !== id || typeof value.title !== 'string' || value.title.length > 80 ||
      !Array.isArray(value.items) || !Array.isArray(value.strokes)) {
    throw new Error('This paper could not be opened.');
  }
  for (const item of value.items) {
    if (!position(item) || typeof item.id !== 'string' || !number(item.width, 1, PAPER_WIDTH) || !number(item.height, 1, PAPER_HEIGHT)) {
      throw new Error('This paper contains an unreadable item.');
    }
    switch (item.kind) {
      case 'text':
        if (typeof item.text === 'string' && item.text.length <= MAX_TEXT_LENGTH && color(item.color)) continue;
        break;
      case 'image':
        if (typeof item.source === 'string' && /^data:image\/(?:png|webp|jpeg);base64,[a-z0-9+/]+=*$/i.test(item.source) &&
            (item.caption === undefined || (typeof item.caption === 'string' && item.caption.length <= MAX_CAPTION_LENGTH))) continue;
        break;
      case 'link': {
        const url = webLink(item.url);
        if (url) { item.url = url; continue; }
        break;
      }
    }
    throw new Error('This paper contains an unreadable item.');
  }
  for (const stroke of value.strokes) {
    if (!stroke || !['pen', 'highlighter', 'eraser'].includes(stroke.tool) || !color(stroke.color) ||
        !number(stroke.width, 1, 48) || !Array.isArray(stroke.points) || !stroke.points.length || !stroke.points.every(position)) {
      throw new Error('This paper contains unreadable ink.');
    }
  }
  return value;
}

export function paintInk(canvas: HTMLCanvasElement, strokes: readonly Stroke[], preview?: Stroke) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, PAPER_WIDTH, PAPER_HEIGHT);
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const stroke of preview ? [...strokes, preview] : strokes) {
    ctx.globalCompositeOperation = stroke.tool === 'eraser' ? 'destination-out' : 'source-over';
    ctx.globalAlpha = stroke.tool === 'highlighter' ? 0.3 : 1;
    ctx.lineWidth = stroke.width;
    ctx.strokeStyle = ctx.fillStyle = stroke.color;
    const first = stroke.points[0];
    ctx.beginPath();
    if (stroke.points.length > 1) {
      ctx.moveTo(first.x, first.y);
      for (let i = 1; i < stroke.points.length; i++) {
        const point = stroke.points[i];
        ctx.lineTo(point.x, point.y);
      }
      ctx.stroke();
    } else {
      ctx.arc(first.x, first.y, stroke.width / 2, 0, 2 * Math.PI);
      ctx.fill();
    }
  }
  ctx.restore();
}

export function textLines(context: CanvasRenderingContext2D, text: string, width: number): string[] {
  context.font = TEXT_FONT;
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const token of paragraph.match(/\S+\s*|\s+/g) ?? []) {
      if (line && context.measureText(line + token.trimEnd()).width > width) {
        lines.push(line.trimEnd());
        line = '';
      }
      for (const character of token) {
        if (line && context.measureText(line + character).width > width) {
          lines.push(line.trimEnd());
          line = '';
        }
        line += character;
      }
    }
    lines.push(line.trimEnd());
  }
  return lines;
}

export async function renderPaper(paper: Paper): Promise<HTMLCanvasElement> {
  const canvas = document.createElement('canvas');
  canvas.width = PAPER_WIDTH;
  canvas.height = PAPER_HEIGHT;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = PAPER_BACKGROUND;
  ctx.fillRect(0, 0, PAPER_WIDTH, PAPER_HEIGHT);
  ctx.fillStyle = PAPER_RULE;
  for (let y = 34; y < PAPER_HEIGHT; y += 34) ctx.fillRect(0, y - 1, PAPER_WIDTH, 1);
  ctx.fillStyle = '#ead3e0';
  ctx.fillRect(40, 0, 1, PAPER_HEIGHT);
  for (const item of paper.items) {
    if (item.kind === 'image') {
      const image = new Image();
      image.src = item.source;
      await image.decode();
      ctx.drawImage(image, item.x, item.y, item.width, item.height);
    } else if (item.kind === 'link') {
      ctx.fillStyle = '#eee6fa';
      ctx.beginPath();
      ctx.roundRect(item.x, item.y, item.width, item.height, 5);
      ctx.fill();
      const lines = textLines(ctx, item.url, item.width - 3 * TEXT_PAD);
      ctx.fillStyle = '#57358c';
      ctx.textBaseline = 'middle';
      ctx.fillText(lines[0] + (lines.length > 1 ? '…' : ''), item.x + TEXT_PAD, item.y + item.height / 2);
    } else {
      ctx.save();
      ctx.beginPath();
      ctx.rect(item.x, item.y, item.width, item.height);
      ctx.clip();
      const lines = textLines(ctx, item.text, item.width - 2 * TEXT_PAD);
      ctx.fillStyle = item.color;
      ctx.textBaseline = 'top';
      lines.forEach((line, index) => ctx.fillText(line, item.x + TEXT_PAD, item.y + TEXT_PAD + index * LINE_HEIGHT));
      ctx.restore();
    }
  }
  const ink = document.createElement('canvas');
  ink.width = PAPER_WIDTH;
  ink.height = PAPER_HEIGHT;
  paintInk(ink, paper.strokes);
  ctx.drawImage(ink, 0, 0);
  return canvas;
}
