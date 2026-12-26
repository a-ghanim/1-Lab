import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useReducedMotion } from "framer-motion";
import {
  ArrowDownToLine,
  ArrowUpToLine,
  ExternalLink,
  ImagePlus,
  Minus,
  Plus,
  RotateCcw,
  RotateCw,
  Trash2,
  Undo2,
} from "lucide-react";
import { useLocation } from "wouter";
import { Logo } from "@/components/Logo";
import { archiveLink, fetchArchive, prepareArchive } from "@/components/binder/archive";
import { BinderEngine, type EngineState, type Mode, type ScrapOp } from "@/components/binder/engine";
import { fileToUpload, loadImage, loadUploads, saveUploads, type Upload } from "@/components/binder/model";
import { CATEGORIES, listDefs, registerDef, thumbnail, uploadDef, type Category } from "@/components/binder/scraps";

const ICON = { className: "w-4 h-4", strokeWidth: 1.5 } as const;

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground focus-visible:ring-offset-2 focus-visible:ring-offset-background";

function hintFor(s: EngineState | null): string {
  if (!s) return "opening the archive";
  if (s.fanned) return "drag or use the arrow keys to orbit — press fan to return";
  if (s.mode === "orbit") return "drag, pinch or use the arrow keys to rotate in 3D";
  if (s.closed) return "drag the cover to open — or press a tab";
  if (s.mode === "stick" && s.selectedId) return "drag to move it — arrow keys nudge, n picks the next, delete removes";
  if (s.mode === "stick") return "drag a scrap onto the page — drag empty space or shift + arrows to move the view";
  return "drag a page to turn it — tabs (or keys 1–5) jump to a section";
}

async function fontsReady() {
  const wanted = ["500 16px Inter", "600 16px Inter", "700 16px Inter", "700 16px 'Bricolage Grotesque'"];
  await Promise.race([
    Promise.all(wanted.map((f) => document.fonts.load(f).catch(() => undefined))),
    new Promise((r) => setTimeout(r, 1500)),
  ]);
}

function BarButton({
  children,
  onClick,
  pressed,
  label,
  disabled,
}: {
  children: ReactNode;
  onClick: () => void;
  pressed?: boolean;
  label?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={pressed}
      aria-label={label}
      title={label}
      disabled={disabled}
      className={`inline-flex shrink-0 whitespace-nowrap items-center justify-center gap-1.5 h-8 px-2 sm:px-3 text-xs font-medium tracking-[0.025em] transition-colors disabled:opacity-40 disabled:pointer-events-none ${FOCUS} ${
        pressed ? "bg-foreground text-background" : "text-foreground hover:bg-muted"
      }`}
    >
      {children}
    </button>
  );
}

function Bar({ children, label }: { children: ReactNode; label: string }) {
  return (
    <div role="toolbar" aria-label={label} className="flex items-stretch border border-border bg-background divide-x divide-border pointer-events-auto max-w-full overflow-x-auto">
      {children}
    </div>
  );
}

type Tab = "all" | Category;

function Tray({
  engine,
  uploads,
  onUpload,
  canUndo,
}: {
  engine: BinderEngine;
  uploads: Upload[];
  onUpload: (files: FileList) => void;
  canUndo: boolean;
}) {
  const [tab, setTab] = useState<Tab>("all");
  const ghost = useRef<HTMLImageElement | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const items = useMemo(() => {
    const defs = tab === "all" ? listDefs() : listDefs(tab);
    // Newest photos of the visitor's own first.
    return [...defs].sort((a, b) => Number(b.id.startsWith("upload")) - Number(a.id.startsWith("upload")));
    // uploads changes the registry, so the list depends on it too
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, uploads]);

  const startDrag = (e: React.PointerEvent<HTMLButtonElement>, id: string, src: string) => {
    if (e.button !== 0) return;
    const startX = e.clientX;
    const startY = e.clientY;
    let dragging = false;
    const move = (ev: PointerEvent) => {
      if (!dragging && Math.hypot(ev.clientX - startX, ev.clientY - startY) > 6) {
        dragging = true;
        const img = document.createElement("img");
        img.src = src;
        img.alt = "";
        img.style.cssText = "position:fixed;width:88px;height:88px;pointer-events:none;z-index:60;transform:translate(-50%,-50%) rotate(-3deg);opacity:0.9";
        document.body.appendChild(img);
        ghost.current = img;
      }
      if (ghost.current) {
        ghost.current.style.left = `${ev.clientX}px`;
        ghost.current.style.top = `${ev.clientY}px`;
      }
    };
    const up = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      ghost.current?.remove();
      ghost.current = null;
      if (dragging) engine.dropScrap(id, ev.clientX, ev.clientY);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  const tabs: { id: Tab; label: string }[] = [
    { id: "all", label: "all" },
    ...CATEGORIES.filter((c) => listDefs(c.id).length > 0),
  ];

  return (
    <div className="pointer-events-auto w-[min(56rem,calc(100vw-2rem))] border border-border bg-background">
      <div className="flex items-stretch border-b border-border divide-x divide-border overflow-x-auto" role="toolbar" aria-label="Scrap categories">
        {tabs.map((t) => (
          <BarButton key={t.id} pressed={tab === t.id} onClick={() => setTab(t.id)}>
            {t.label}
          </BarButton>
        ))}
        <span className="flex-1" />
        <label className="inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 h-8 px-2.5 sm:px-3 text-xs font-medium tracking-[0.025em] cursor-pointer hover:bg-muted has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-foreground has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-background">
          <ImagePlus {...ICON} />
          your photo
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            multiple
            className="sr-only"
            onChange={(e) => {
              if (e.target.files?.length) onUpload(e.target.files);
              e.target.value = "";
            }}
          />
        </label>
        <BarButton onClick={() => engine.undo()} disabled={!canUndo} label="Undo">
          <Undo2 {...ICON} />
          undo
        </BarButton>
        <BarButton onClick={() => engine.reset()} label="Reset the pages to how they started">
          reset
        </BarButton>
      </div>
      <ul className="flex gap-1 p-2 overflow-x-auto" aria-label="Scraps">
        {items.map((d) => {
          const src = thumbnail(d);
          return (
            <li key={d.id} className="shrink-0">
              <button
                type="button"
                className={`block w-14 h-14 p-1 hover:bg-muted cursor-grab active:cursor-grabbing touch-none ${FOCUS}`}
                onPointerDown={(e) => startDrag(e, d.id, src)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    engine.addToSpread(d.id);
                  }
                }}
                aria-label={`Add ${d.id.replace(/^(upload)-.*/, "your photo").replace(/-/g, " ")}`}
              >
                <img src={src} alt="" draggable={false} className="w-full h-full object-contain" />
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const OPS: { op: ScrapOp; label: string; icon: ReactNode }[] = [
  { op: "rotL", label: "rotate left", icon: <RotateCcw {...ICON} /> },
  { op: "rotR", label: "rotate right", icon: <RotateCw {...ICON} /> },
  { op: "smaller", label: "smaller", icon: <Minus {...ICON} /> },
  { op: "larger", label: "larger", icon: <Plus {...ICON} /> },
  { op: "forward", label: "forward", icon: <ArrowUpToLine {...ICON} /> },
  { op: "backward", label: "backward", icon: <ArrowDownToLine {...ICON} /> },
  { op: "remove", label: "remove", icon: <Trash2 {...ICON} /> },
];

const OP_NAMES: Record<ScrapOp, string> = {
  rotL: "Rotate left",
  rotR: "Rotate right",
  smaller: "Smaller",
  larger: "Larger",
  forward: "Bring forward",
  backward: "Send backward",
  remove: "Remove",
};

export default function Binder() {
  const reduce = useReducedMotion() ?? false;
  const hostRef = useRef<HTMLDivElement>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const [engine, setEngine] = useState<BinderEngine | null>(null);
  const [state, setState] = useState<EngineState | null>(null);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const previous = document.title;
    document.title = "Field Archive — 1Lab";
    return () => {
      document.title = previous;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let made: BinderEngine | null = null;
    (async () => {
      const [, archive] = await Promise.all([fontsReady(), fetchArchive()]);
      const layout = archive && archive.courses.length ? prepareArchive(archive) : undefined;
      if (!cancelled) {
        if (!archive) setNotice("A sample archive. Sign in and make a course, and your own notes, bookmarks and flashcards fill these pages.");
        else if (!archive.courses.length) setNotice("A sample archive. Make a course, and your notes, bookmarks and flashcards from it fill these pages.");
      }
      const saved = loadUploads();
      await Promise.all(
        saved.map(async (u) => {
          try {
            registerDef(uploadDef(u.id, await loadImage(u.url)));
          } catch {
            // A photo that no longer decodes is left out.
          }
        }),
      );
      if (cancelled || !hostRef.current) return;
      try {
        made = new BinderEngine(hostRef.current, { onState: setState, reduceMotion: reduce, layout });
      } catch {
        setFailed(true);
        return;
      }
      setUploads(saved);
      setEngine(made);
    })();
    return () => {
      cancelled = true;
      made?.dispose();
    };
    // The engine is made once; reduced motion is read at that moment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    engine?.setReduceMotion(reduce);
  }, [engine, reduce]);

  // Keep the binder centred in the space the bars leave.
  useLayoutEffect(() => {
    if (!engine) return;
    const measure = () => engine.setInsets(topRef.current?.offsetHeight ?? 0, bottomRef.current?.offsetHeight ?? 0);
    measure();
    const ro = new ResizeObserver(measure);
    if (topRef.current) ro.observe(topRef.current);
    if (bottomRef.current) ro.observe(bottomRef.current);
    return () => ro.disconnect();
  }, [engine]);

  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    if (!engine) return;
    const onKey = (e: KeyboardEvent) => {
      const state = stateRef.current;
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, [contenteditable]")) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        engine.undo();
        return;
      }
      if (t.closest("button") && (e.key === "Enter" || e.key === " ")) return;
      if (/^[1-5]$/.test(e.key)) {
        engine.goToSection(Number(e.key) - 1);
        return;
      }
      if (state?.selectedId) {
        const step = e.shiftKey ? 0.05 : 0.01;
        if (e.key === "Delete" || e.key === "Backspace") engine.scrapOp("remove");
        else if (e.key === "ArrowLeft") engine.moveSelected(-step, 0);
        else if (e.key === "ArrowRight") engine.moveSelected(step, 0);
        else if (e.key === "ArrowUp") engine.moveSelected(0, -step);
        else if (e.key === "ArrowDown") engine.moveSelected(0, step);
        else if (e.key === "n") engine.selectNext();
        else if (e.key === "Escape") engine.deselect();
        else if (e.key === "[") engine.scrapOp("rotL");
        else if (e.key === "]") engine.scrapOp("rotR");
        else return;
        e.preventDefault();
        return;
      }
      const VIEW_STEP = 40;
      if (e.shiftKey && e.key.startsWith("Arrow")) {
        const dx = e.key === "ArrowLeft" ? VIEW_STEP : e.key === "ArrowRight" ? -VIEW_STEP : 0;
        const dy = e.key === "ArrowUp" ? VIEW_STEP : e.key === "ArrowDown" ? -VIEW_STEP : 0;
        engine.panBy(dx, dy);
        e.preventDefault();
        return;
      }
      if (state?.mode === "orbit" || state?.fanned) {
        const a = 0.12;
        if (e.key === "ArrowLeft") engine.orbitBy(a, 0);
        else if (e.key === "ArrowRight") engine.orbitBy(-a, 0);
        else if (e.key === "ArrowUp") engine.orbitBy(0, a);
        else if (e.key === "ArrowDown") engine.orbitBy(0, -a);
        else return;
        e.preventDefault();
        return;
      }
      if (e.key === "ArrowRight") engine.next();
      else if (e.key === "ArrowLeft") engine.prev();
      else if (e.key === "n" && state?.mode === "stick") engine.selectNext();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [engine]);

  const onUpload = useCallback(
    async (files: FileList) => {
      if (!engine) return;
      const added: Upload[] = [];
      for (const file of Array.from(files)) {
        if (!file.type.startsWith("image/")) continue;
        try {
          const u = await fileToUpload(file);
          registerDef(uploadDef(u.id, await loadImage(u.url)));
          added.push(u);
        } catch {
          setNotice("That file could not be read as an image.");
        }
      }
      if (!added.length) return;
      const next = [...added, ...uploads];
      setUploads(next);
      if (!saveUploads(next)) setNotice("Added for now. This browser has no room left to keep the photo after you leave.");
      else setNotice(null);
      engine.setMode("stick");
      added.forEach((u) => engine.addToSpread(u.id));
    },
    [engine, uploads],
  );

  const [, navigate] = useLocation();
  const selectedKind = state?.selectedId ? engine?.store.find(state.selectedId)?.scrap.kind : undefined;
  const openHref = selectedKind ? archiveLink(selectedKind) : null;

  const mode = state?.mode ?? "turn";
  const showTray = !!engine && mode === "stick" && !state?.closed && !state?.fanned;
  const setMode = (m: Mode) => engine?.setMode(m);

  return (
    <div className="dark fixed inset-0 bg-background text-foreground overflow-hidden select-none">
      <div
        ref={hostRef}
        className="absolute inset-0"
        role="img"
        aria-label="A spiral-bound notebook of scrapbook pages. Use the bar below or the arrow keys to open it and turn pages."
      />

      <div ref={topRef} className="absolute top-0 inset-x-0 pointer-events-none">
        <header className="page-gutter flex items-center justify-between gap-4 h-16">
          <a href="/" className={`pointer-events-auto text-foreground ${FOCUS}`} aria-label="1Lab home">
            <Logo />
          </a>
          <p className="hidden sm:block absolute left-1/2 -translate-x-1/2 text-xs text-muted-foreground" aria-live="polite">
            {failed ? "This browser could not start WebGL, so the binder cannot be shown." : hintFor(state)}
          </p>
          <div className="flex items-center gap-4 text-xs text-muted-foreground">
            <span className="tabular-nums">
              {state && !state.closed ? `section ${String(state.section + 1).padStart(2, "0")}` : ""}
            </span>
            <a
              href="https://www.instagram.com/imtsh.search/"
              target="_blank"
              rel="noreferrer"
              className={`pointer-events-auto underline underline-offset-2 hover:text-foreground ${FOCUS}`}
            >
              after imtsh.search
            </a>
          </div>
        </header>
        <p className="sm:hidden text-center text-xs text-muted-foreground px-4 -mt-3 pb-2">{failed ? "This browser could not start WebGL." : hintFor(state)}</p>
        {notice && (
          <p role="status" className="text-center text-xs text-foreground px-4 pb-2">
            {notice}
          </p>
        )}
        {engine && state?.selectedId && (
          <div className="page-gutter flex justify-center">
            <Bar label="Selected scrap">
              {OPS.map((o) => (
                <BarButton key={o.op} onClick={() => engine.scrapOp(o.op)} label={OP_NAMES[o.op]}>
                  {o.icon}
                  <span className="hidden md:inline">{o.label}</span>
                </BarButton>
              ))}
              {openHref && (
                <BarButton onClick={() => navigate(openHref)} label="Open this in 1Lab">
                  <ExternalLink {...ICON} />
                  <span className="hidden md:inline">open</span>
                </BarButton>
              )}
            </Bar>
          </div>
        )}
      </div>

      <div ref={bottomRef} className="page-gutter absolute bottom-0 inset-x-0 flex flex-col items-center gap-2 pb-4 sm:pb-6 pointer-events-none">
        {showTray && engine && (
          <Tray engine={engine} uploads={uploads} onUpload={onUpload} canUndo={!!state?.canUndo} />
        )}
        {engine && (
          <Bar label="Binder">
            <BarButton pressed={mode === "turn" && !state?.fanned} onClick={() => setMode("turn")}>
              turn
            </BarButton>
            <BarButton pressed={mode === "stick" && !state?.fanned} onClick={() => setMode("stick")}>
              stick
            </BarButton>
            <BarButton pressed={mode === "orbit" && !state?.fanned} onClick={() => setMode("orbit")}>
              orbit
            </BarButton>
            <BarButton onClick={() => engine.zoomBy(1 / 1.2)} label="Zoom out">
              <Minus {...ICON} />
            </BarButton>
            <BarButton onClick={() => engine.zoomBy(1.2)} label="Zoom in">
              <Plus {...ICON} />
            </BarButton>
            <BarButton onClick={() => engine.front()} label="Face the binder straight on">
              front
            </BarButton>
            <BarButton pressed={!!state?.fanned} onClick={() => engine.toggleFan()}>
              fan
            </BarButton>
            <BarButton onClick={() => (state?.closed ? engine.open() : engine.close())}>{state?.closed ? "open" : "close"}</BarButton>
          </Bar>
        )}
      </div>
    </div>
  );
}
