"use client";

import {
  BatteryCharging, Bookmark, Check, Clock, Headphones, Layers, Mic, MicOff, Moon, PanelsTopLeft, Play,
  Save, Send, ShieldCheck, Sun, SwitchCamera, User, Video, VideoOff, Wifi, X,
} from "lucide-react";
import {
  useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState,
  type CSSProperties, type MouseEvent, type ReactNode, type RefObject,
} from "react";
import { flushSync } from "react-dom";
import { AccessMark } from "@/components/AccessLogo";
import { Air, type Flight } from "./air";
import { highlight } from "./highlight";
import { Person } from "./Person";
import { problems, type Problem } from "./problems";
import { inkMask } from "./ink-mask";
import styles from "./LiveWorkspace.module.css";

const FLIGHTS: Record<string, Flight> = {
  bar: { x: 0, y: -16, z: 26, weight: 1.7, order: 0 },
  rail: { x: -20, y: -8, z: 44, weight: 1.1, order: 1 },
  statement: { x: -5, y: 2, z: 8, weight: 1.6, order: 2 },
  editor: { x: 16, y: -9, z: 30, weight: 1.8, order: 3 },
  camera: { x: -24, y: 9, z: 72, weight: 0.85, order: 4 },
  results: { x: 20, y: 17, z: 52, weight: 1.2, order: 5 },
  status: { x: 0, y: 38, z: 14, weight: 1.5, order: 6 },
};
const WIDTH = 1160;

type Phase = "idle" | "running" | "judging" | "passed" | "accepted" | "edited";
type Outcome = { phase: Phase; done: number };
const IDLE: Outcome = { phase: "idle", done: 0 };

/** Variables, subscripts, powers and strong text, as used in problems.ts. */
function Rich({ text }: { text: string }) {
  const parts: ReactNode[] = [];
  let from = 0;
  for (const match of text.matchAll(/\*\*(.+?)\*\*|\*(\w+)\*|(\d+)\^(\d+)\^/g)) {
    parts.push(text.slice(from, match.index));
    const [whole, strong, name, base, power] = match;
    const key = match.index;
    if (strong) parts.push(<strong key={key}>{strong}</strong>);
    else if (name) {
      const [letter, sub] = name.split("_");
      parts.push(<var key={key}>{letter}{sub && <sub>{sub}</sub>}</var>);
    } else parts.push(<span key={key}>{base}<sup>{power}</sup></span>);
    from = match.index + whole.length;
  }
  return <>{parts}{text.slice(from)}</>;
}

function Piece({ id, air, className, label, children }: {
  id: string;
  air: RefObject<Air | null>;
  className?: string;
  label: string;
  children: ReactNode;
}) {
  const element = useRef<HTMLDivElement>(null);
  const hold = (on: boolean) => {
    air.current?.hold(on ? id : null);
    const scene = element.current?.parentElement;
    if (!scene) return;
    if (on) scene.dataset.held = id;
    else delete scene.dataset.held;
  };
  return (
    <div
      ref={element}
      role="group"
      aria-label={label}
      data-piece={id}
      className={`${styles.piece} ${className ?? ""}`}
      onPointerEnter={() => hold(true)}
      onPointerLeave={() => hold(false)}
      onFocus={() => hold(true)}
      onBlur={() => hold(false)}
    >
      {children}
    </div>
  );
}

function Timer() {
  const [left, setLeft] = useState(2 * 3600 + 14 * 60 + 26);
  useEffect(() => {
    const id = setInterval(() => setLeft((value) => Math.max(0, value - 1)), 1000);
    return () => clearInterval(id);
  }, []);
  const two = (n: number) => String(Math.floor(n)).padStart(2, "0");
  return <span className={styles.digits}>{two(left / 3600)}:{two((left / 60) % 60)}:{two(left % 60)}</span>;
}

function Editor({ problem, value, onChange }: { problem: Problem; value: string; onChange: (value: string) => void }) {
  const lines = useMemo(() => highlight(value), [value]);
  const [row, setRow] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => { setRow(0); scroller.current?.scrollTo(0, 0); }, [problem]);
  const follow = (area: HTMLTextAreaElement) => setRow(area.value.slice(0, area.selectionStart).split("\n").length - 1);
  return (
    <div className={styles.code} ref={scroller}>
      <div className={styles.codeInner} key={problem.label}>
        <div aria-hidden="true" className={styles.lines}>
          {lines.map((tokens, index) => (
            <div key={index} data-active={index === row} style={{ "--i": index } as CSSProperties}>
              <i>{index + 1}</i>
              <span>{tokens.length ? tokens.map((token, k) => <b key={k} data-kind={token.kind}>{token.text}</b>) : " "}</span>
            </div>
          ))}
        </div>
        <textarea
          aria-label={`C++ solution for ${problem.title}`}
          value={value}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          wrap="off"
          rows={lines.length}
          onChange={(event) => { onChange(event.target.value); follow(event.target); }}
          onSelect={(event) => follow(event.currentTarget)}
        />
      </div>
    </div>
  );
}

export function LiveWorkspace() {
  const [active, setActive] = useState(1);
  const [tab, setTab] = useState<"statement" | "constraints">("statement");
  const [pane, setPane] = useState<"result" | "testcase" | "attempts">("result");
  const [testCase, setTestCase] = useState(0);
  const [accepted, setAccepted] = useState<Record<string, number>>({ A: 1, B: 1 });
  const [outcomes, setOutcomes] = useState<Record<string, Outcome>>({ B: { phase: "passed", done: 2 } });
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [marked, setMarked] = useState<Record<string, boolean>>({});
  const [standard, setStandard] = useState("C++17");
  const [camera, setCamera] = useState(true);
  const [mirrored, setMirrored] = useState(false);
  const [mic, setMic] = useState(false);
  const [dark, setDark] = useState(false);
  const [apart, setApart] = useState(false);
  const [dialog, setDialog] = useState<null | "help" | "finish">(null);

  const problem = problems[active];
  const source = drafts[problem.label] ?? problem.code;
  const outcome = outcomes[problem.label] ?? IDLE;
  const busy = outcome.phase === "running" || outcome.phase === "judging";
  const solved = Object.keys(accepted).length;

  const frame = useRef<HTMLDivElement>(null);
  const scene = useRef<HTMLDivElement>(null);
  const air = useRef<Air | null>(null);
  const eyes = useRef<SVGGElement>(null);
  const head = useRef<SVGGElement>(null);
  const bars = useRef<HTMLSpanElement>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const opener = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    const root = frame.current!;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const flight = new Air(scene.current!, still);
    air.current = flight;
    for (const node of scene.current!.querySelectorAll<HTMLElement>("[data-piece]"))
      flight.add(node.dataset.piece!, node, FLIGHTS[node.dataset.piece!]);
    let looking = "";
    flight.watch((x, y) => {
      // Redraw the face only when the gaze really moves.
      const gaze = `${(x * 12).toFixed(0)} ${(y * 8).toFixed(0)}`;
      if (gaze === looking) return;
      looking = gaze;
      eyes.current?.setAttribute("transform", `translate(${(x * 6).toFixed(1)} ${(y * 3.5).toFixed(1)})`);
      head.current?.setAttribute("transform", `translate(${(x * 5).toFixed(1)} ${(y * 3).toFixed(1)})`);
    });
    const fit = new ResizeObserver(([entry]) => {
      // The outer pieces drift past the window, so leave them room at the screen's edge.
      const width = Math.min(entry.contentRect.width, window.innerWidth - 124);
      root.style.setProperty("--fit", String(Math.min(1, width / WIDTH)));
    });
    fit.observe(root);
    const seen = new IntersectionObserver(([entry]) => flight.setVisible(entry.isIntersecting));
    seen.observe(root);
    const move = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      const box = root.getBoundingClientRect();
      const clamp = (n: number) => Math.max(-1, Math.min(1, n));
      flight.point(clamp(((event.clientX - box.left) / box.width) * 2 - 1), clamp(((event.clientY - box.top) / box.height) * 2 - 1));
    };
    window.addEventListener("pointermove", move, { passive: true });
    flight.start();
    // The page opens on the whole window, then it comes apart.
    const opening = setTimeout(() => setApart(!still), 900);
    // Added and decoded ahead of the first theme change, so the ink starts at once.
    const mask = inkMask();
    const sheet = document.createElement("style");
    sheet.textContent = `::view-transition-new(live-scene){mask-image:${mask}}`;
    document.head.append(sheet);
    const ink = new Image();
    ink.src = mask.slice(5, -2);
    void ink.decode().catch(() => undefined);
    const pending = timers.current;
    return () => {
      flight.stop();
      clearTimeout(opening);
      sheet.remove();
      fit.disconnect();
      seen.disconnect();
      window.removeEventListener("pointermove", move);
      pending.forEach(clearTimeout);
    };
  }, []);

  useEffect(() => { air.current?.setApart(apart); }, [apart]);

  const later = (ms: number, action: () => void) => { timers.current.push(setTimeout(action, ms)); };
  const update = (label: string, next: Outcome) => setOutcomes((all) => ({ ...all, [label]: next }));

  function choose(index: number) {
    if (index === active) return;
    setActive(index);
    setTestCase(0);
    setTab("statement");
    setPane("result");
    air.current?.ripple("rail", 0.35);
  }

  function run() {
    setPane("result");
    setTestCase(0);
    // Only the example solutions have known results. Never invent one for other code.
    if (source !== problem.code) return update(problem.label, { phase: "edited", done: 0 });
    const { label, samples } = problem;
    update(label, { phase: "running", done: 0 });
    samples.forEach((_, index) => later(650 + index * 420, () =>
      update(label, { phase: index === samples.length - 1 ? "passed" : "running", done: index + 1 })));
    later(650 + samples.length * 420, () => air.current?.ripple("results", 0.3));
  }

  function submit() {
    setPane("result");
    if (source !== problem.code) return update(problem.label, { phase: "edited", done: 0 });
    const { label, tests } = problem;
    update(label, { phase: "judging", done: 0 });
    const began = performance.now(), length = 1700;
    const tick = () => {
      const progress = Math.min(1, (performance.now() - began) / length);
      if (progress < 1) {
        update(label, { phase: "judging", done: Math.floor(progress * tests) });
        later(60, tick);
        return;
      }
      update(label, { phase: "accepted", done: tests });
      setAccepted((all) => ({ ...all, [label]: (all[label] ?? 0) + 1 }));
      air.current?.ripple("results", 1);
    };
    later(60, tick);
  }

  const toggleTheme = useCallback((event: MouseEvent<HTMLButtonElement>) => {
    const button = event.currentTarget.getBoundingClientRect();
    const node = scene.current!.parentElement!;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!document.startViewTransition || still) return setDark((value) => !value);
    air.current?.setPaused(true);
    document.documentElement.dataset.inkScene = "";
    const transition = document.startViewTransition(() => flushSync(() => setDark((value) => !value)));
    transition.ready.then(() => {
      const box = node.getBoundingClientRect();
      const x = button.left + button.width / 2 - box.left, y = button.top + button.height / 2 - box.top;
      const reach = Math.hypot(Math.max(x, box.width - x), Math.max(y, box.height - y)) * 3.4;
      const at = (size: number) => ({ maskSize: `${size}px ${size}px`, maskPosition: `${x - size / 2}px ${y - size / 2}px` });
      document.documentElement.animate([at(0), at(reach)], {
        duration: 1150, easing: "cubic-bezier(.3,.1,.25,1)", fill: "both",
        pseudoElement: "::view-transition-new(live-scene)",
      });
    }).catch(() => undefined);
    transition.finished.finally(() => {
      delete document.documentElement.dataset.inkScene;
      air.current?.setPaused(false);
    });
  }, []);

  function open(kind: "help" | "finish", event: MouseEvent<HTMLButtonElement>) {
    opener.current = event.currentTarget;
    setDialog(kind);
    air.current?.ripple("bar", 0.5);
  }
  const close = useCallback(() => {
    setDialog(null);
    opener.current?.focus();
  }, []);
  useEffect(() => {
    if (!dialog) return;
    const escape = (event: KeyboardEvent) => event.key === "Escape" && close();
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [close, dialog]);

  // A drawn level, not a recording: this page never asks for a real microphone.
  useEffect(() => {
    if (!mic) return;
    let id = 0;
    const draw = (now: number) => {
      const speaking = Math.max(0, Math.sin(now / 900) + 0.35);
      [...(bars.current?.children ?? [])].forEach((bar, i) => {
        const level = 0.18 + speaking * 0.6 * Math.abs(Math.sin(now / (110 + i * 23) + i));
        (bar as HTMLElement).style.transform = `scaleY(${level.toFixed(3)})`;
      });
      id = requestAnimationFrame(draw);
    };
    id = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(id);
  }, [mic]);

  const sample = problem.samples[testCase];
  const attempts = accepted[problem.label] ?? 0;
  return (
    <div className={styles.frame} ref={frame} data-theme={dark ? "dark" : "light"} data-live-workspace role="group" aria-label="Working demo of the candidate workspace">
      <div className={styles.stage}>
        <div className={styles.scene} ref={scene} data-apart={apart}>
          <Piece id="bar" air={air} label="Round" className={styles.bar}>
            <AccessMark className={styles.mark} />
            <strong>Autumn Systems Round</strong>
            <span className={styles.clock}><Clock size={15} aria-hidden="true" /><Timer /><span className={styles.unit}>remaining</span></span>
            <span className={styles.battery}><BatteryCharging size={15} aria-hidden="true" />80%</span>
            <button type="button" className={styles.icon} onClick={toggleTheme} aria-label={dark ? "Use light theme" : "Use dark theme"}>
              {dark ? <Moon size={16} /> : <Sun size={16} />}
            </button>
            <button type="button" className={styles.icon} onClick={(event) => open("help", event)} aria-label="Help chat"><Headphones size={16} /></button>
            <button type="button" className={styles.soft} onClick={(event) => open("finish", event)}>Finish contest</button>
          </Piece>

          <Piece id="rail" air={air} label="Questions" className={styles.rail}>
            <header><span className={styles.h3}>Questions</span><p>{solved} of {problems.length} accepted</p></header>
            <ul>
              {problems.map((item, index) => (
                <li key={item.label}>
                  <button type="button" aria-current={index === active ? "true" : undefined} data-accepted={item.label in accepted} onClick={() => choose(index)}>
                    <span>{item.label in accepted && index !== active ? <Check size={14} aria-hidden="true" /> : item.label}</span>
                    {item.title}
                  </button>
                </li>
              ))}
            </ul>
          </Piece>

          <Piece id="camera" air={air} label="Camera and microphone" className={styles.camera}>
            <div className={styles.view} data-on={camera} data-mirrored={mirrored}>
              <Person eyes={eyes} head={head} className={styles.person} />
              <div className={styles.shutter}><VideoOff size={22} aria-hidden="true" /><p>Camera off</p></div>
            </div>
            <div className={styles.devices}>
              <button type="button" aria-pressed={camera} aria-label="Camera" onClick={() => setCamera(!camera)}>{camera ? <Video size={15} /> : <VideoOff size={15} />}</button>
              <button type="button" aria-label="Flip camera view" disabled={!camera} onClick={() => setMirrored(!mirrored)}><SwitchCamera size={15} /></button>
              <button type="button" aria-pressed={mic} aria-label="Microphone" onClick={() => setMic(!mic)}>{mic ? <Mic size={15} /> : <MicOff size={15} />}</button>
            </div>
            <p className={styles.live} data-on={camera}><i />{camera ? "Camera active" : "Camera off"}</p>
            <span className={styles.level} ref={bars} data-on={mic} aria-hidden="true"><i /><i /><i /><i /><i /></span>
          </Piece>

          <Piece id="statement" air={air} label={`Problem ${problem.label}`} className={styles.statement}>
            <header><span className={styles.h3}>Problem {problem.label}</span><p>{active + 1} of {problems.length}</p></header>
            <div className={styles.scroll} key={problem.label}>
              <div className={styles.title}>
                <span className={styles.h4}>{problem.title}</span>
                <button type="button" className={styles.icon} aria-pressed={!!marked[problem.label]} aria-label="Bookmark this problem"
                  onClick={() => setMarked((all) => ({ ...all, [problem.label]: !all[problem.label] }))}>
                  <Bookmark size={16} fill={marked[problem.label] ? "currentColor" : "none"} />
                </button>
              </div>
              <dl className={styles.limits}>
                <div><dt>Points</dt><dd>{problem.points}</dd></div>
                <div><dt>Time limit</dt><dd>{problem.seconds} s</dd></div>
                <div><dt>Memory limit</dt><dd>{problem.memory} MB</dd></div>
              </dl>
              <div className={styles.tabs} role="tablist" aria-label="Problem text" data-second={tab === "constraints"}>
                {(["statement", "constraints"] as const).map((name) => (
                  <button key={name} type="button" role="tab" aria-selected={tab === name} onClick={() => setTab(name)}>{name === "statement" ? "Statement" : "Constraints"}</button>
                ))}
              </div>
              <div className={styles.text} key={tab}>
                {tab === "statement"
                  ? (
                    <>
                      {problem.statement.map((block) => <div key={block.text}>{block.heading && <span className={styles.h5}>{block.heading}</span>}<p><Rich text={block.text} /></p></div>)}
                      {/* Problems with a note already explain their example. */}
                      {!problem.statement.some((block) => block.heading === "Note") && (
                        <>
                          <span className={styles.h5}>Example</span>
                          <div className={styles.example}><pre>{problem.samples[0].input}</pre><pre>{problem.samples[0].output}</pre></div>
                        </>
                      )}
                    </>
                  )
                  : <ul>{problem.constraints.map((line) => <li key={line}><Rich text={line} /></li>)}</ul>}
              </div>
            </div>
          </Piece>

          <Piece id="editor" air={air} label="Editor" className={styles.editor}>
            <header>
              <label>Language <select value={standard} onChange={(event) => setStandard(event.target.value)}>
                {["C++17", "C++20", "C++23"].map((name) => <option key={name} value={name}>{name} (GCC 13)</option>)}
              </select></label>
              <button type="button" className={styles.soft} disabled={source === problem.code}
                onClick={() => { setDrafts((all) => ({ ...all, [problem.label]: problem.code })); update(problem.label, IDLE); }}>Reset code</button>
              <button type="button" className={styles.soft} disabled={busy} onClick={run}><Play size={14} aria-hidden="true" />Run</button>
              <button type="button" className={styles.strong} disabled={busy} onClick={submit}><Send size={14} aria-hidden="true" />{outcome.phase === "judging" ? "Judging" : "Submit"}</button>
            </header>
            <Editor problem={problem} value={source} onChange={(value) => setDrafts((all) => ({ ...all, [problem.label]: value }))} />
          </Piece>

          <Piece id="results" air={air} label="Test results" className={styles.results}>
            <header><span className={styles.h3}>Test Results</span><span className={styles.count}>{attempts} {attempts === 1 ? "attempt" : "attempts"}</span></header>
            <div className={styles.tabs} role="tablist" aria-label="Results">
              {(["result", "testcase", "attempts"] as const).map((name) => (
                <button key={name} type="button" role="tab" aria-selected={pane === name} onClick={() => setPane(name)}>
                  {name === "result" ? "Test Result" : name === "testcase" ? "Testcase" : "Attempts"}
                </button>
              ))}
            </div>
            <div className={styles.outcome} aria-live="polite" key={`${problem.label}-${pane}`}>
              {pane === "result" && outcome.phase === "idle" && <p className={styles.quiet}>Press Run to try the samples, or Submit to send this code to the judge.</p>}
              {pane === "result" && outcome.phase === "edited" && <p className={styles.quiet}>You changed the code. This demo has no judge behind it, so it only shows results for the example solution. Reset code to see a run.</p>}
              {pane === "result" && outcome.phase === "judging" && (
                <div className={styles.judging}><p>Judging test {Math.min(outcome.done + 1, problem.tests)} of {problem.tests}</p><i style={{ transform: `scaleX(${outcome.done / problem.tests})` }} /></div>
              )}
              {pane === "result" && outcome.phase === "accepted" && (
                <p className={styles.verdict}><strong>Accepted</strong><b>{problem.points} points</b><span>Runtime: {problem.runtime} ms</span><span>Memory: {problem.used} MB</span><span>{problem.tests}/{problem.tests} passed</span></p>
              )}
              {pane === "result" && (outcome.phase === "running" || outcome.phase === "passed") && (
                <>
                  <p className={styles.verdict}>{outcome.phase === "running" ? <strong data-wait>Running</strong> : <strong>Accepted</strong>}<span>{outcome.done}/{problem.samples.length} passed</span></p>
                  <Cases problem={problem} done={outcome.done} chosen={testCase} choose={setTestCase} />
                </>
              )}
              {pane === "testcase" && (
                <>
                  <Cases problem={problem} done={-1} chosen={testCase} choose={setTestCase} />
                  <div className={styles.io}><div><span className={styles.h5}>Input</span><pre>{sample.input}</pre></div><div><span className={styles.h5}>Expected output</span><pre>{sample.output}</pre></div></div>
                </>
              )}
              {pane === "attempts" && (attempts === 0
                ? <p className={styles.quiet}>No attempts yet.</p>
                : <ul className={styles.attempts}>{Array.from({ length: attempts }, (_, i) => attempts - i).map((n) => <li key={n}><em>AC</em>Attempt #{n}<span>{standard}</span><span>{problem.runtime} ms</span></li>)}</ul>)}
            </div>
          </Piece>

          <Piece id="status" air={air} label="Session status" className={styles.status}>
            <span><ShieldCheck size={14} aria-hidden="true" />Secure</span>
            <span data-off={!camera}><User size={14} aria-hidden="true" />{camera ? "Camera on" : "Camera off"}</span>
            <span><Wifi size={14} aria-hidden="true" />Connected</span>
            <span><Save size={14} aria-hidden="true" />Draft: Saved on this device</span>
            <span className={styles.summary}>Q{active + 1}/{problems.length} · {solved} accepted · {problems.length - solved} remaining</span>
          </Piece>

          {dialog && (
            <div className={styles.veil} onClick={close}>
              <div role="dialog" aria-modal="true" aria-labelledby="live-dialog" className={styles.dialog} onClick={(event) => event.stopPropagation()}>
                <button type="button" autoFocus className={styles.icon} aria-label="Close" onClick={close}><X size={16} /></button>
                {dialog === "help" ? (
                  <>
                    <span id="live-dialog" className={styles.h3}>Talk to your organizer</span>
                    <p className={styles.said}>Does a compiler warning count against my score?</p>
                    <p className={styles.reply}>No. Only the verdict and the points for each subtask count.</p>
                    <p className={styles.quiet}>In a real round, staff answer here and the candidate never leaves the exam.</p>
                  </>
                ) : (
                  <>
                    <span id="live-dialog" className={styles.h3}>Review before finishing</span>
                    <p className={styles.quiet}>{solved} of {problems.length} questions have a submission.</p>
                    <ul>{problems.map((item, index) => (
                      <li key={item.label}><span>{item.label}. {item.title}<small>{item.label in accepted ? "Accepted attempt recorded" : "No submitted attempt"}</small></span>
                        <button type="button" className={styles.soft} onClick={() => { close(); choose(index); }}>Review</button></li>
                    ))}</ul>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
      <div className={styles.controls}>
        <button type="button" aria-pressed={!apart} onClick={() => setApart(!apart)}>
          {apart ? <PanelsTopLeft size={16} aria-hidden="true" /> : <Layers size={16} aria-hidden="true" />}
          {apart ? "Put it together" : "Let it float"}
        </button>
        <p>A working demo with example results. Try the problems, Run and Submit. It never uses your camera or microphone.</p>
      </div>
    </div>
  );
}

/** `done` is how many samples have passed, or -1 when results are not shown. */
function Cases({ problem, done, chosen, choose }: { problem: Problem; done: number; chosen: number; choose: (index: number) => void }) {
  return (
    <div className={styles.cases}>
      {problem.samples.map((_, index) => (
        <button key={index} type="button" aria-pressed={index === chosen} data-state={done < 0 ? "plain" : index < done ? "passed" : "waiting"} onClick={() => choose(index)}>
          {done >= 0 && (index < done ? <Check size={14} aria-hidden="true" /> : <i />)}Case {index + 1}
        </button>
      ))}
    </div>
  );
}
