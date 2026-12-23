import { useCallback, useEffect, useRef, useState } from 'react';
import { MaterialIcon } from './common/MaterialIcon';

type Tool = 'pen' | 'highlighter' | 'eraser' | 'line' | 'rect' | 'ellipse' | 'text' | 'select';

interface Stroke {
  tool: Tool;
  color: string;
  size: number;
  points: { x: number; y: number }[];
  text?: string;
}

interface Props {
  open: boolean;
  onClose: () => void;
}

const COLORS = ['#1a1a1a', '#d32f2f', '#1976d2', '#2e7d32', '#f9a825', '#7b1fa2'];
const TOOLS: { id: Tool; icon: string; label: string }[] = [
  { id: 'pen', icon: 'edit', label: 'Pen' },
  { id: 'highlighter', icon: 'border_color', label: 'Highlighter' },
  { id: 'eraser', icon: 'ink_eraser', label: 'Eraser' },
  { id: 'line', icon: 'horizontal_rule', label: 'Line' },
  { id: 'rect', icon: 'crop_square', label: 'Rectangle' },
  { id: 'ellipse', icon: 'circle', label: 'Ellipse' },
  { id: 'text', icon: 'text_fields', label: 'Text' },
];

/**
 * Transparent overlay whiteboard — draw math working, text, lines and
 * shapes on top of any quiz question (WayScriber-style).
 */
export function Whiteboard({ open, onClose }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [tool, setTool] = useState<Tool>('pen');
  const [color, setColor] = useState(COLORS[0]);
  const [size, setSize] = useState(3);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [undoCount, setUndoCount] = useState(0);
  const drawing = useRef<Stroke | null>(null);
  const textInput = useRef<{ x: number; y: number } | null>(null);
  const [textDraft, setTextDraft] = useState('');
  const [showTextInput, setShowTextInput] = useState(false);

  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const s of strokes) {
      if (s.tool === 'text' && s.text) {
        ctx.font = `${Math.max(16, s.size * 6)}px 'Plus Jakarta Sans', sans-serif`;
        ctx.fillStyle = s.color;
        ctx.fillText(s.text, s.points[0].x, s.points[0].y);
        continue;
      }
      if (s.points.length === 0) continue;
      ctx.strokeStyle = s.tool === 'highlighter' ? s.color + '66' : s.tool === 'eraser' ? '#ffffff' : s.color;
      ctx.fillStyle = ctx.strokeStyle;
      ctx.lineWidth = s.tool === 'highlighter' ? s.size * 4 : s.size;
      ctx.globalCompositeOperation = s.tool === 'eraser' ? 'destination-out' : 'source-over';
      ctx.beginPath();
      if (s.tool === 'line' || s.tool === 'rect' || s.tool === 'ellipse') {
        const a = s.points[0];
        const b = s.points[s.points.length - 1];
        if (s.tool === 'line') {
          ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
        } else if (s.tool === 'rect') {
          ctx.rect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y));
        } else {
          ctx.ellipse((a.x + b.x) / 2, (a.y + b.y) / 2, Math.abs(b.x - a.x) / 2, Math.abs(b.y - a.y) / 2, 0, 0, Math.PI * 2);
        }
        ctx.stroke();
      } else {
        ctx.moveTo(s.points[0].x, s.points[0].y);
        if (s.points.length === 1) ctx.lineTo(s.points[0].x + 0.1, s.points[0].y);
        for (let i = 1; i < s.points.length; i++) {
          const p = s.points[i];
          const prev = s.points[i - 1];
          ctx.quadraticCurveTo(prev.x, prev.y, (prev.x + p.x) / 2, (prev.y + p.y) / 2);
        }
        const last = s.points[s.points.length - 1];
        ctx.lineTo(last.x, last.y);
        ctx.stroke();
      }
      ctx.globalCompositeOperation = 'source-over';
    }
  }, [strokes]);

  // Resize canvas to wrapper and redraw.
  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const fit = () => {
      const r = wrap.getBoundingClientRect();
      canvas.width = Math.max(1, Math.floor(r.width));
      canvas.height = Math.max(1, Math.floor(r.height));
      redraw();
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [redraw]);

  useEffect(() => { redraw(); }, [redraw, undoCount]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'z') {
        e.preventDefault();
        setStrokes((prev) => prev.slice(0, -1));
      } else if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const pos = (e: React.PointerEvent) => {
    const r = canvasRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (tool === 'text') {
      textInput.current = pos(e);
      setTextDraft('');
      setShowTextInput(true);
      return;
    }
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    drawing.current = {
      tool, color, size,
      points: [pos(e)],
    };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!drawing.current) return;
    const p = pos(e);
    if (drawing.current.tool === 'pen' || drawing.current.tool === 'highlighter' || drawing.current.tool === 'eraser') {
      drawing.current.points.push(p);
      // Live preview: draw incrementally on canvas.
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (ctx && drawing.current.points.length > 1) {
        const pts = drawing.current.points;
        const prev = pts[pts.length - 2];
        ctx.strokeStyle = drawing.current.tool === 'highlighter' ? drawing.current.color + '66' : drawing.current.tool === 'eraser' ? '#fff' : drawing.current.color;
        ctx.lineWidth = drawing.current.tool === 'highlighter' ? drawing.current.size * 4 : drawing.current.size;
        ctx.lineCap = 'round';
        ctx.globalCompositeOperation = drawing.current.tool === 'eraser' ? 'destination-out' : 'source-over';
        ctx.beginPath();
        ctx.moveTo(prev.x, prev.y);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
        ctx.globalCompositeOperation = 'source-over';
      }
    } else {
      drawing.current.points = [drawing.current.points[0], p];
      // Redraw all + preview
      setStrokes((prev) => [...prev]);
      redraw();
      // draw current preview
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      const s = drawing.current;
      if (ctx && s.points.length === 2) {
        const [a, b] = s.points;
        ctx.strokeStyle = s.color;
        ctx.lineWidth = s.size;
        ctx.beginPath();
        if (s.tool === 'line') { ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); }
        else if (s.tool === 'rect') ctx.rect(Math.min(a.x,b.x), Math.min(a.y,b.y), Math.abs(b.x-a.x), Math.abs(b.y-a.y));
        else ctx.ellipse((a.x+b.x)/2,(a.y+b.y)/2,Math.abs(b.x-a.x)/2,Math.abs(b.y-a.y)/2,0,0,Math.PI*2);
        ctx.stroke();
      }
    }
  };

  const onPointerUp = () => {
    if (drawing.current) {
      if (drawing.current.points.length > 0) {
        setStrokes((prev) => [...prev, drawing.current!]);
      }
      drawing.current = null;
      redraw();
    }
  };

  const commitText = () => {
    if (textInput.current && textDraft.trim()) {
      setStrokes((prev) => [...prev, { tool: 'text', color, size, points: [textInput.current!], text: textDraft.trim() }]);
    }
    setShowTextInput(false);
    textInput.current = null;
    setTextDraft('');
  };

  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 80,
        background: 'rgba(10, 15, 18, 0.55)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16,
      }}
      onClick={onClose}
    >
      <div
        className="card"
        style={{ width: '100%', maxWidth: 900, height: '85vh', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Toolbar */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', padding: '10px 12px', borderBottom: '1px solid var(--md-sys-color-outline-variant)' }}>
          {TOOLS.map((t) => (
            <button
              key={t.id}
              className={`btn ${tool === t.id ? 'btn-primary' : 'btn-ghost'}`}
              style={{ padding: '6px 8px', minWidth: 38 }}
              onClick={() => setTool(t.id)}
              title={t.label}
              data-tip={t.label}
            >
              <MaterialIcon name={t.icon} size={17} />
            </button>
          ))}
          <span style={{ width: 1, height: 24, background: 'var(--md-sys-color-outline-variant)' }} />
          {COLORS.map((c) => (
            <button
              key={c}
              onClick={() => setColor(c)}
              style={{
                width: 22, height: 22, borderRadius: '50%', background: c,
                border: color === c ? '2px solid var(--md-sys-color-primary)' : '1px solid var(--md-sys-color-outline)',
                cursor: 'pointer',
              }}
            />
          ))}
          <input
            type="range" min={1} max={12} value={size}
            onChange={(e) => setSize(Number(e.target.value))}
            style={{ width: 80 }}
            title="Thickness"
          />
          <span style={{ flex: 1 }} />
          <button className="btn btn-ghost" onClick={() => setStrokes((p) => p.slice(0, -1))} data-tip="Undo (Ctrl+Z)">
            <MaterialIcon name="undo" size={17} />
          </button>
          <button className="btn btn-ghost" onClick={() => setStrokes([])} data-tip="Clear all">
            <MaterialIcon name="delete_sweep" size={17} />
          </button>
          <button className="btn btn-primary" onClick={onClose}>
            <MaterialIcon name="check" size={16} /> Done
          </button>
        </div>

        {/* Canvas */}
        <div ref={wrapRef} style={{ position: 'relative', flex: 1, background: 'transparent' }}>
          <canvas
            ref={canvasRef}
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', touchAction: 'none', cursor: tool === 'text' ? 'text' : 'crosshair' }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerLeave={onPointerUp}
          />
          {showTextInput && textInput.current && (
            <input
              autoFocus
              value={textDraft}
              onChange={(e) => setTextDraft(e.target.value)}
              onBlur={commitText}
              onKeyDown={(e) => { if (e.key === 'Enter') commitText(); if (e.key === 'Escape') setShowTextInput(false); }}
              placeholder="Type math text…"
              style={{
                position: 'absolute',
                left: textInput.current.x, top: textInput.current.y - 24,
                fontSize: 18, padding: '4px 8px', borderRadius: 8,
                border: '1.5px solid var(--md-sys-color-primary)',
                background: 'var(--md-sys-color-surface)', color: 'var(--md-sys-color-on-surface)',
                zIndex: 5, minWidth: 160,
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
}
