/**
 * The XR interface: the same controls as the 2D page, drawn onto floating panels around the viewer.
 *
 *   front, 2.4 m       1. Date (calendar)
 *   right 60°, 2.2 m   2. Time + 3. Tickets (mostly outside the starting view)
 *   left 60°, 2.0 m    4. Extras, partly covered by a nearer floating notice card (1.3 m)
 *   front, low         Book visit + message (below the starting view; half visible)
 *
 * The view turns with the arrow keys (30° left/right, 20° up/down) or by dragging. A click becomes a
 * ray from the camera; the nearest panel it hits receives it at the hit's texture coordinate. There is
 * no DOM for the controls: the visible-controls list is computed from the scene graph (projection +
 * ray tests), see controls().
 */
import * as THREE from "three";
import {
  CONTROL_BY_ID, MONTH, TICKETS, TIMES, TOURS, controlState, initialState, isDisabled, press, typeText, type ControlDef, type FormState,
} from "./form.ts";
import { SAMPLE_GRID, type UiHook, type VisibleControl } from "./hooks.ts";

const PX_PER_M = 420;
const C = { bg: "#ffffff", ink: "#1f2328", muted: "#67707a", line: "#d8d4ca", accent: "#1d5c8c", disabled: "#efece5", dimInk: "#b0aba1", notice: "#fff5d6", noticeLine: "#e4cf8a" };

if (new URLSearchParams(location.search).has("agent")) document.body.classList.add("agent");

let state: FormState = initialState();

// ---------------- panel layout (panel pixel coordinates) ----------------

interface Rect { x: number; y: number; w: number; h: number }
interface PanelSpec {
  name: string; // shown as "by <name>" when it covers something
  title: string; // section title for the controls list
  w: number; h: number; // metres
  yaw: number; pitch: number; dist: number; y: number; // placement around the viewer (deg, deg, m, m)
  controls: { id: string; r: Rect }[];
  draw(g: CanvasRenderingContext2D, s: FormState): void;
}

const font = (px: number, bold = false) => `${bold ? "700 " : ""}${px}px system-ui, "Segoe UI", Roboto, Arial, sans-serif`;

function roundRect(g: CanvasRenderingContext2D, r: Rect, rad: number, fill: string, stroke?: string, lw = 2) {
  g.beginPath();
  g.roundRect(r.x, r.y, r.w, r.h, rad);
  g.fillStyle = fill;
  g.fill();
  if (stroke) {
    g.lineWidth = lw;
    g.strokeStyle = stroke;
    g.stroke();
  }
}
function text(g: CanvasRenderingContext2D, s: string, x: number, y: number, px: number, color = C.ink, bold = false, align: CanvasTextAlign = "left") {
  g.font = font(px, bold);
  g.fillStyle = color;
  g.textAlign = align;
  g.textBaseline = "middle";
  g.fillText(s, x, y);
}

function drawControl(g: CanvasRenderingContext2D, s: FormState, def: ControlDef, r: Rect) {
  const st = controlState(s, def.id);
  const sel = st === "selected" || st === "checked";
  const dis = isDisabled(s, def.id);
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  switch (def.kind) {
    case "day":
      roundRect(g, r, 7, sel ? C.accent : dis ? C.disabled : C.bg, sel ? C.accent : C.line);
      text(g, def.label, cx, cy, 20, sel ? "#fff" : dis ? C.dimInk : C.ink, false, "center");
      if (dis) {
        g.strokeStyle = C.dimInk;
        g.lineWidth = 1.5;
        g.beginPath();
        g.moveTo(cx - 10, cy);
        g.lineTo(cx + 10, cy);
        g.stroke();
      }
      break;
    case "time":
    case "tour": {
      roundRect(g, r, r.h / 2, sel ? C.accent : dis ? C.disabled : C.bg, sel ? C.accent : C.line);
      const label = def.kind === "time" && st === "sold out" ? `${def.label} sold out` : def.label;
      text(g, label, cx, cy, 19, sel ? "#fff" : dis ? C.dimInk : C.ink, false, "center");
      break;
    }
    case "minus":
    case "plus":
      roundRect(g, r, 7, C.bg, C.line);
      text(g, def.kind === "minus" ? "−" : "+", cx, cy + 1, 26, dis ? C.dimInk : C.ink, false, "center");
      break;
    case "checkbox":
      roundRect(g, r, 6, sel ? C.accent : C.bg, sel ? C.accent : C.muted, 3);
      if (sel) text(g, "✓", cx, cy + 1, 24, "#fff", true, "center");
      break;
    case "text": {
      roundRect(g, r, 7, C.bg, s.focused === "name" ? C.accent : C.muted, s.focused === "name" ? 3 : 2);
      const v = s.name || (s.focused ? "" : "Surname");
      text(g, v, r.x + 12, cy, 20, s.name ? C.ink : C.dimInk);
      if (s.focused === "name") {
        g.font = font(20);
        const w = s.name ? g.measureText(s.name).width : 0;
        g.fillStyle = C.ink;
        g.fillRect(r.x + 13 + w, cy - 12, 2, 24);
      }
      break;
    }
    case "button":
      roundRect(g, r, 9, C.accent);
      text(g, def.label, cx, cy, 22, "#fff", true, "center");
      break;
    case "close":
      roundRect(g, r, 7, "#fffbe9", "#c9b46b");
      text(g, "×", cx, cy, Math.round(r.h * 0.65), C.ink, false, "center");
      break;
  }
}

function panelFrame(g: CanvasRenderingContext2D, W: number, H: number) {
  g.clearRect(0, 0, W, H);
  roundRect(g, { x: 3, y: 3, w: W - 6, h: H - 6 }, 18, "rgba(255,255,255,0.96)", C.line, 3);
}

// Date panel
const dateControls: { id: string; r: Rect }[] = [];
{
  const x0 = 28, y0 = 168, cw = 86, ch = 46, gap = 6;
  for (let d = 1; d <= MONTH.days; d++) {
    const cell = MONTH.firstWeekday + d - 1;
    dateControls.push({ id: `day-${d}`, r: { x: x0 + (cell % 7) * (cw + gap), y: y0 + Math.floor(cell / 7) * (ch + gap), w: cw, h: ch } });
  }
}
const datePanel: PanelSpec = {
  name: "Date panel", title: "1. Date", w: 1.6, h: 1.05, yaw: 0, pitch: 0, dist: 2.4, y: 1.72,
  controls: dateControls,
  draw(g, s) {
    const W = this.w * PX_PER_M, H = this.h * PX_PER_M;
    panelFrame(g, W, H);
    text(g, "Harbourside Museum", 28, 36, 28, C.ink, true);
    text(g, "Book a timed visit. Closed on Mondays.", 28, 70, 19, C.muted);
    text(g, "1. Date", 28, 108, 22, C.ink, true);
    text(g, MONTH.name, 140, 108, 20, C.ink, true);
    ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].forEach((d, i) => text(g, d, 28 + i * 92 + 43, 146, 16, C.muted, false, "center"));
    for (const c of this.controls) drawControl(g, s, CONTROL_BY_ID.get(c.id)!, c.r);
  },
};

// Time + Tickets panel
const ttControls: { id: string; r: Rect }[] = [];
TIMES.forEach((t, i) => ttControls.push({ id: `time-${t.replace(":", "")}`, r: { x: 28 + (i % 3) * 160, y: 84 + Math.floor(i / 3) * 56, w: i === 4 ? 180 : 146, h: 44 } }));
TICKETS.forEach((t, i) => {
  const y = 276 + i * 62;
  ttControls.push({ id: `${t.id}-minus`, r: { x: 250, y, w: 48, h: 46 } }, { id: `${t.id}-plus`, r: { x: 360, y, w: 48, h: 46 } });
});
const ttPanel: PanelSpec = {
  name: "Time and tickets panel", title: "2. Time / 3. Tickets", w: 1.3, h: 1.1, yaw: -60, pitch: 0, dist: 2.2, y: 1.66,
  controls: ttControls,
  draw(g, s) {
    const W = this.w * PX_PER_M, H = this.h * PX_PER_M;
    panelFrame(g, W, H);
    text(g, "2. Time", 28, 44, 22, C.ink, true);
    text(g, "3. Tickets", 28, 236, 22, C.ink, true);
    TICKETS.forEach((t, i) => {
      text(g, t.label, 28, 299 + i * 62, 20);
      text(g, String(s[t.id]), 329, 299 + i * 62, 22, C.ink, true, "center");
    });
    for (const c of this.controls) drawControl(g, s, CONTROL_BY_ID.get(c.id)!, c.r);
  },
};

// Extras panel
const exControls: { id: string; r: Rect }[] = [];
TOURS.forEach((t, i) => exControls.push({ id: `tour-${t.id}`, r: { x: 28 + (i % 2) * 190, y: 110 + Math.floor(i / 2) * 56, w: 172, h: 44 } }));
exControls.push({ id: "wheelchair", r: { x: 28, y: 250, w: 36, h: 36 } }, { id: "name", r: { x: 28, y: 352, w: 330, h: 48 } });
const exPanel: PanelSpec = {
  name: "Extras panel", title: "4. Extras", w: 1.3, h: 1.05, yaw: 60, pitch: 0, dist: 2.0, y: 1.64,
  controls: exControls,
  draw(g, s) {
    const W = this.w * PX_PER_M, H = this.h * PX_PER_M;
    panelFrame(g, W, H);
    text(g, "4. Extras", 28, 44, 22, C.ink, true);
    text(g, "Guided tour", 28, 86, 18, C.muted);
    text(g, "Wheelchair access needed", 78, 268, 20);
    text(g, "Name for the booking", 28, 330, 18, C.muted);
    for (const c of this.controls) drawControl(g, s, CONTROL_BY_ID.get(c.id)!, c.r);
  },
};

// Submit panel (low, in front)
const subPanel: PanelSpec = {
  name: "Book panel", title: "Book", w: 1.2, h: 0.32, yaw: 0, pitch: 0, dist: 1.7, y: 0.72,
  controls: [{ id: "submit", r: { x: 24, y: 20, w: 190, h: 54 } }],
  draw(g, s) {
    const W = this.w * PX_PER_M, H = this.h * PX_PER_M;
    panelFrame(g, W, H);
    for (const c of this.controls) drawControl(g, s, CONTROL_BY_ID.get(c.id)!, c.r);
    if (s.message) {
      const words = s.message.text.split(" ");
      const lines: string[] = [""];
      g.font = font(17);
      for (const w of words) {
        const t = lines.at(-1) ? `${lines.at(-1)} ${w}` : w;
        if (g.measureText(t).width > W - 260) lines.push(w);
        else lines[lines.length - 1] = t;
      }
      lines.slice(0, 3).forEach((l, i) => text(g, l, 236, 30 + i * 24, 17, s.message!.kind === "ok" ? "#1e6b3a" : "#b3261e"));
    }
  },
};

// Notice card: nearer than the Extras panel, covering its lower-left part (wheelchair, part of the tours)
const noticePanel: PanelSpec = {
  name: "Notice card", title: "Notice", w: 0.44, h: 0.32, yaw: 68, pitch: 0, dist: 1.25, y: 1.45,
  controls: [{ id: "notice-close", r: { x: 136, y: 8, w: 38, h: 38 } }],
  draw(g, s) {
    const W = this.w * PX_PER_M, H = this.h * PX_PER_M;
    g.clearRect(0, 0, W, H);
    roundRect(g, { x: 3, y: 3, w: W - 6, h: H - 6 }, 12, C.notice, C.noticeLine, 3);
    ["Notice: the east", "gallery is closed for", "maintenance until", "20 January."].forEach((l, i) => text(g, l, 14, 60 + i * 21, 15));
    for (const c of this.controls) drawControl(g, s, CONTROL_BY_ID.get(c.id)!, c.r);
  },
};

const PANELS = [datePanel, ttPanel, exPanel, subPanel, noticePanel];

// ---------------- three.js scene ----------------

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color("#d9dde2");
scene.fog = new THREE.Fog("#d9dde2", 8, 22);
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.05, 60);
camera.position.set(0, 1.6, 0);
camera.rotation.order = "YXZ";

scene.add(new THREE.HemisphereLight("#ffffff", "#8a8f96", 1.6));
const sun = new THREE.DirectionalLight("#ffffff", 1.2);
sun.position.set(3, 6, 2);
scene.add(sun);

// room: floor, a few plinths with simple sculptures, wall arcs (context only, not clickable)
const floor = new THREE.Mesh(new THREE.PlaneGeometry(24, 24, 24, 24), new THREE.MeshStandardMaterial({ color: "#b9b2a6", roughness: 0.95 })); // subdivided: huge triangles reaching behind the camera get wrong depth in software rendering
floor.rotation.x = -Math.PI / 2;
floor.name = "floor";
scene.add(floor);
const grid = new THREE.PolarGridHelper(12, 16, 12, 64, "#a39c90", "#aaa398");
grid.position.y = 0.002;
scene.add(grid);
const wall = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 6, 64, 1, true), new THREE.MeshStandardMaterial({ color: "#e7e3dc", side: THREE.BackSide, roughness: 1 }));
wall.position.y = 3;
wall.name = "wall";
scene.add(wall);
for (const [deg, r, h] of [[30, 4.5, 1.0], [-28, 5, 0.9], [150, 4, 1.1], [-140, 4.5, 0.8], [100, 6, 1.0]] as const) {
  const a = THREE.MathUtils.degToRad(deg);
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.6, h, 0.6), new THREE.MeshStandardMaterial({ color: "#f3f1ec" }));
  plinth.position.set(-Math.sin(a) * r, h / 2, -Math.cos(a) * r);
  scene.add(plinth);
  const bust = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22, 1), new THREE.MeshStandardMaterial({ color: "#9aa3ab", flatShading: true }));
  bust.position.set(plinth.position.x, h + 0.25, plinth.position.z);
  scene.add(bust);
}

interface PanelObj { spec: PanelSpec; mesh: THREE.Mesh; canvas: HTMLCanvasElement; tex: THREE.CanvasTexture }
const panelObjs: PanelObj[] = PANELS.map((spec) => {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(spec.w * PX_PER_M);
  canvas.height = Math.round(spec.h * PX_PER_M);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(spec.w, spec.h), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
  const a = THREE.MathUtils.degToRad(spec.yaw);
  mesh.position.set(-Math.sin(a) * spec.dist, spec.y, -Math.cos(a) * spec.dist);
  mesh.lookAt(camera.position.x, spec.y === subPanel.y ? camera.position.y : spec.y, camera.position.z);
  mesh.name = spec.name;
  mesh.userData.panel = spec;
  scene.add(mesh);
  return { spec, mesh, canvas, tex };
});
// the low panel faces the viewer's eyes (tilted up)
panelObjs.find((p) => p.spec === subPanel)!.mesh.lookAt(camera.position);

function redraw() {
  for (const p of panelObjs) {
    p.mesh.visible = p.spec !== noticePanel || state.noticeOpen;
    p.spec.draw(p.canvas.getContext("2d")!, state);
    p.tex.needsUpdate = true;
  }
}

// ---------------- view + input ----------------

const view = { yaw: 0, pitch: 0 }; // degrees; yaw > 0 turns left
function applyView() {
  camera.rotation.set(THREE.MathUtils.degToRad(view.pitch), THREE.MathUtils.degToRad(view.yaw), 0);
  camera.updateMatrixWorld();
}
applyView();

const ray = new THREE.Raycaster();
const pickables = () => panelObjs.filter((p) => p.mesh.visible).map((p) => p.mesh);

/** Nearest panel under a screen point and which control (if any) sits at that texture point. */
function pickAt(sx: number, sy: number): { panel: PanelSpec; control: string | null } | null {
  ray.setFromCamera(new THREE.Vector2((sx / innerWidth) * 2 - 1, -(sy / innerHeight) * 2 + 1), camera);
  const hit = ray.intersectObjects(pickables(), false)[0];
  if (!hit?.uv) return null;
  const spec = hit.object.userData.panel as PanelSpec;
  const px = hit.uv.x * spec.w * PX_PER_M, py = (1 - hit.uv.y) * spec.h * PX_PER_M;
  const c = spec.controls.find((k) => px >= k.r.x && px <= k.r.x + k.r.w && py >= k.r.y && py <= k.r.y + k.r.h);
  return { panel: spec, control: c?.id ?? null };
}

function clickAt(sx: number, sy: number) {
  const p = pickAt(sx, sy);
  hook.lastHit = p ? p.control ?? `${p.panel.name} background` : "empty space";
  if (p?.control) press(state, p.control);
  else state.focused = null;
  redraw();
}

let drag: { x: number; y: number; yaw: number; pitch: number; moved: boolean } | null = null;
renderer.domElement.addEventListener("pointerdown", (e) => {
  drag = { x: e.clientX, y: e.clientY, yaw: view.yaw, pitch: view.pitch, moved: false };
});
addEventListener("pointermove", (e) => {
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (Math.hypot(dx, dy) > 6) drag.moved = true;
  if (!drag.moved) return;
  view.yaw = drag.yaw + dx * 0.15;
  view.pitch = THREE.MathUtils.clamp(drag.pitch + dy * 0.15, -40, 40);
  applyView();
});
addEventListener("pointerup", (e) => {
  if (drag && !drag.moved) clickAt(e.clientX, e.clientY);
  drag = null;
});
addEventListener("keydown", (e) => {
  const turn = { ArrowLeft: [30, 0], ArrowRight: [-30, 0], ArrowUp: [0, 20], ArrowDown: [0, -20] }[e.key];
  if (turn) {
    view.yaw += turn[0];
    view.pitch = THREE.MathUtils.clamp(view.pitch + turn[1], -40, 40);
    applyView();
    e.preventDefault();
    return;
  }
  if (state.focused === "name" && (e.key.length === 1 || e.key === "Backspace")) {
    typeText(state, e.key);
    redraw();
    e.preventDefault();
  }
});
addEventListener("resize", () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
});

// ---------------- visible-controls list from the scene graph ----------------

function controls(): VisibleControl[] {
  camera.updateMatrixWorld();
  const out: VisibleControl[] = [];
  const fwd = new THREE.Vector3();
  camera.getWorldDirection(fwd);
  for (const p of panelObjs) {
    if (!p.mesh.visible) continue;
    for (const c of p.spec.controls) {
      const def = CONTROL_BY_ID.get(c.id)!;
      const base = { id: c.id, kind: def.kind, label: def.label, state: controlState(state, c.id), section: p.spec.title };
      const W = p.spec.w * PX_PER_M, H = p.spec.h * PX_PER_M;
      const samples = SAMPLE_GRID.map(([fx, fy]) => {
        const local = new THREE.Vector3(((c.r.x + fx * c.r.w) / W - 0.5) * p.spec.w, (0.5 - (c.r.y + fy * c.r.h) / H) * p.spec.h, 0);
        return p.mesh.localToWorld(local);
      });
      const onScreen = samples.map((w) => {
        const v = w.clone().project(camera);
        const inFront = w.clone().sub(camera.position).dot(fwd) > 0;
        return inFront && Math.abs(v.x) < 1 && Math.abs(v.y) < 1 ? [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight] as [number, number] : null;
      });
      if (onScreen.every((s) => !s)) {
        // which turn brings it closer: compare the angle to the control with the view direction
        const d = samples[0].clone().sub(camera.position);
        const yawTo = THREE.MathUtils.radToDeg(Math.atan2(-d.x, -d.z));
        let dy = yawTo - view.yaw;
        dy = ((dy + 540) % 360) - 180;
        const pitchTo = THREE.MathUtils.radToDeg(Math.atan2(d.y, Math.hypot(d.x, d.z)));
        const dp = pitchTo - view.pitch;
        out.push({ ...base, visibility: "off-screen", where: Math.abs(dy) >= Math.abs(dp) ? (dy > 0 ? "left" : "right") : dp > 0 ? "up" : "down" });
        continue;
      }
      let ok: [number, number] | null = null, okCount = 0, by: string | undefined;
      for (const s of onScreen) {
        if (!s) continue;
        const hit = pickAt(s[0], s[1]);
        if (hit && hit.panel === p.spec && hit.control === c.id) {
          okCount++;
          ok ??= [Math.round(s[0]), Math.round(s[1])];
        } else if (hit && hit.panel !== p.spec) by = hit.panel.name;
      }
      const vis = okCount === samples.length ? "visible" : okCount ? "partly hidden" : "hidden";
      out.push({ ...base, visibility: vis, point: ok ?? undefined, by: vis === "visible" ? undefined : by ?? "edge of the view" });
    }
  }
  return out;
}

// ---------------- loop + hook ----------------

redraw();
renderer.setAnimationLoop(() => renderer.render(scene, camera));

const hook: UiHook & { view: typeof view } = {
  kind: "xr",
  ready: true,
  lastHit: null,
  get state() {
    return state;
  },
  controls,
  reset() {
    state = initialState();
    view.yaw = 0;
    view.pitch = 0;
    applyView();
    hook.lastHit = null;
    redraw();
  },
  view,
};
window.__ui = hook;
