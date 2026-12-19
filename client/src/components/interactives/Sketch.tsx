import { useEffect, useMemo, useRef, useState } from "react";
import type { Sketch } from "@shared/interactives";
import { Frame } from "./parts";

// A small program written for this lesson, run in a sandbox: its own origin (no cookies, no access
// to the page), no network, no forms or pop-ups. If it throws, it is hidden rather than shown broken.

const THEME_VARS = ["background", "foreground", "card", "muted", "muted-foreground", "border"];

function srcdoc(code: string, theme: Record<string, string>): string {
  const vars = Object.entries(theme).map(([k, v]) => `--${k}:${v};`).join("");
  return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:">
<style>:root{${vars}}html,body{margin:0;background:var(--card);color:var(--foreground);font:14px/1.5 Inter,system-ui,sans-serif}
button,input,select{font:inherit}*{box-sizing:border-box}</style>
<script>
(function(){
  var send=function(m){parent.postMessage(Object.assign({oneLabSketch:true},m),"*")};
  addEventListener("error",function(e){send({error:String(e.message||"error")})});
  addEventListener("unhandledrejection",function(e){send({error:String(e.reason)})});
  var report=function(){send({height:Math.ceil(document.body.getBoundingClientRect().height)+4})};
  addEventListener("load",function(){report();new ResizeObserver(report).observe(document.body);send({ready:true})});
})();
</script></head><body>${code}</body></html>`;
}

export function SketchWidget({ spec }: { spec: Sketch }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(360);
  const [broken, setBroken] = useState(false);
  const theme = useMemo(() => {
    const style = getComputedStyle(document.documentElement);
    return Object.fromEntries(THEME_VARS.map((k) => [k, style.getPropertyValue(`--color-${k}`).trim()]));
  }, []);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow || !e.data?.oneLabSketch) return;
      if (e.data.error) setBroken(true);
      if (typeof e.data.height === "number") setHeight(Math.min(720, Math.max(200, e.data.height)));
    };
    addEventListener("message", onMessage);
    return () => removeEventListener("message", onMessage);
  }, []);

  if (broken) return null;
  return (
    <Frame title={spec.title} prompt={spec.prompt} note="An illustration written and reviewed for this lesson. Simplified, and not to scale." testId="interactive-sketch">
      <iframe
        ref={frame}
        title={spec.title}
        sandbox="allow-scripts"
        srcDoc={srcdoc(spec.code, theme)}
        className="block w-full border-0"
        style={{ height }}
        loading="lazy"
      />
    </Frame>
  );
}
