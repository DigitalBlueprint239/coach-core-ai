import type { Isolation } from './studio';
import type { View } from './scene/space';

export type InkTool = 'pen' | 'arrow' | 'circle';
export type Point = { x: number; y: number };
export type Stroke = { tool: InkTool; color: string; points: Point[] };
export type ReviewFrame = {
  teaching?: boolean; tactical?: boolean;
  id: number; image: HTMLCanvasElement; time: number; later: boolean;
  three: boolean; camera: View; selected: string; clean: boolean;
  wide: boolean; hidden: boolean; fit: boolean; isolation: Isolation;
  title: string; subtitle: string; angle: string; strokes: Stroke[]; note: string;
};
export const colors = ['#ffd95e','#75fff6','#ffffff'];

// Keep ink in image space. The source photo is frozen, so a resize cannot
// reproject a mark onto a different player. No play coordinates are edited.
export function paintStroke(c: CanvasRenderingContext2D, mark: Stroke, width: number) {
  if (!mark.points.length) return;
  const a = mark.points[0], b = mark.points[mark.points.length-1];
  const dx = b.x-a.x, dy = b.y-a.y, distance = Math.hypot(dx,dy);
  c.save();
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.beginPath();
  if (mark.tool === 'circle') {
    c.arc(a.x,a.y,Math.max(distance, width*4),0,Math.PI*2);
  } else if (distance < 1 && mark.points.length < 3) {
    c.arc(a.x,a.y,width*.65,0,Math.PI*2);
  } else if (mark.tool === 'arrow') {
    const angle = Math.atan2(dy,dx);
    const size = Math.min(distance*.42, width*5.4);
    c.moveTo(a.x,a.y);
    c.lineTo(b.x,b.y);
    for (const sign of [-1,1]) {
      const tip = angle + sign*.49;
      c.moveTo(b.x,b.y);
      c.lineTo(b.x-Math.cos(tip)*size,b.y-Math.sin(tip)*size);
    }
  } else {
    c.moveTo(a.x,a.y);
    for (const p of mark.points) c.lineTo(p.x,p.y);
  }
  c.strokeStyle = 'rgba(5,17,28,.68)';
  c.lineWidth = width*1.85;
  c.stroke();
  c.strokeStyle = mark.color;
  c.lineWidth = width;
  c.stroke();
  c.restore();
}

export function paintFrame(canvas: HTMLCanvasElement, frame: ReviewFrame, draft?: Stroke) {
  const { image, strokes } = frame;
  if (canvas.width !== image.width) canvas.width = image.width;
  if (canvas.height !== image.height) canvas.height = image.height;
  const c = canvas.getContext('2d');
  if (!c) throw new Error('Canvas unavailable');
  c.drawImage(image,0,0);
  const width = Math.max(2.5,Math.min(image.height,image.width)*.008);
  for (const mark of strokes) paintStroke(c,mark,width);
  if (draft) paintStroke(c,draft,width);
}

export async function photographSheet(svg: SVGSVGElement) {
  const {width,height} = svg.getBoundingClientRect();
  if (!width || !height) throw new Error('Sheet unavailable');
  const copy = svg.cloneNode(true) as SVGSVGElement;
  const scale = Math.min(2,2000/width,1400/height);
  const photo = document.createElement('canvas');
  photo.width = Math.round(width * scale);
  photo.height = Math.round(height * scale);
  copy.setAttribute('width', String(photo.width));
  copy.setAttribute('height',String(photo.height));
  for (const text of copy.querySelectorAll('text')) {
    text.setAttribute('text-anchor','middle');
    text.setAttribute('font-family','Arial,sans-serif');
    text.setAttribute('font-weight','700');
  }
  const image = new Image();
  image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(copy));
  await image.decode();
  const c = photo.getContext('2d');
  if (!c) throw new Error('Capture unavailable');
  c.fillStyle = '#112c46';
  c.fillRect(0,0,photo.width,photo.height);
  c.drawImage(image,0,0);
  return photo;
}

export function card(frame: ReviewFrame) {
  const annotated = document.createElement('canvas');
  paintFrame(annotated,frame);
  const out = document.createElement('canvas');
  out.width = 1600;
  const h = Math.round(1600*annotated.height/annotated.width);
  const c = out.getContext('2d');
  if (!c) throw new Error('Export unavailable');
  const font = '600 34px "Public Sans",Arial,sans-serif';
  c.font = font;
  const lines: string[] = [];
  let line = '';
  for (const word of frame.note.trim().split(/\s+/)) {
    const value = line ? line+' '+word : word;
    if (c.measureText(value).width > 1490 && line) {
      lines.push(line);
      line = word;
    } else line = value;
  }
  if (line) lines.push(line);
  out.height = h + 194 + lines.length*48;
  c.fillStyle = '#0c1927';
  c.fillRect(0,0,out.width,out.height);
  c.fillStyle = '#ffab5b';
  c.font = '400 34px "Saira Stencil One",Arial,sans-serif';
  c.fillText('COACH CORE AI',44,67,252);
  c.fillStyle = 'white';
  c.font = '700 34px "Public Sans",Arial,sans-serif';
  c.fillText(frame.title,318,67,840);
  c.textAlign = 'right';
  c.font = '600 25px "Public Sans",Arial,sans-serif';
  c.fillStyle = '#b9d2ed';
  c.fillText(frame.angle+'   /   '+frame.time.toFixed(2)+' s',1556,65,370);
  c.drawImage(annotated,0,106,1600,h);
  c.textAlign = 'left';
  c.font = font;
  c.fillStyle = 'white';
  lines.forEach((l,i) => c.fillText(l,44,h+168+i*48,1500));
  c.fillStyle = '#b9d2ed';
  c.font = '600 24px "Public Sans",Arial,sans-serif';
  c.fillText(frame.subtitle,44,out.height-34,1490);
  return out;
}

export function downloadCard(frame: ReviewFrame) {
  const link = document.createElement('a');
  link.href = card(frame).toDataURL('image/png');
  link.download = 'Coach-Core-'+frame.time.toFixed(2)+'s-'+frame.id+'.png';
  link.click();
}
