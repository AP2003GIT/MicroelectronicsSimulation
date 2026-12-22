import { PDFDocument } from 'pdf-lib';
import { renderPaper, textLines, type Paper } from './notebook-paper';

const width = 595;
const height = 842;
const margin = 42;
const contentWidth = width - 2 * margin;
const ink = '#231b33';
const sectionInk = '#613c84';
const font = '"Segoe UI", system-ui, sans-serif';

export async function createLabReport(ids: readonly string[], loadPaper: (id: string) => Promise<Paper>,
  translate: (label: string) => string) {
  const pdf = await PDFDocument.create();
  pdf.setTitle('NanoLab · ' + translate('Lab report'));
  pdf.setCreator('NanoLab');

  async function append(title: string, section: string, content: CanvasImageSource, contentSize: readonly [number, number], caption = '') {
    const canvas = document.createElement('canvas');
    canvas.width = width * 2;
    canvas.height = height * 2;
    const ctx = canvas.getContext('2d')!;
    ctx.scale(2, 2);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.textBaseline = 'top';
    ctx.fillStyle = sectionInk;
    ctx.font = '600 12px ' + font;
    ctx.fillText('NanoLab · ' + translate('Lab report'), margin, 39);
    ctx.fillStyle = ink;
    ctx.font = '600 25px ' + font;
    ctx.fillText(title, margin, 62, contentWidth);
    ctx.fillStyle = sectionInk;
    ctx.font = '13px ' + font;
    ctx.fillText(section, margin, 97, contentWidth);

    ctx.save();
    ctx.scale(0.7, 0.7);
    const captionLines = caption ? textLines(ctx, caption, contentWidth / 0.7) : [];
    ctx.restore();
    const contentTop = 126;
    const availableHeight = 765 - contentTop - (captionLines.length ? 20 + captionLines.length * 21 : 0);
    const [sourceWidth, sourceHeight] = contentSize;
    const scale = Math.min(contentWidth / sourceWidth, availableHeight / sourceHeight);
    const figureHeight = sourceHeight * scale;
    ctx.drawImage(content, margin + (contentWidth - sourceWidth * scale) / 2, contentTop, sourceWidth * scale, figureHeight);
    if (captionLines.length) {
      ctx.fillStyle = ink;
      ctx.font = '14.7px ' + font;
      captionLines.forEach((line, index) => ctx.fillText(line, margin, contentTop + figureHeight + 20 + index * 21, contentWidth));
    }
    ctx.strokeStyle = '#e2d9eb';
    ctx.beginPath();
    ctx.moveTo(margin, 787);
    ctx.lineTo(width - margin, 787);
    ctx.stroke();
    ctx.font = '11px ' + font;
    ctx.fillStyle = sectionInk;
    ctx.textAlign = 'right';
    ctx.fillText(String(pdf.getPageCount() + 1), width - margin, 798);
    const png = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve));
    if (!png) throw new Error('The report page could not be rendered.');
    const page = pdf.addPage([width, height]);
    page.drawImage(await pdf.embedPng(await png.arrayBuffer()), { x: 0, y: 0, width, height });
  }

  for (const id of ids) {
    const paper = await loadPaper(id);
    const preview = await renderPaper(paper);
    const title = paper.title.trim() || translate('Untitled paper');
    await append(title, translate('Notebook paper'), preview, [preview.width, preview.height]);
    let figure = 0;
    for (const item of paper.items) {
      if (item.kind !== 'image' || !item.snapshot) continue;
      const image = new Image();
      image.src = item.source;
      await image.decode();
      await append(title, translate('Capture') + ' ' + ++figure + ' · ' + item.snapshot.title,
        image, [image.naturalWidth, image.naturalHeight], item.caption?.trim().replace(/\s+/g, ' '));
    }
  }
  return new Blob([new Uint8Array(await pdf.save())], { type: 'application/pdf' });
}
