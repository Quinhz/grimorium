import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Headphones, Home, MessageSquare, NotebookPen, Puzzle, Radio } from 'lucide-react';
import type { MobileFabPosition } from '../types';

export type MobileNavTarget = 'list' | 'books' | 'journal' | 'mesa' | 'msg' | 'musga' | 'plugins';

interface MobileRadialNavProps {
  activeView: MobileNavTarget | 'sheet';
  position: MobileFabPosition;
  showMsg: boolean;
  showMusga: boolean;
  isMesaActive: boolean;
  msgUnread: number;
  msgOnline: boolean;
  musgaPlaying: boolean;
  hidden?: boolean;
  onNavigate: (target: MobileNavTarget) => void;
}

interface RadialAction {
  id: Exclude<MobileNavTarget, 'list'>;
  label: string;
  icon: React.ReactNode;
  badge?: number;
  onlineDot?: boolean;
}

interface Offset {
  tx: number;
  ty: number;
}

const HOLD_DELAY_MS = 175;
const DRAG_OPEN_THRESHOLD = 14;
const HIT_RADIUS = 44;

function computeOffsets(position: MobileFabPosition, count: number): Offset[] {
  if (position === 'center') {
    if (count >= 6) {
      // 4 na linha superior + 2 abaixo, centralizados acima do botão principal
      return [
        { tx: -96, ty: -126 },
        { tx: -32, ty: -140 },
        { tx: 32, ty: -140 },
        { tx: 96, ty: -126 },
        { tx: -42, ty: -74 },
        { tx: 42, ty: -74 },
      ];
    }
    if (count === 5) {
      return [
        { tx: -68, ty: -134 },
        { tx: 0, ty: -146 },
        { tx: 68, ty: -134 },
        { tx: -42, ty: -74 },
        { tx: 42, ty: -74 },
      ];
    }
    if (count === 4) {
      return [
        { tx: -44, ty: -136 },
        { tx: 44, ty: -136 },
        { tx: -42, ty: -74 },
        { tx: 42, ty: -74 },
      ];
    }
    return [
      { tx: -66, ty: -78 },
      { tx: 0, ty: -104 },
      { tx: 66, ty: -78 },
    ];
  }

  // Eixo ortonormal a 45° saindo exatamente do centro do botão Home (d = distância, w = lateral)
  const diag = (d: number, w: number): Offset => ({
    tx: Math.round(Math.SQRT1_2 * (w - d)),
    ty: Math.round(-Math.SQRT1_2 * (d + w)),
  });

  const ROW_INNER = 74;
  const ROW_OUTER = 136;
  const STEP = 64;

  let rightCoords: Offset[];
  if (count >= 6) {
    // 4 na linha externa + 2 na linha interna, ambos simétricos em torno do eixo do Home
    rightCoords = [
      diag(ROW_OUTER, -1.5 * STEP),
      diag(ROW_OUTER, -0.5 * STEP),
      diag(ROW_OUTER, 0.5 * STEP),
      diag(ROW_OUTER, 1.5 * STEP),
      diag(ROW_INNER, -0.5 * STEP),
      diag(ROW_INNER, 0.5 * STEP),
    ];
  } else if (count === 5) {
    rightCoords = [
      diag(ROW_OUTER, -STEP),
      diag(ROW_OUTER, 0),
      diag(ROW_OUTER, STEP),
      diag(ROW_INNER, -0.5 * STEP),
      diag(ROW_INNER, 0.5 * STEP),
    ];
  } else if (count === 4) {
    rightCoords = [
      diag(ROW_OUTER, -0.5 * STEP),
      diag(ROW_OUTER, 0.5 * STEP),
      diag(ROW_INNER, -0.5 * STEP),
      diag(ROW_INNER, 0.5 * STEP),
    ];
  } else {
    rightCoords = [
      diag(84, -STEP),
      diag(84, 0),
      diag(84, STEP),
    ];
  }

  if (position === 'left') {
    return rightCoords.map(({ tx, ty }) => ({ tx: -tx, ty }));
  }
  return rightCoords;
}

export const MobileRadialNav: React.FC<MobileRadialNavProps> = ({
  activeView,
  position,
  showMsg,
  showMusga,
  isMesaActive,
  msgUnread,
  msgOnline,
  musgaPlaying,
  hidden = false,
  onNavigate,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [pressed, setPressed] = useState(false);
  const [hoveredId, setHoveredId] = useState<Exclude<MobileNavTarget, 'list'> | null>(
    null
  );

  const fabRef = useRef<HTMLButtonElement | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const pointerDownRef = useRef(false);
  const menuOpenRef = useRef(false);
  const hoveredIdRef = useRef<Exclude<MobileNavTarget, 'list'> | null>(null);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const actionsRef = useRef<RadialAction[]>([]);

  const actions = useMemo<RadialAction[]>(() => {
    const list: RadialAction[] = [
      {
        id: 'books',
        label: 'Livros',
        icon: <BookOpen className="h-[19px] w-[19px]" />,
      },
      {
        id: 'journal',
        label: 'Diário',
        icon: <NotebookPen className="h-[19px] w-[19px]" />,
      },
      {
        id: 'mesa',
        label: 'Mesa',
        icon: <Radio className="h-[19px] w-[19px]" />,
        onlineDot: isMesaActive,
      },
    ];
    if (showMsg) {
      list.push({
        id: 'msg',
        label: 'MSG',
        icon: <MessageSquare className="h-[19px] w-[19px]" />,
        badge: msgUnread,
        onlineDot: msgOnline && msgUnread === 0,
      });
    }
    if (showMusga) {
      list.push({
        id: 'musga',
        label: 'Musga',
        icon: <Headphones className="h-[19px] w-[19px]" />,
        onlineDot: musgaPlaying,
      });
    }
    list.push({
      id: 'plugins',
      label: 'Plugins',
      icon: <Puzzle className="h-[19px] w-[19px]" />,
    });
    return list;
  }, [isMesaActive, msgOnline, msgUnread, musgaPlaying, showMsg, showMusga]);

  actionsRef.current = actions;
  const offsets = useMemo(
    () => computeOffsets(position, actions.length),
    [actions.length, position]
  );

  const labelAnchor = useMemo(() => {
    const minY = offsets.reduce((min, o) => Math.min(min, o.ty), -90);
    return {
      topOffset: minY - 46,
    };
  }, [offsets]);

  const hoveredAction = useMemo(
    () => actions.find((a) => a.id === hoveredId) ?? null,
    [actions, hoveredId]
  );

  const closeMenu = () => {
    menuOpenRef.current = false;
    hoveredIdRef.current = null;
    setMenuOpen(false);
    setPressed(false);
    setHoveredId(null);
  };

  const openMenu = () => {
    if (menuOpenRef.current) return;
    menuOpenRef.current = true;
    setMenuOpen(true);
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(12);
      } catch {
        // ignore vibration failure
      }
    }
  };

  useEffect(() => {
    if (hidden) {
      pointerDownRef.current = false;
      if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
      closeMenu();
    }
  }, [hidden]);

  useEffect(() => {
    const updateHover = (clientX: number, clientY: number) => {
      let closestId: Exclude<MobileNavTarget, 'list'> | null = null;
      let minDist = HIT_RADIUS;

      actionsRef.current.forEach((action, idx) => {
        const el = itemRefs.current[idx];
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const dist = Math.hypot(clientX - cx, clientY - cy);
        if (dist < minDist) {
          minDist = dist;
          closestId = action.id;
        }
      });

      if (hoveredIdRef.current !== closestId) {
        hoveredIdRef.current = closestId;
        setHoveredId(closestId);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!pointerDownRef.current) return;
      const dist = Math.hypot(
        e.clientX - startPosRef.current.x,
        e.clientY - startPosRef.current.y
      );
      if (!menuOpenRef.current && dist > DRAG_OPEN_THRESHOLD) {
        if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
        openMenu();
      }
      if (menuOpenRef.current) {
        updateHover(e.clientX, e.clientY);
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!pointerDownRef.current) return;
      pointerDownRef.current = false;
      if (holdTimerRef.current) clearTimeout(holdTimerRef.current);

      try {
        if (fabRef.current?.hasPointerCapture(e.pointerId)) {
          fabRef.current.releasePointerCapture(e.pointerId);
        }
      } catch {
        // ignore
      }

      if (menuOpenRef.current) {
        const chosen = hoveredIdRef.current;
        closeMenu();
        if (chosen) onNavigate(chosen);
      } else {
        setPressed(false);
        onNavigate('list');
      }
    };

    const onPointerCancel = () => {
      if (!pointerDownRef.current) return;
      pointerDownRef.current = false;
      if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
      closeMenu();
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
      if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
    };
  }, [onNavigate]);

  if (hidden) return null;

  const positionClass =
    position === 'left'
      ? 'left-5'
      : position === 'center'
      ? 'left-1/2 -translate-x-1/2'
      : 'right-5';

  const isHomeActive = activeView === 'list' || activeView === 'sheet';

  return (
    <div className="md:hidden">
      {/* Subtle dimmed backdrop while holding */}
      <div
        onClick={closeMenu}
        className={`fixed inset-0 z-40 bg-black/25 backdrop-blur-[1px] transition-opacity duration-200 ${
          menuOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
        aria-hidden="true"
      />

      {/* Radial FAB container */}
      <div
        className={`fixed z-50 h-[62px] w-[62px] pointer-events-none transition-all duration-300 ease-out ${positionClass}`}
        style={{ bottom: 'calc(18px + env(safe-area-inset-bottom, 0px))' }}
      >
        {/* Single non-overlapping floating label above the cluster */}
        <div
          aria-live="polite"
          style={{
            transform: `translate(${
              position === 'left' ? '0px' : position === 'right' ? '0px' : '-50%'
            }, ${labelAnchor.topOffset}px)`,
          }}
          className={`pointer-events-none absolute top-[7px] z-[62] whitespace-nowrap rounded-lg bg-[var(--text-primary)] px-3 py-1.5 text-xs font-medium text-[var(--bg-surface)] shadow-lg transition-all duration-150 ${
            position === 'left'
              ? 'left-0'
              : position === 'right'
              ? 'right-0'
              : 'left-1/2'
          } ${
            menuOpen && hoveredAction
              ? 'opacity-100 scale-100'
              : 'opacity-0 scale-95'
          }`}
        >
          {hoveredAction?.label ?? ''}
        </div>

        {/* Staggered cluster option buttons */}
        {actions.map((action, idx) => {
          const offset = offsets[idx] || { tx: 0, ty: -100 };
          const isHovered = menuOpen && hoveredId === action.id;
          const isActiveRoute = activeView === action.id;

          return (
            <button
              key={action.id}
              ref={(el) => {
                itemRefs.current[idx] = el;
              }}
              type="button"
              tabIndex={menuOpen ? 0 : -1}
              aria-label={action.label}
              onClick={() => {
                if (menuOpen) {
                  closeMenu();
                  onNavigate(action.id);
                }
              }}
              style={{
                transform: menuOpen
                  ? `translate(${offset.tx}px, ${offset.ty}px) scale(${isHovered ? 1.14 : 1})`
                  : 'translate(0px, 0px) scale(0.35)',
                transitionDelay: menuOpen && !isHovered ? `${idx * 16}ms` : '0ms',
                transitionTimingFunction: 'cubic-bezier(0.34, 1.48, 0.64, 1)',
              }}
              className={`absolute left-[7px] top-[7px] flex h-12 w-12 items-center justify-center rounded-full shadow-lg transition-all duration-200 ${
                isHovered ? 'z-[60]' : 'z-[52]'
              } ${
                menuOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
              } ${
                isHovered
                  ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                  : isActiveRoute
                  ? 'bg-[var(--bg-subtle-hover)] text-[var(--text-primary)]'
                  : 'bg-[var(--bg-surface)] text-[var(--text-primary)]'
              }`}
            >
              {action.icon}

              {action.badge !== undefined && action.badge > 0 && (
                <span className="font-mono-num absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[var(--danger)] px-1 text-[9px] font-bold leading-none text-white">
                  {action.badge > 9 ? '9+' : action.badge}
                </span>
              )}

              {action.onlineDot && (
                <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-[var(--ok)]" />
              )}
            </button>
          );
        })}

        {/* Main Home / Radial Trigger FAB */}
        <button
          ref={fabRef}
          type="button"
          onPointerDown={(e) => {
            if (e.pointerType === 'mouse' && e.button !== 0) return;
            pointerDownRef.current = true;
            startPosRef.current = { x: e.clientX, y: e.clientY };
            setPressed(true);
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              // ignore
            }
            if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
            holdTimerRef.current = setTimeout(() => {
              if (pointerDownRef.current) openMenu();
            }, HOLD_DELAY_MS);
          }}
          style={{
            touchAction: 'none',
            transitionTimingFunction: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
          }}
          className={`relative z-[55] flex h-[62px] w-[62px] select-none items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-fg)] shadow-xl pointer-events-auto transition-transform duration-200 ${
            pressed || menuOpen ? 'scale-[0.92]' : 'scale-100'
          }`}
          aria-label="Fichas. Segure e arraste para navegar."
        >
          {/* Subtle badge when MSG has unread and menu is closed */}
          {!menuOpen && msgUnread > 0 && (
            <span className="font-mono-num absolute -right-0.5 -top-0.5 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[var(--danger)] px-1 text-[10px] font-bold leading-none text-white">
              {msgUnread > 9 ? '9+' : msgUnread}
            </span>
          )}
          {!menuOpen && msgUnread === 0 && (isMesaActive || msgOnline) && (
            <span className="absolute right-1 top-1 h-2.5 w-2.5 rounded-full bg-[var(--ok)]" />
          )}

          {/* Home icon */}
          <span
            className={`pointer-events-none absolute flex items-center justify-center transition-all duration-200 ${
              menuOpen ? 'scale-50 opacity-0' : 'scale-100 opacity-100'
            }`}
          >
            <Home className={`h-6 w-6 ${isHomeActive ? 'stroke-[2.5]' : 'stroke-[2]'}`} />
          </span>

          {/* 3 bouncing dots while holding */}
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute flex items-center gap-1.5 transition-all duration-200 ${
              menuOpen ? 'scale-100 opacity-100' : 'scale-50 opacity-0'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full bg-[var(--accent-fg)] ${menuOpen ? 'yuki-fab-dot' : ''}`}
              style={{ animationDelay: '0s' }}
            />
            <span
              className={`h-1.5 w-1.5 rounded-full bg-[var(--accent-fg)] ${menuOpen ? 'yuki-fab-dot' : ''}`}
              style={{ animationDelay: '0.14s' }}
            />
            <span
              className={`h-1.5 w-1.5 rounded-full bg-[var(--accent-fg)] ${menuOpen ? 'yuki-fab-dot' : ''}`}
              style={{ animationDelay: '0.28s' }}
            />
          </span>
        </button>
      </div>
    </div>
  );
};
