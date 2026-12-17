"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Check,
  Mail,
  ShieldCheck,
  Compass,
  Flag,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  X,
  SlidersHorizontal,
} from "lucide-react";
import { categories, type Listing } from "./model";
import { request } from "./board-data";
import { sandbox } from "./demo";
import { Sheet, type Result } from "./forms";
import { Artwork } from "./artwork";

type Positioned = Listing & { x: number; y: number };
type Mode = "Loading" | "Offline" | "Local demo" | "Connected";
const getHexPosition = (index: number) => {
  if (index === 0) return { x: 0, y: 0 };
  const spacing = 112; // 气泡间距
  let layer = 1;
  let countInPrevLayers = 1;

  while (countInPrevLayers + layer * 6 <= index) {
    countInPrevLayers += layer * 6;
    layer++;
  }

  const posInLayer = index - countInPrevLayers;
  const side = Math.floor(posInLayer / layer);
  const step = posInLayer % layer;

  const angles = [0, 60, 120, 180, 240, 300].map((d) => (d * Math.PI) / 180);
  const startAngle = angles[side];
  const nextAngle = angles[(side + 1) % 6];

  const startX = Math.cos(startAngle) * layer * spacing;
  const startY = Math.sin(startAngle) * layer * spacing;
  const endX = Math.cos(nextAngle) * layer * spacing;
  const endY = Math.sin(nextAngle) * layer * spacing;

  const ratio = step / layer;
  return {
    x: Math.round(startX + (endX - startX) * ratio),
    y: Math.round(startY + (endY - startY) * ratio),
  };
};

export default function Board() {
  const [items, setItems] = useState<Listing[]>([]);
  const [mode, setMode] = useState<Mode>("Loading");
  const [sheet, setSheet] = useState<Listing | "new" | null>(null);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("All");
  const [notice, setNotice] = useState("");
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const [isFlying, setIsFlying] = useState(false);
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const search = useRef<HTMLInputElement>(null);
  const latest = useRef(0);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const panRef = useRef({ x: 0, y: 0 });
  const dragStartRef = useRef({ x: 0, y: 0 });
  const lastPointRef = useRef({ x: 0, y: 0, time: 0 });
  const velocityRef = useRef({ vx: 0, vy: 0 });
  const rafRef = useRef<number | null>(null);
  const hasMovedRef = useRef(false);
  const pointerStart = useRef({ x: 0, y: 0 });

  const load = useCallback(async () => {
    const version = ++latest.current;
    try {
      const board = await request<{ demo: boolean; items: Listing[] }>("items");
      if (version !== latest.current) return;
      setMode(board.demo ? "Local demo" : "Connected");
      setItems(board.demo ? sandbox().items : board.items);
    } catch {
      if (version === latest.current) {
        setItems([]);
        setMode("Offline");
      }
    }
  }, []);
  useEffect(() => {
    const start = setTimeout(load, 0);
    return () => {
      clearTimeout(start);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
    };
  }, [load]);
  useEffect(() => {
    if (mode !== "Connected" || sheet) return;
    const refresh = () => {
      if (!document.hidden) void load();
    };
    const timer = setInterval(refresh, 60000);
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [mode, load, sheet]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 3700);
    return () => clearTimeout(timer);
  }, [notice]);

  const filtered = items.filter(
    (i) =>
      (!category || i.category === category) &&
      (status === "All" || i.status === status),
  );
  const positions = filtered.map((item, index) => ({
    ...item,
    ...getHexPosition(index),
  }));
  const q = query.toLowerCase().trim();
  const results = q
    ? positions.filter((i) =>
        [i.title, i.location, i.note, i.category].some((s) =>
          s.toLowerCase().includes(q),
        ),
      )
    : [];
  // 根据气泡数量动态计算最大可拖动范围
  const maxPanLimit = Math.max(320, Math.ceil(Math.sqrt(items.length)) * 130);

  const clampPan = (x: number, y: number) => ({
    x: Math.max(-maxPanLimit, Math.min(maxPanLimit, x)),
    y: Math.max(-maxPanLimit, Math.min(maxPanLimit, y)),
  });

  // 核心优化：60FPS 手机触控拖拽 + Apple Watch 惯性滑行引擎
  const handlePointerDown = (e: React.PointerEvent) => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    setIsFlying(false); // 用户触摸时立即接管，中断搜索飞行动画
    setIsDragging(true);
    hasMovedRef.current = false;
    pointerStart.current = { x: e.clientX, y: e.clientY };
    velocityRef.current = { vx: 0, vy: 0 };

    dragStartRef.current = {
      x: e.clientX - panRef.current.x,
      y: e.clientY - panRef.current.y,
    };
    lastPointRef.current = {
      x: e.clientX,
      y: e.clientY,
      time: performance.now(),
    };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isDragging) return;

    const now = performance.now();
    const dt = Math.max(1, now - lastPointRef.current.time);

    const rawX = e.clientX - dragStartRef.current.x;
    const rawY = e.clientY - dragStartRef.current.y;

    if (
      Math.abs(e.clientX - pointerStart.current.x) > 5 ||
      Math.abs(e.clientY - pointerStart.current.y) > 5
    ) {
      hasMovedRef.current = true;
    }

    // 记录手指滑动速度用于松手后的惯性滑行
    velocityRef.current = {
      vx: ((e.clientX - lastPointRef.current.x) / dt) * 15,
      vy: ((e.clientY - lastPointRef.current.y) / dt) * 15,
    };

    lastPointRef.current = { x: e.clientX, y: e.clientY, time: now };

    const nextPan = clampPan(rawX, rawY);
    panRef.current = nextPan;
    setPan(nextPan);
  };

  const handlePointerUp = () => {
    if (!isDragging) return;
    setIsDragging(false);

    // 启动惯性阻尼滑行动画
    const startInertia = () => {
      velocityRef.current.vx *= 0.92; // 摩擦系数
      velocityRef.current.vy *= 0.92;

      if (
        Math.abs(velocityRef.current.vx) < 0.3 &&
        Math.abs(velocityRef.current.vy) < 0.3
      ) {
        return;
      }

      const nextPan = clampPan(
        panRef.current.x + velocityRef.current.vx,
        panRef.current.y + velocityRef.current.vy,
      );
      panRef.current = nextPan;
      setPan(nextPan);
      rafRef.current = requestAnimationFrame(startInertia);
    };

    rafRef.current = requestAnimationFrame(startInertia);
  };

  const centerBoard = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    setIsFlying(false);
    panRef.current = { x: 0, y: 0 };
    setPan({ x: 0, y: 0 });
  };

  const flyToItem = (item: Positioned) => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);

    const from = { ...panRef.current };
    const to = clampPan(-item.x, -item.y); // 气泡要到中心，pan 就是它坐标的相反数
    const duration = 600;
    let startTime: number | undefined;

    setIsFlying(true);
    setQuery("");
    search.current?.blur();

    setHighlightId(item.id);
    if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
    highlightTimerRef.current = setTimeout(() => setHighlightId(null), 3000);

    const tick = (now: number) => {
      startTime ??= now;
      const t = Math.min(1, (now - startTime) / duration);
      const ease = 1 - Math.pow(1 - t, 3); // easeOutCubic
      const next = {
        x: from.x + (to.x - from.x) * ease,
        y: from.y + (to.y - from.y) * ease,
      };
      panRef.current = next;
      setPan(next);

      if (t < 1) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        setIsFlying(false);
      }
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  const demo = mode === "Local demo";
  function finish({ message, change, conflict }: Result) {
    setSheet(null);
    setNotice(message);
    setQuery("");
    if (change) {
      setItems((current) =>
        sheet === "new"
          ? [change, ...current]
          : current.map((i) => (i.id === change.id ? change : i)),
      );
    } else void load();
    if (sheet === "new" || status !== "All" || conflict) {
      setCategory("");
      setStatus("All");
      centerBoard();
    }
  }

  return (
    <main className="shell">
      <header>
        <div className="brand-row">
          <div className="brand">
            <span className="logo">
              <MapPin size={23} strokeWidth={2.5} />
            </span>
            <div>
              <h1>
                Back<span>2</span>You
              </h1>
              <small>FCSIT · Lost &amp; Found</small>
            </div>
          </div>
          <div className="board-links">
            <div className={"mode " + (demo ? "demo" : mode)}>
              <i />
              {mode}
            </div>
            <Link
              href="/inbox"
              className="round"
              title="Inbox"
              aria-label="Inbox"
            >
              <Mail size={18} />
            </Link>
            <Link
              href="/admin"
              className="round"
              title="Admin dashboard"
              aria-label="Admin dashboard"
            >
              <ShieldCheck size={18} />
            </Link>
          </div>
        </div>
        <div className="search-row">
          <form
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              if (results[0]) flyToItem(results[0]);
            }}
          >
            <Search size={19} />
            <input
              ref={search}
              value={query}
              placeholder="Search item, place or note"
              aria-label="Search items"
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setQuery("");
              }}
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setQuery("")}
              >
                <X size={17} />
              </button>
            )}
          </form>
          <label className={"filter " + (category ? "selected" : "")}>
            <SlidersHorizontal size={19} />
            <select
              value={category}
              aria-label="Filter category"
              onChange={(e) => {
                setCategory(e.target.value);
                centerBoard();
              }}
            >
              <option value="">All categories</option>
              {categories.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
        </div>
        <nav aria-label="Filter status">
          {["All", "Available", "Retrieved", "Disputed"].map((s) => (
            <button
              key={s}
              aria-pressed={s === status}
              onClick={() => {
                setStatus(s);
                centerBoard();
              }}
            >
              {s !== "All" && <i className={s} />}
              {s}
            </button>
          ))}
        </nav>
        {category && (
          <button
            className="active-filter"
            onClick={() => {
              setCategory("");
              centerBoard();
            }}
          >
            {category}
            <X size={14} />
          </button>
        )}
        {q && (
          <section className="results" aria-label="Search results">
            {!results.length && <p>No matches in this view.</p>}
            {results.map((item) => (
              <button key={item.id} onClick={() => flyToItem(item)}>
                <div className="mini">
                  <Artwork item={item} />
                </div>
                <div>
                  <strong>{item.title}</strong>
                  <small>{item.location}</small>
                </div>
                <span className={"tag " + item.status}>{item.status}</span>
              </button>
            ))}
          </section>
        )}
      </header>
      <section
        className="board"
        aria-label="Bubble Board"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={handlePointerUp}
      >
        {positions.map((item) => {
          const x = item.x + pan.x,
            y = item.y + pan.y;
          const scale = Math.max(
            0.57,
            Math.min(1.17, 1.17 - Math.hypot(x, y) / 430),
          );
          return (
            <button
              className={
                "bubble " +
                item.status +
                (highlightId === item.id ? " highlight" : "")
              }
              key={item.id}
              aria-label={item.title + ", " + item.status}
              title={item.title}
              onClick={(e) => {
                if (!hasMovedRef.current || e.detail === 0) {
                  setSheet(item);
                  setQuery("");
                }
              }}
              style={{
                transform:
                  "translate3d(" + x + "px," + y + "px,0) scale(" + scale + ")",
                transition:
                  isDragging || isFlying ? "none" : "transform 180ms ease-out",
              }}
            >
              <Artwork item={item} />
              {item.status !== "Available" && (
                <span className="badge">
                  {item.status === "Retrieved" ? (
                    <Check size={13} strokeWidth={3} />
                  ) : (
                    <Flag size={12} />
                  )}
                </span>
              )}
            </button>
          );
        })}
        {(!positions.length || mode === "Offline") && (
          <div className="empty">
            <Compass size={38} />
            <h2>
              {mode === "Loading"
                ? "Loading board…"
                : mode === "Offline"
                  ? "Board offline"
                  : items.length
                    ? "No matching items"
                    : "No items yet"}
            </h2>
            {mode === "Offline" ? (
              <button className="secondary" onClick={load}>
                <RefreshCw size={16} />
                Retry connection
              </button>
            ) : items.length ? (
              <button
                className="secondary"
                onClick={() => {
                  setStatus("All");
                  setCategory("");
                  centerBoard();
                }}
              >
                Show all items
              </button>
            ) : (
              mode !== "Loading" && (
                <p>Report a found item to add the first bubble.</p>
              )
            )}
          </div>
        )}
      </section>
      <div
        className="hint"
        style={{ visibility: notice ? "hidden" : "visible" }}
      >
        Drag to explore · Tap a bubble for details
      </div>
      <footer>
        <button className="tool" onClick={centerBoard}>
          <Compass size={21} />
          Center
        </button>
        <button
          className="primary"
          disabled={mode !== "Connected" && !demo}
          onClick={() => {
            setSheet("new");
            setQuery("");
          }}
        >
          <Plus size={20} />
          Report Found Item
        </button>
        <span className="tool">
          <strong>{positions.length}</strong>
          {positions.length === 1 ? "Item" : "Items"}
        </span>
      </footer>
      {notice && (
        <div role="status" className="notice">
          {notice}
        </div>
      )}
      {sheet && (
        <Sheet
          key={sheet === "new" ? "new" : sheet.id}
          item={sheet === "new" ? undefined : sheet}
          demo={demo}
          close={() => setSheet(null)}
          finish={finish}
        />
      )}
    </main>
  );
}
