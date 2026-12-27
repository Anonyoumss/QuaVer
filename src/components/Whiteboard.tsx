import { useCallback, useEffect, useRef, useState } from 'react';
import { MaterialIcon } from './common/MaterialIcon';

type Tool = 'pen' | 'highlighter' | 'eraser' | 'line' | 'rect' | 'ellipse' | 'text';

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

const COLORS = ['#ef4444', '#0ea5e9', '#16a34a', '#f59e0b', '#a855f7', '#0f172a', '#ffffff'];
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
 * Full-screen transparent overlay whiteboard — draw math working directly
 * over the question with zero background dimming so the prompt stays clear.
 */
export function Whiteboard({ open, onClose }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [tool, setTool] = useState<Tool>('pen');
  const [color, setColor] = useState(COLORS[0]);
  const [size, setSize] = useState(3);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const drawing = useRef<Stroke | null>(null);
  const textPosRef = useRef<{ x: number; y: number } | null>(null);
  const [textDraft, setTextDraft] = useState('');
  const [showTextInput, setShowTextInput] = useState(false);
  const [toolbarCollapsed, setToolbarCollapsed] = useState(false);

  const drawSingleStroke = useCallback((ctx: CanvasRenderingContext2D, s: Stroke) => {
    if (!s || !s.points || s.points.length === 0) return;
    if (s.tool === 'text') {
      if (!s.text) return;
      ctx.save();
      ctx.font = `600 ${Math.max(16, s.size * 5)}px 'Plus Jakarta Sans', system-ui, sans-serif`;
      ctx.fillStyle = s.color;
      ctx.fillText(s.text, s.points[0].x, s.points[0].y);
      ctx.restore();
      return;
    }

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = s.tool === 'highlighter' ? `${s.color}55` : s.tool === 'eraser' ? '#000000' : s.color;
    ctx.lineWidth = s.tool === 'highlighter' ? s.size * 5 : s.tool === 'eraser' ? s.size * 6 : s.size;
    ctx.globalCompositeOperation = s.tool === 'eraser' ? 'destination-out' : 'source-over';
    ctx.beginPath();

    if (s.tool === 'line' || s.tool === 'rect' || s.tool === 'ellipse') {
      const a = s.points[0];
      const b = s.points[s.points.length - 1];
      if (s.tool === 'line') {
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
      } else if (s.tool === 'rect') {
        ctx.rect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y));
      } else {
        ctx.ellipse(
          (a.x + b.x) / 2,
          (a.y + b.y) / 2,
          Math.max(0.5, Math.abs(b.x - a.x) / 2),
          Math.max(0.5, Math.abs(b.y - a.y) / 2),
          0,
          0,
          Math.PI * 2
        );
      }
      ctx.stroke();
    } else {
      ctx.moveTo(s.points[0].x, s.points[0].y);
      if (s.points.length === 1) {
        ctx.lineTo(s.points[0].x + 0.1, s.points[0].y);
      } else {
        for (let i = 1; i < s.points.length; i++) {
          const p = s.points[i];
          const prev = s.points[i - 1];
          ctx.quadraticCurveTo(prev.x, prev.y, (prev.x + p.x) / 2, (prev.y + p.y) / 2);
        }
        const last = s.points[s.points.length - 1];
        ctx.lineTo(last.x, last.y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }, []);

  const redraw = useCallback((preview?: Stroke | null) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const s of strokes) {
      drawSingleStroke(ctx, s);
    }
    if (preview) {
      drawSingleStroke(ctx, preview);
    }
  }, [strokes, drawSingleStroke]);

  // Fit canvas to full viewport whenever opened or resized.
  useEffect(() => {
    if (!open) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const fit = () => {
      canvas.width = Math.max(1, window.innerWidth);
      canvas.height = Math.max(1, window.innerHeight);
      redraw(drawing.current);
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [open, redraw]);

  useEffect(() => {
    if (open) redraw();
  }, [open, strokes, redraw]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        setStrokes((prev) => prev.slice(0, -1));
      } else if (e.key === 'Escape') {
        if (showTextInput) {
          setShowTextInput(false);
          textPosRef.current = null;
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, showTextInput, onClose]);

  if (!open) return null;

  const getPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: e.clientX, y: e.clientY };
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (tool === 'text') {
      textPosRef.current = getPos(e);
      setTextDraft('');
      setShowTextInput(true);
      return;
    }
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch { /* ignore unsupported pointer capture */ }
    const startPt = getPos(e);
    drawing.current = { tool, color, size, points: [startPt] };
    redraw(drawing.current);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    const p = getPos(e);
    if (drawing.current.tool === 'line' || drawing.current.tool === 'rect' || drawing.current.tool === 'ellipse') {
      drawing.current.points = [drawing.current.points[0], p];
      redraw(drawing.current);
    } else {
      drawing.current.points.push(p);
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (ctx && drawing.current.points.length >= 2) {
        const pts = drawing.current.points;
        const prev = pts[pts.length - 2];
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle =
          drawing.current.tool === 'highlighter'
            ? `${drawing.current.color}55`
            : drawing.current.tool === 'eraser'
              ? '#000000'
              : drawing.current.color;
        ctx.lineWidth =
          drawing.current.tool === 'highlighter'
            ? drawing.current.size * 5
            : drawing.current.tool === 'eraser'
              ? drawing.current.size * 6
              : drawing.current.size;
        ctx.globalCompositeOperation = drawing.current.tool === 'eraser' ? 'destination-out' : 'source-over';
        ctx.beginPath();
        ctx.moveTo(prev.x, prev.y);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
        ctx.restore();
      }
    }
  };

  const finishStroke = () => {
    const active = drawing.current;
    drawing.current = null;
    if (active && active.points.length > 0) {
      setStrokes((prev) => [...prev, active]);
    }
  };

  const commitText = () => {
    const pt = textPosRef.current;
    const trimmed = textDraft.trim();
    if (pt && trimmed) {
      setStrokes((prev) => [...prev, { tool: 'text', color, size, points: [pt], text: trimmed }]);
    }
    setShowTextInput(false);
    textPosRef.current = null;
    setTextDraft('');
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        width: '100vw',
        height: '100vh',
        zIndex: 1200,
        background: 'transparent',
        pointerEvents: 'auto',
      }}
    >
      {/* Full-viewport transparent drawing surface */}
      <canvas
        ref={canvasRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={finishStroke}
        onPointerCancel={finishStroke}
        style={{
          position: 'fixed',
          inset: 0,
          width: '100vw',
          height: '100vh',
          background: 'transparent',
          touchAction: 'none',
          cursor: tool === 'text' ? 'text' : tool === 'eraser' ? 'cell' : 'crosshair',
        }}
      />

      {/* Inline text box */}
      {showTextInput && textPosRef.current && (
        <input
          autoFocus
          value={textDraft}
          onChange={(e) => setTextDraft(e.target.value)}
          onBlur={commitText}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commitText();
            if (e.key === 'Escape') {
              setShowTextInput(false);
              textPosRef.current = null;
            }
          }}
          placeholder="Type note…"
          style={{
            position: 'fixed',
            left: Math.min(textPosRef.current.x, window.innerWidth - 200),
            top: Math.max(68, textPosRef.current.y - 20),
            fontSize: 16,
            padding: '6px 12px',
            borderRadius: 999,
            border: '2px solid var(--md-sys-color-primary, #0f766e)',
            background: 'var(--md-sys-color-surface, rgba(255,255,255,0.92))',
            color: 'var(--md-sys-color-on-surface, #0f172a)',
            zIndex: 1220,
            minWidth: 160,
            boxShadow: '0 8px 24px rgba(0,0,0,0.18)',
          }}
        />
      )}

      {/* Floating M3 Expressive pill toolbar */}
      <div
        style={{
          position: 'fixed',
          top: 12,
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 1210,
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 6,
          maxWidth: 'calc(100vw - 24px)',
          padding: toolbarCollapsed ? '6px 10px' : '8px 12px',
          borderRadius: 999,
          background: 'rgba(15, 23, 42, 0.78)',
          backdropFilter: 'blur(12px)',
          WebkitBackdropFilter: 'blur(12px)',
          border: '1px solid rgba(255, 255, 255, 0.16)',
          boxShadow: '0 10px 30px rgba(0, 0, 0, 0.28)',
          color: '#f8fafc',
        }}
      >
        <button
          type="button"
          onClick={() => setToolbarCollapsed((v) => !v)}
          title={toolbarCollapsed ? 'Show tools' : 'Hide tools'}
          style={{
            border: 'none',
            borderRadius: 999,
            width: 34,
            height: 34,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'rgba(255,255,255,0.12)',
            color: '#fff',
            cursor: 'pointer',
          }}
        >
          <MaterialIcon name={toolbarCollapsed ? 'draw' : 'expand_less'} size={18} />
        </button>

        {!toolbarCollapsed && (
          <>
            {TOOLS.map((t) => {
              const active = tool === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTool(t.id)}
                  title={t.label}
                  style={{
                    border: 'none',
                    borderRadius: 999,
                    width: 34,
                    height: 34,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: active ? 'var(--md-sys-color-primary, #14b8a6)' : 'transparent',
                    color: '#fff',
                    cursor: 'pointer',
                    transition: 'transform 0.12s, background 0.15s',
                  }}
                >
                  <MaterialIcon name={t.icon} size={18} />
                </button>
              );
            })}

            <span style={{ width: 1, height: 22, background: 'rgba(255,255,255,0.2)', margin: '0 2px' }} />

            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                title={`Color ${c}`}
                style={{
                  width: 20,
                  height: 20,
                  borderRadius: '50%',
                  background: c,
                  border: color === c ? '2.5px solid #fff' : '1px solid rgba(255,255,255,0.35)',
                  transform: color === c ? 'scale(1.15)' : 'scale(1)',
                  cursor: 'pointer',
                }}
              />
            ))}

            <input
              type="range"
              min={1}
              max={10}
              value={size}
              onChange={(e) => setSize(Number(e.target.value))}
              title="Brush size"
              style={{ width: 64, accentColor: '#14b8a6' }}
            />

            <button
              type="button"
              onClick={() => setStrokes((p) => p.slice(0, -1))}
              title="Undo (Ctrl+Z)"
              style={{
                border: 'none',
                borderRadius: 999,
                width: 34,
                height: 34,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'rgba(255,255,255,0.1)',
                color: '#fff',
                cursor: 'pointer',
              }}
            >
              <MaterialIcon name="undo" size={17} />
            </button>

            <button
              type="button"
              onClick={() => setStrokes([])}
              title="Clear canvas"
              style={{
                border: 'none',
                borderRadius: 999,
                width: 34,
                height: 34,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'rgba(239,68,68,0.22)',
                color: '#fca5a5',
                cursor: 'pointer',
              }}
            >
              <MaterialIcon name="delete_sweep" size={17} />
            </button>
          </>
        )}

        <button
          type="button"
          onClick={onClose}
          style={{
            border: 'none',
            borderRadius: 999,
            padding: '7px 16px',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            background: '#14b8a6',
            color: '#042f2e',
            fontWeight: 700,
            fontSize: 13,
            cursor: 'pointer',
          }}
        >
          <MaterialIcon name="close" size={16} /> Done
        </button>
      </div>
    </div>
  );
}
