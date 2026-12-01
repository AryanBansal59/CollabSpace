import { useEffect, useRef, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  ArrowLeft, Share2, Wifi, WifiOff,
  Pencil, Square, Circle, Minus, Trash2, Download, Eraser
} from 'lucide-react';
import * as Y from 'yjs';
import { WebsocketProvider } from 'y-websocket';
import { IndexeddbPersistence } from 'y-indexeddb';
import { useAuthStore } from '../store/authStore';
import { useDocumentStore } from '../store/documentStore';
import PresenceBar from '../components/PresenceBar';
import Sidebar from '../components/Sidebar';
import ShareModal from '../components/ShareModal';
import type { AwarenessUser } from './DocumentPage';
import toast from 'react-hot-toast';

type Tool = 'pen' | 'rectangle' | 'circle' | 'line' | 'eraser';

interface DrawPath {
  id: string;
  tool: Tool;
  color: string;
  strokeWidth: number;
  points: number[];
  userId: string;
  timestamp: number;
}

const COLORS = [
  '#6366f1', '#8b5cf6', '#ec4899', '#f43f5e',
  '#f97316', '#22c55e', '#14b8a6', '#3b82f6',
  '#fbbf24', '#ffffff', '#94a3b8', '#000000',
];

export default function WhiteboardPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user, token } = useAuthStore();
  const { fetchDocument, currentDocument } = useDocumentStore();

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null); // live-preview layer

  // ---- All mutable drawing state lives in refs to avoid re-renders ----
  const isDrawingRef = useRef(false);
  const startPosRef = useRef<[number, number]>([0, 0]);
  const currentPointsRef = useRef<number[]>([]);
  const activeToolRef = useRef<Tool>('pen');
  const activeColorRef = useRef('#6366f1');
  const strokeWidthRef = useRef(3);

  // React state only for UI controls
  const [activeTool, setActiveToolState] = useState<Tool>('pen');
  const [activeColor, setActiveColorState] = useState('#6366f1');
  const [strokeWidth, setStrokeWidthState] = useState(3);
  const [connStatus, setConnStatus] = useState<'connecting' | 'connected' | 'disconnected'>('connecting');
  const [awarenessUsers, setAwarenessUsers] = useState<AwarenessUser[]>([]);
  const [showShareModal, setShowShareModal] = useState(false);

  const ydocRef = useRef<Y.Doc | null>(null);
  const providerRef = useRef<WebsocketProvider | null>(null);
  const pathsRef = useRef<Y.Array<DrawPath> | null>(null);
  const currentPathIdRef = useRef<string>('');

  // Sync react state → refs (so mouse handlers always see latest without stale closures)
  const setActiveTool = (t: Tool) => { activeToolRef.current = t; setActiveToolState(t); };
  const setActiveColor = (c: string) => { activeColorRef.current = c; setActiveColorState(c); };
  const setStrokeWidth = (w: number) => { strokeWidthRef.current = w; setStrokeWidthState(w); };

  useEffect(() => {
    if (!id) return;
    fetchDocument(id);
  }, [id]);

  // Setup Yjs
  useEffect(() => {
    if (!id || !token) return;

    const ydoc = new Y.Doc();
    ydocRef.current = ydoc;

    const indexeddbProvider = new IndexeddbPersistence(`collab-board-${id}`, ydoc);
    indexeddbProvider.on('synced', () => redrawCanvas());

    const wsUrl = import.meta.env.VITE_WS_URL || 'ws://localhost:4001';
    const provider = new WebsocketProvider(
      `${wsUrl}/collab`,
      `board-${id}`,
      ydoc,
      { params: { token }, connect: true }
    );
    providerRef.current = provider;

    provider.on('status', ({ status }: { status: string }) => {
      if (status === 'connected') setConnStatus('connected');
      else if (status === 'disconnected') setConnStatus('disconnected');
      else setConnStatus('connecting');
    });

    if (user) {
      provider.awareness.setLocalStateField('user', {
        name: user.name,
        color: user.color,
        clientId: user._id,
      });
    }

    const updateAwareness = () => {
      const states = Array.from(provider.awareness.getStates().values());
      const users: AwarenessUser[] = states.filter((s) => s.user).map((s) => s.user as AwarenessUser);
      setAwarenessUsers(users);
    };
    provider.awareness.on('change', updateAwareness);

    const paths = ydoc.getArray<DrawPath>('paths');
    pathsRef.current = paths;
    paths.observe(() => redrawCanvas());

    return () => {
      provider.awareness.off('change', updateAwareness);
      provider.destroy();
      ydoc.destroy();
    };
  }, [id, token, user]);

  // Draw a single path onto a canvas context
  const drawPath = (ctx: CanvasRenderingContext2D, path: DrawPath) => {
    if (path.points.length < 2) return;
    ctx.beginPath();
    ctx.strokeStyle = path.color;
    ctx.lineWidth = path.strokeWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (path.tool === 'pen' || path.tool === 'eraser') {
      if (path.tool === 'eraser') {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.strokeStyle = 'rgba(0,0,0,1)';
      }
      ctx.moveTo(path.points[0], path.points[1]);
      for (let i = 2; i < path.points.length; i += 2) {
        ctx.lineTo(path.points[i], path.points[i + 1]);
      }
      ctx.stroke();
      ctx.globalCompositeOperation = 'source-over';
    } else if (path.tool === 'rectangle') {
      const [x1, y1, x2, y2] = path.points;
      ctx.strokeRect(x1, y1, x2 - x1, y2 - y1);
    } else if (path.tool === 'circle') {
      const [x1, y1, x2, y2] = path.points;
      const rx = Math.abs(x2 - x1) / 2;
      const ry = Math.abs(y2 - y1) / 2;
      const cx = (x1 + x2) / 2;
      const cy = (y1 + y2) / 2;
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (path.tool === 'line') {
      ctx.moveTo(path.points[0], path.points[1]);
      ctx.lineTo(path.points[path.points.length - 2], path.points[path.points.length - 1]);
      ctx.stroke();
    }
  };

  // Draw the dot-grid background
  const drawGrid = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    for (let x = 0; x < w; x += 32) {
      for (let y = 0; y < h; y += 32) {
        ctx.beginPath();
        ctx.arc(x, y, 0.75, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };

  const redrawCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas || !pathsRef.current) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawGrid(ctx, canvas.width, canvas.height);

    const allPaths = pathsRef.current.toArray();
    allPaths.forEach((path) => drawPath(ctx, path));
  };

  // Draw live preview on the overlay canvas (never commits to main canvas)
  const drawOverlay = (points: number[]) => {
    const overlay = overlayRef.current;
    if (!overlay) return;
    const ctx = overlay.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, overlay.width, overlay.height);

    const tool = activeToolRef.current;
    const color = activeColorRef.current;
    const width = strokeWidthRef.current;

    if (points.length < 2) return;

    ctx.beginPath();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = 0.9;

    if (tool === 'pen') {
      ctx.moveTo(points[0], points[1]);
      for (let i = 2; i < points.length; i += 2) {
        ctx.lineTo(points[i], points[i + 1]);
      }
      ctx.stroke();
    } else if (tool === 'eraser') {
      // show a dashed preview circle where eraser is
      const ex = points[points.length - 2];
      const ey = points[points.length - 1];
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = 'rgba(255,100,100,0.6)';
      ctx.arc(ex, ey, Math.max(width * 2, 8), 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (tool === 'rectangle') {
      const [x1, y1, x2, y2] = [points[0], points[1], points[points.length - 2], points[points.length - 1]];
      ctx.setLineDash([6, 3]);
      ctx.strokeRect(x1, y1, x2 - x1, y2 - y1);
      ctx.setLineDash([]);
    } else if (tool === 'circle') {
      const x1 = points[0], y1 = points[1];
      const x2 = points[points.length - 2], y2 = points[points.length - 1];
      const rx = Math.abs(x2 - x1) / 2;
      const ry = Math.abs(y2 - y1) / 2;
      const cx = (x1 + x2) / 2;
      const cy = (y1 + y2) / 2;
      ctx.setLineDash([6, 3]);
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (tool === 'line') {
      ctx.moveTo(points[0], points[1]);
      ctx.lineTo(points[points.length - 2], points[points.length - 1]);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  };

  const clearOverlay = () => {
    const overlay = overlayRef.current;
    if (!overlay) return;
    const ctx = overlay.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, overlay.width, overlay.height);
  };

  // Resize handler — sync both canvas sizes
  useEffect(() => {
    const updateSize = () => {
      const canvas = canvasRef.current;
      const overlay = overlayRef.current;
      if (!canvas || !overlay) return;
      const container = canvas.parentElement;
      if (!container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      canvas.width = w;
      canvas.height = h;
      overlay.width = w;
      overlay.height = h;
      redrawCanvas();
    };
    updateSize();
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, []);

  const getPos = (e: React.MouseEvent<HTMLCanvasElement>): [number, number] => {
    const rect = overlayRef.current!.getBoundingClientRect();
    return [e.clientX - rect.left, e.clientY - rect.top];
  };

  const onMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const [x, y] = getPos(e);
    isDrawingRef.current = true;
    startPosRef.current = [x, y];
    currentPointsRef.current = [x, y];
    currentPathIdRef.current = `${Date.now()}-${Math.random()}`;
  };

  const onMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    const [x, y] = getPos(e);
    const tool = activeToolRef.current;

    if (tool === 'pen' || tool === 'eraser') {
      // Append every point for freehand
      currentPointsRef.current.push(x, y);
    } else {
      // For shapes, only keep start + current end (2 points)
      currentPointsRef.current = [startPosRef.current[0], startPosRef.current[1], x, y];
    }

    drawOverlay(currentPointsRef.current);
  };

  const onMouseUp = () => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    clearOverlay();

    const points = currentPointsRef.current;
    if (points.length < 2 || !pathsRef.current || !user) return;

    const newPath: DrawPath = {
      id: currentPathIdRef.current,
      tool: activeToolRef.current,
      color: activeColorRef.current,
      strokeWidth: strokeWidthRef.current,
      points,
      userId: user._id,
      timestamp: Date.now(),
    };

    pathsRef.current.push([newPath]);
    currentPointsRef.current = [];
  };

  const clearBoard = () => {
    if (!pathsRef.current) return;
    if (!confirm('Clear the entire whiteboard? This affects all collaborators.')) return;
    pathsRef.current.delete(0, pathsRef.current.length);
    clearOverlay();
    toast.success('Whiteboard cleared');
  };

  const downloadBoard = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = `${currentDocument?.title || 'whiteboard'}.png`;
    link.href = canvas.toDataURL();
    link.click();
    toast.success('Board downloaded!');
  };

  const cursorStyle = activeTool === 'eraser' ? 'cell' : 'crosshair';

  return (
    <div className="app-layout">
      <Sidebar />

      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        {/* Header */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '0.75rem',
          padding: '0.625rem 1.25rem',
          borderBottom: '1px solid var(--border-subtle)',
          background: 'var(--bg-secondary)',
          flexShrink: 0,
        }}>
          <button
            className="btn btn-ghost btn-icon btn-sm"
            onClick={() => navigate('/dashboard')}
          >
            <ArrowLeft size={16} />
          </button>

          <span style={{ fontWeight: 600, fontSize: '0.9375rem' }}>
            {currentDocument?.title || 'Whiteboard'}
          </span>
          <span className="badge badge-purple" style={{ fontSize: '0.6875rem' }}>Board</span>

          <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.375rem', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
              {connStatus === 'connected'
                ? <><Wifi size={13} style={{ color: '#22c55e' }} /> Live</>
                : connStatus === 'connecting'
                  ? <><div className="spinner" style={{ width: 12, height: 12 }} /> Connecting...</>
                  : <><WifiOff size={13} style={{ color: '#f59e0b' }} /> Offline</>
              }
            </div>
            <PresenceBar users={awarenessUsers} currentUserId={user?._id} />
            <button className="btn btn-ghost btn-sm" onClick={downloadBoard}>
              <Download size={14} /> Export
            </button>
            <button className="btn btn-primary btn-sm" onClick={() => setShowShareModal(true)}>
              <Share2 size={14} /> Share
            </button>
          </div>
        </div>

        {/* Whiteboard area */}
        <div style={{ flex: 1, display: 'flex', overflow: 'hidden', position: 'relative' }}>
          {/* Base canvas — committed strokes */}
          <canvas
            ref={canvasRef}
            style={{
              position: 'absolute',
              top: 0, left: 0,
              width: '100%', height: '100%',
              background: 'var(--bg-primary)',
              display: 'block',
            }}
          />
          {/* Overlay canvas — live preview only, receives all mouse events */}
          <canvas
            ref={overlayRef}
            style={{
              position: 'absolute',
              top: 0, left: 0,
              width: '100%', height: '100%',
              cursor: cursorStyle,
              display: 'block',
            }}
            onMouseDown={onMouseDown}
            onMouseMove={onMouseMove}
            onMouseUp={onMouseUp}
            onMouseLeave={() => { if (isDrawingRef.current) onMouseUp(); }}
          />

          {/* Floating toolbar */}
          <div style={{
            position: 'absolute',
            left: '50%',
            bottom: 32,
            transform: 'translateX(-50%)',
            background: 'var(--bg-secondary)',
            border: '1px solid var(--border-default)',
            borderRadius: 14,
            padding: '0.625rem 1rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.75rem',
            boxShadow: 'var(--shadow-lg)',
            backdropFilter: 'blur(12px)',
            zIndex: 10,
          }}>
            {/* Tools */}
            <div style={{ display: 'flex', gap: '0.25rem' }}>
              {([
                { tool: 'pen' as Tool, icon: Pencil, title: 'Pen' },
                { tool: 'line' as Tool, icon: Minus, title: 'Line' },
                { tool: 'rectangle' as Tool, icon: Square, title: 'Rectangle' },
                { tool: 'circle' as Tool, icon: Circle, title: 'Circle' },
                { tool: 'eraser' as Tool, icon: Eraser, title: 'Eraser' },
              ] as const).map(({ tool, icon: Icon, title }) => (
                <button
                  key={tool}
                  className={`toolbar-btn ${activeTool === tool ? 'is-active' : ''}`}
                  onClick={() => setActiveTool(tool)}
                  title={title}
                >
                  <Icon size={16} />
                </button>
              ))}
            </div>

            <div className="toolbar-divider" />

            {/* Colors */}
            <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap', maxWidth: 180 }}>
              {COLORS.map((color) => (
                <button
                  key={color}
                  style={{
                    width: 18,
                    height: 18,
                    borderRadius: '50%',
                    background: color,
                    border: activeColor === color ? '2px solid white' : '1px solid rgba(255,255,255,0.2)',
                    cursor: 'pointer',
                    padding: 0,
                    boxShadow: activeColor === color ? `0 0 6px ${color}` : 'none',
                    transition: 'all 0.15s',
                    flexShrink: 0,
                  }}
                  onClick={() => setActiveColor(color)}
                  title={color}
                />
              ))}
            </div>

            <div className="toolbar-divider" />

            {/* Stroke width */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <input
                type="range"
                min={1}
                max={24}
                value={strokeWidth}
                onChange={(e) => setStrokeWidth(Number(e.target.value))}
                style={{ width: 72, accentColor: 'var(--accent-primary)' }}
                title={`Stroke: ${strokeWidth}px`}
              />
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', minWidth: 28 }}>
                {strokeWidth}px
              </span>
            </div>

            <div className="toolbar-divider" />

            <button
              className="toolbar-btn"
              onClick={clearBoard}
              title="Clear board"
              style={{ color: '#f87171' }}
            >
              <Trash2 size={16} />
            </button>
          </div>
        </div>
      </div>

      {/* Share Modal */}
      {showShareModal && id && (
        <ShareModal
          documentId={id}
          documentTitle={currentDocument?.title || 'Whiteboard'}
          currentDocument={currentDocument}
          onClose={() => setShowShareModal(false)}
        />
      )}
    </div>
  );
}
