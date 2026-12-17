import React, { useLayoutEffect, useRef, useState } from 'react';
import { ArrowUpRight, Circle, Download, PenLine, Redo2, RotateCcw, Undo2, X } from 'lucide-react';
import { colors, downloadCard, paintFrame, type InkTool, type ReviewFrame, type Stroke } from './reviewFrame';

type Props = {
  initial: ReviewFrame;
  pinned: boolean;
  onClose(): void;
  onSave(frame: ReviewFrame): void;
  onJump(frame: ReviewFrame): void;
};

export function ReviewPad({initial,pinned,onClose,onSave,onJump}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef<{ id: number; stroke: Stroke } | null>(null);
  const [frame,setFrame] = useState(initial);
  const [future,setFuture] = useState<Stroke[]>([]);
  const [tool,setTool] = useState<InkTool>('arrow');
  const [color,setColor] = useState(colors[0]);
  const [failed,setFailed] = useState(false);
  const { image, strokes } = frame;
  useLayoutEffect(() => {
    const d = dialog.current!;
    d.showModal?.();
    if (!d.open) d.setAttribute('open','');
    return () => d.close?.();
  },[]);
  useLayoutEffect(() => {
    if (ref.current) paintFrame(ref.current,frame);
  },[frame]);
  function point(e: React.PointerEvent<HTMLCanvasElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0,Math.min(1,(e.clientX-r.left)/r.width))*image.width,
      y: Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))*image.height,
    };
  }
  function begin(e: React.PointerEvent<HTMLCanvasElement>) {
    if (drawing.current || e.button !== 0 || strokes.length >= 60) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const stroke = {tool,color,points:[point(e)]};
    drawing.current = {id:e.pointerId,stroke};
    paintFrame(e.currentTarget,frame,stroke);
  }
  function move(e: React.PointerEvent<HTMLCanvasElement>) {
    if (drawing.current?.id !== e.pointerId) return;
    const { stroke } = drawing.current;
    if (stroke.tool === 'pen') {
      if (stroke.points.length < 3000) stroke.points.push(point(e));
    } else stroke.points[1] = point(e);
    paintFrame(e.currentTarget,frame,stroke);
  }
  function end(e: React.PointerEvent<HTMLCanvasElement>) {
    if (drawing.current?.id !== e.pointerId) return;
    move(e);
    const { stroke } = drawing.current;
    drawing.current = null;
    setFuture([]);
    setFrame({ ...frame, strokes: [...strokes,stroke] });
  }
  function cancel(e: React.PointerEvent<HTMLCanvasElement>) {
    if (drawing.current?.id !== e.pointerId) return;
    drawing.current = null;
    paintFrame(e.currentTarget,frame);
  }
  const dirty = frame.note !== initial.note || frame.strokes !== initial.strokes;
  function undo() {
    if (!strokes.length) return;
    setFuture([...future,strokes[strokes.length-1]]);
    setFrame({ ...frame,strokes:strokes.slice(0,-1) });
  }
  function redo() {
    if (!future.length) return;
    setFrame({ ...frame,strokes:[...strokes,future[future.length-1]] });
    setFuture(future.slice(0,-1));
  }
  return <dialog ref={dialog} aria-label="Draw on frame" className="ccr ccr-pad"
    onCancel={e=>{ e.preventDefault(); e.stopPropagation(); onClose(); }}
    onKeyDown={e=>{
      e.stopPropagation();
      if (e.target instanceof HTMLTextAreaElement) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
    }}>
    <div className="ccr-pad-inner">
      <header className="ccr-head">
        <div className="ccr-title"><h2>Coach’s frame</h2><p>{frame.title} · {frame.angle} · {frame.time.toFixed(2)} s</p></div>
        <button type="button" className="ccr-icon" aria-label="Close drawing" onClick={onClose}><X /></button>
      </header>
      <div className="ccr-bench">
        <div className="ccr-toolbox" role="group" aria-label="Drawing tools">
          {([['arrow',ArrowUpRight,'Arrow'],['circle',Circle,'Circle'],['pen',PenLine,'Pen']] as const).map(([value,Icon,label]) =>
            <button key={value} type="button" aria-label={label} title={label} className="ccr-icon"
              aria-pressed={tool===value} onClick={()=>setTool(value)}><Icon /></button>)}
          {colors.map((value,i) => <button key={value} type="button" className="ccr-swatch" aria-pressed={color===value}
            aria-label={['Gold ink','Aqua ink','White ink'][i]} onClick={()=>setColor(value)}><i style={{background:value}} /></button>)}
          <button type="button" className="ccr-icon" aria-label="Undo mark" disabled={!strokes.length} onClick={undo}><Undo2 /></button>
          <button type="button" className="ccr-icon" aria-label="Redo mark" disabled={!future.length} onClick={redo}><Redo2 /></button>
        </div>
        <div className="ccr-paper">
          <canvas ref={ref} aria-label="Frozen field. Drag to mark the picture or type a teaching point below."
            width={image.width} height={image.height} style={{ aspectRatio: image.width+'/'+image.height }}
            onPointerDown={begin} onPointerMove={move} onPointerUp={end} onPointerCancel={cancel} onLostPointerCapture={cancel} />
        </div>
      </div>
      <div className="ccr-pad-bottom">
        <textarea aria-label="Teaching point" placeholder="What should the player see here?" rows={2} maxLength={220}
          value={frame.note} onChange={e=>setFrame({...frame,note:e.target.value})} />
        <div className="ccr-actions">
          {pinned && !dirty && <button type="button" onClick={()=>onJump(frame)}><RotateCcw size={16}/>Go to play</button>}
          <button type="button" onClick={()=>{ try { downloadCard(frame); } catch { setFailed(true); } }}><Download size={16}/>Save PNG</button>
          <button type="button" className="ccr-primary" onClick={()=>onSave(frame)}>{pinned ? 'Update frame' : 'Pin frame'}</button>
        </div>
        <p role="status">{failed ? 'Unable to download. You can still pin this frame.' : strokes.length >= 60 ? 'Mark limit reached. Undo a stroke to continue.' :
          'Private · Pins last until you close rehearsal. Save a PNG to keep a copy.'}</p>
      </div>
    </div>
  </dialog>;
}

export function Thumb({frame}: {frame: ReviewFrame}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(()=>{
    const c = ref.current!;
    const source = document.createElement('canvas');
    paintFrame(source,frame);
    c.width = 230;
    c.height = Math.round(230*source.height/source.width);
    c.getContext('2d')?.drawImage(source,0,0,c.width,c.height);
  },[frame]);
  return <canvas ref={ref} aria-hidden="true" />;
}
