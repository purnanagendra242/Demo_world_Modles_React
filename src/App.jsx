import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createWorld } from "./world/worldClient";
import "./App.css";
const STAGE = {
  READY: "READY",
  NORMAL: "NORMAL_APPROACH",
  ISSUE: "LANDING_ISSUE",
  CORRECTING: "CORRECTING",
  STABILIZED: "STABILIZED",
  TOUCHDOWN: "TOUCHDOWN",
  SUCCESS: "SUCCESS",
  UNSTABLE: "UNSTABLE",
  GO_AROUND: "GO_AROUND",
  REROUTED: "REROUTED_APPROACH",
};
const prompts = {
  normal:
    "First-person aircraft cockpit view during final approach to a modern airport runway. The aircraft is descending toward the runway during daytime with realistic aviation scenery, runway markings, surrounding terrain and natural atmospheric lighting. Maintain a stable forward cockpit perspective suitable for interactive flight simulation.",
  issue:
    "First-person aircraft cockpit view on final approach. A commercial aircraft is stopped on the active runway ahead, creating a runway-incursion hazard. Maintain realistic airport lighting and a clear obstacle ahead.",
  correcting:
    "Aircraft correcting for crosswind and returning toward runway centerline. Stable final approach.",
};
function describeLingbotStartError(error) {
  const detail = error instanceof Error ? error.message : String(error || "");
  if (detail.includes("quota_exceeded") || detail.includes("concurrent_sessions"))
    return "LINGBOT SESSION LIMIT REACHED — RETRY AFTER A SESSION CLOSES";
  if (
    detail.includes("no available capacity") ||
    detail.includes("no available servers")
  )
    return "LINGBOT CAPACITY UNAVAILABLE — DEMO MODE REMAINS AVAILABLE";
  return detail
    ? `LINGBOT START FAILED — ${detail.slice(0, 90)}`
    : "LINGBOT START FAILED — DEMO MODE REMAINS AVAILABLE";
}
function Meter({ label, value, unit, tone = "green" }) {
  return (
    <div className={`meter ${tone}`}>
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{unit}</small>
    </div>
  );
}
export default function App() {
  const [stage, setStage] = useState(STAGE.READY),
    [offset, setOffset] = useState(0),
    [distance, setDistance] = useState(100),
    [worldState, setWorldState] = useState({ mode: "standby" }),
    [starting, setStarting] = useState(false),
    [hud, setHud] = useState({ heading: 270, pitch: 0 }),
    [verticalSpeed, setVerticalSpeed] = useState(-700);
  const world = useRef(null),
    worldPending = useRef(null),
    videoRef = useRef(null),
    stageRef = useRef(stage),
    goAroundTimer = useRef(null),
    touchdownTimer = useRef(null),
    flightRun = useRef(0),
    connectionRun = useRef(0),
    startInProgress = useRef(false),
    mounted = useRef(true);
  useEffect(() => {
    stageRef.current = stage;
  }, [stage]);
  const clearGoAroundTimer = useCallback(() => {
    if (goAroundTimer.current) {
      window.clearTimeout(goAroundTimer.current);
      goAroundTimer.current = null;
    }
  }, []);
  const clearTouchdownTimer = useCallback(() => {
    if (touchdownTimer.current) {
      window.clearTimeout(touchdownTimer.current);
      touchdownTimer.current = null;
    }
  }, []);
  const sendWorldCommand = useCallback((command) => {
    try {
      void Promise.resolve(command?.()).catch(() => {});
    } catch {
      // Local controls stay responsive even when the optional live world is unavailable.
    }
  }, []);
  const ensureWorld = useCallback(() => {
    if (world.current) return Promise.resolve(world.current);
    if (worldPending.current) return worldPending.current;
    const requestedConnection = connectionRun.current;
    setWorldState({ mode: "loading" });
    let pending;
    pending = createWorld({
      video: videoRef.current,
      onState: (next) => {
        if (
          mounted.current &&
          requestedConnection === connectionRun.current
        )
          setWorldState(next);
      },
    })
      .then((client) => {
        if (
          !mounted.current ||
          requestedConnection !== connectionRun.current
        ) {
          void client?.disconnect?.();
          return null;
        }
        if (client?.available !== false) world.current = client;
        return client;
      })
      .catch(() => {
        if (
          mounted.current &&
          requestedConnection === connectionRun.current
        )
          setWorldState({
            mode: "error",
            message: "LINGBOT CONNECTION FAILED — DEMO MODE REMAINS AVAILABLE",
          });
        return null;
      })
      .finally(() => {
        if (worldPending.current === pending) worldPending.current = null;
      });
    worldPending.current = pending;
    return pending;
  }, []);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      connectionRun.current += 1;
      clearGoAroundTimer();
      clearTouchdownTimer();
      world.current?.disconnect?.();
      world.current = null;
      worldPending.current = null;
    };
  }, [clearGoAroundTimer, clearTouchdownTimer]);
  const start = useCallback(() => {
    if (startInProgress.current) return;
    clearGoAroundTimer();
    clearTouchdownTimer();
    const run = ++flightRun.current;
    startInProgress.current = true;
    setStage(STAGE.NORMAL);
    setOffset(0);
    setDistance(100);
    setHud({ heading: 270, pitch: 0 });
    setVerticalSpeed(-700);
    setStarting(true);
    void (async () => {
      try {
        const client = await ensureWorld();
        if (!client || run !== flightRun.current) return;
        await client?.start(prompts.normal);
      } catch (error) {
        if (run === flightRun.current)
          setWorldState((current) =>
            current.mode === "error" && current.message
              ? current
              : { mode: "error", message: describeLingbotStartError(error) },
          );
      } finally {
        if (run === flightRun.current) {
          startInProgress.current = false;
          setStarting(false);
        }
      }
    })();
  }, [clearGoAroundTimer, clearTouchdownTimer, ensureWorld]);
  const issue = useCallback(() => {
    setStage(STAGE.ISSUE);
    setDistance(68);
    sendWorldCommand(() => world.current?.setPrompt(prompts.issue));
  }, [sendWorldCommand]);
  const goAround = useCallback(() => {
    clearGoAroundTimer();
    const run = flightRun.current;
    setStage(STAGE.GO_AROUND);
    setDistance(100);
    setOffset(0);
    setHud((h) => ({ ...h, pitch: 10, heading: 315 }));
    setVerticalSpeed(1800);
    sendWorldCommand(() =>
      world.current?.setPrompt(
        "Aircraft executing a safe go-around, climbing away from the runway in clear daytime weather.",
      ),
    );
    goAroundTimer.current = window.setTimeout(() => {
      goAroundTimer.current = null;
      if (run !== flightRun.current) return;
      setStage(STAGE.REROUTED);
      setDistance(72);
      setHud((h) => ({ ...h, pitch: 1, heading: 270 }));
      setVerticalSpeed(-700);
      sendWorldCommand(() =>
        world.current?.setPrompt(
          "Aircraft returning for a stabilized final approach. The runway is now clear, runway centerline visible, clear daylight conditions.",
        ),
      );
    }, 2400);
  }, [clearGoAroundTimer, sendWorldCommand]);
  const endLiveSession = useCallback(async () => {
    clearGoAroundTimer();
    clearTouchdownTimer();
    flightRun.current += 1;
    startInProgress.current = false;
    setStarting(false);
    connectionRun.current += 1;
    const client = world.current;
    world.current = null;
    worldPending.current = null;
    setStage(STAGE.READY);
    setOffset(0);
    setDistance(100);
    setHud({ heading: 270, pitch: 0 });
    setVerticalSpeed(-700);
    setWorldState({ mode: "complete", message: "LIVE SESSION CLOSED" });
    try {
      await client?.disconnect?.();
    } catch {
      // The local simulation remains usable after a failed remote disconnect.
    }
  }, [clearGoAroundTimer, clearTouchdownTimer]);
  const move = useCallback(
    (axis, value) => {
      const cur = stageRef.current;
      const canManuallyApproach = [STAGE.NORMAL, STAGE.REROUTED].includes(cur);
      const canManuallyAlign = [STAGE.NORMAL, STAGE.REROUTED].includes(cur);
      if (
        axis === "lateral" &&
        canManuallyAlign
      ) {
        setOffset((current) => Math.max(-48, Math.min(48, current + value)));
      }
      if (axis === "longitudinal" && canManuallyApproach) {
        setVerticalSpeed(value > 0 ? -700 : 500);
        setHud((h) => ({ ...h, pitch: value > 0 ? -3 : 3 }));
        setDistance((d) =>
          value > 0 ? Math.max(0, d - 12) : Math.min(100, d + 6),
        );
      }
      if ((axis === "lateral" && !canManuallyAlign) || (axis === "longitudinal" && !canManuallyApproach)) return;
      sendWorldCommand(() =>
        world.current?.move(axis, value > 0 ? "positive" : "negative"),
      );
    },
    [sendWorldCommand],
  );
  const look = useCallback(
    (axis, direction) => {
      if (
        ![
          STAGE.NORMAL,
          STAGE.ISSUE,
          STAGE.CORRECTING,
          STAGE.STABILIZED,
          STAGE.UNSTABLE,
          STAGE.REROUTED,
        ].includes(stageRef.current)
      )
        return;
      if (axis === "horizontal") {
        setHud((h) => ({
          ...h,
          heading: h.heading + (direction === "right" ? 2 : -2),
        }));
      } else {
        setHud((h) => ({
          ...h,
          pitch: h.pitch + (direction === "up" ? 1 : -1),
        }));
      }
      sendWorldCommand(() => world.current?.look(axis, direction));
    },
    [sendWorldCommand],
  );
  useEffect(() => {
    if (stage === STAGE.NORMAL && distance <= 52) {
      setStage(STAGE.ISSUE);
      setDistance(52);
      sendWorldCommand(() => world.current?.setPrompt(prompts.issue));
      return;
    }
    if (
      [STAGE.STABILIZED, STAGE.REROUTED].includes(stage) &&
      distance <= 5 &&
      !touchdownTimer.current
    ) {
      const run = flightRun.current;
      setStage(STAGE.TOUCHDOWN);
      touchdownTimer.current = window.setTimeout(() => {
        touchdownTimer.current = null;
        if (run === flightRun.current) setStage(STAGE.SUCCESS);
      }, 1500);
    }
  }, [distance, sendWorldCommand, stage]);
  useEffect(() => {
    const down = (e) => {
      const k = e.key.toLowerCase();
      let a;
      if (k === "w") a = () => move("longitudinal", 1);
      if (k === "s") a = () => move("longitudinal", -1);
      if (k === "a") a = () => move("lateral", -8);
      if (k === "d") a = () => move("lateral", 8);
      if (k === "r") a = start;
      if (e.key === "ArrowLeft") a = () => look("horizontal", "left");
      if (e.key === "ArrowRight") a = () => look("horizontal", "right");
      if (e.key === "ArrowUp") a = () => look("vertical", "up");
      if (e.key === "ArrowDown") a = () => look("vertical", "down");
      if (a) {
        e.preventDefault();
        a();
      }
    };
    window.addEventListener("keydown", down);
    return () => window.removeEventListener("keydown", down);
  }, [look, move, start]);
  const p = useMemo(() => {
    if (stage === STAGE.ISSUE)
      return {
        warning: "RUNWAY INCURSION",
        status: "OBSTACLE AHEAD — GO AROUND",
        align: "BLOCKED",
        tone: "red",
      };
    if (stage === STAGE.GO_AROUND)
      return {
        warning: "GO-AROUND EXECUTING",
        status: "CLIMBING / RE-ROUTING",
        align: "SAFE",
        tone: "amber",
      };
    if (stage === STAGE.REROUTED)
      return {
        warning: "RUNWAY CLEAR",
        status: "REROUTED APPROACH — CONTINUE",
        align: "CLEARED",
        tone: "green",
      };
    if (stage === STAGE.CORRECTING)
      return {
        warning: "ALIGNMENT RECOVERING",
        status: "CORRECTING",
        align: "RECOVERING",
        tone: "amber",
      };
    if (stage === STAGE.STABILIZED)
      return {
        warning: "APPROACH STABLE",
        status: "LANDING STABILIZED",
        align: "LOCKED",
        tone: "green",
      };
    if (stage === STAGE.UNSTABLE)
      return {
        warning: "UNSTABLE APPROACH",
        status: "GO-AROUND REQUIRED",
        align: "UNSAFE",
        tone: "red",
      };
    if (stage === STAGE.TOUCHDOWN)
      return {
        warning: "TOUCHDOWN",
        status: "ROLL OUT",
        align: "CONFIRMED",
        tone: "green",
      };
    if (stage === STAGE.SUCCESS)
      return {
        warning: "LANDING SUCCESSFUL",
        status: "RUNWAY VACATED",
        align: "SUCCESS",
        tone: "green",
      };
    return {
      warning: "SYSTEM NOMINAL",
      status: stage === STAGE.READY ? "AWAITING PILOT" : "NORMAL APPROACH",
      align: "ON CENTERLINE",
      tone: "green",
    };
  }, [stage]);
  const scenarioStep = {
    [STAGE.READY]: 0,
    [STAGE.NORMAL]: 1,
    [STAGE.ISSUE]: 2,
    [STAGE.GO_AROUND]: 3,
    [STAGE.REROUTED]: 4,
    [STAGE.TOUCHDOWN]: 5,
    [STAGE.SUCCESS]: 5,
  }[stage] ?? 0;
  const controlsLocked = [
    STAGE.READY,
    STAGE.GO_AROUND,
    STAGE.TOUCHDOWN,
    STAGE.SUCCESS,
  ].includes(stage);
  const canContinueApproach = [STAGE.NORMAL, STAGE.REROUTED].includes(stage);
  const thresholdNm = (distance * 0.03).toFixed(1);
  const approachProgress = 100 - distance;
  const worldMotion = {
    "--scene-transform": `translate3d(${-offset * 0.65}px, ${approachProgress * 1.05}px, 0) scale(${1 + approachProgress * 0.0028})`,
  };
  const aircraftTransform = `translate(${offset * 0.55}px, ${approachProgress * 1.25}px) rotate(${offset * 0.13}deg) scale(${0.58 + approachProgress * 0.0035})`;
  const controlMessage =
    stage === STAGE.GO_AROUND
      ? "AUTO GO-AROUND ACTIVE — TOGA CLIMB / REJOINING FINAL IN 3 SECONDS"
      : stage === STAGE.ISSUE
        ? "RUNWAY OCCUPIED — USE EXECUTE GO-AROUND"
        : stage === STAGE.REROUTED
          ? "RUNWAY CLEAR — PRESS W OR CONTINUE APPROACH"
          : stage === STAGE.NORMAL
            ? "FINAL APPROACH — CLICK W/S TO DESCEND OR HOLD"
            : "START THE FINAL APPROACH TO ARM FLIGHT CONTROLS";
  return (
    <main className={`sim stage-${stage.toLowerCase()}`}>
      <section className="world" style={worldMotion}>
        <div
          className={`mock-world ${worldState.mode === "streaming" ? "hidden" : ""}`}
        >
          <div className="sky" />
          <div className="mountains" />
          <div className="runway">
            {[1, 2, 3, 4, 5].map((i) => (
              <i key={i} />
            ))}
          </div>
          <div className="runway-lights" />
        </div>
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`world-video ${worldState.mode === "streaming" ? "active" : ""}`}
        />
        <div className="vignette" />
        <div className="windscreen-glass" />
        <div className="runway-glow" />
        <div className="scenario-rail" aria-label="Runway-incursion scenario progress">
          {[
            "BRIEF",
            "FINAL",
            "TRAFFIC",
            "GO-AROUND",
            "RE-CLEAR",
            "ROLLOUT",
          ].map((label, index) => (
            <div
              className={index === scenarioStep ? "active" : index < scenarioStep ? "complete" : ""}
              key={label}
            >
              <i>{index + 1}</i>
              <span>{label}</span>
            </div>
          ))}
        </div>
        {stage === STAGE.READY && (
          <div className="mission-card">
            <span>FLIGHT AI-271 · APPROACH BRIEF</span>
            <b>ILS RUNWAY 27</b>
            <small>ATC: CLEARED FOR FINAL · WIND 280° / 06KT · 2,500 FT</small>
          </div>
        )}
        {stage === STAGE.ISSUE && (
          <div
            className="runway-obstacle"
            aria-label="Aircraft obstruction on runway"
          >
            <img
              src="/runway-obstacle-aircraft.png"
              alt="Aircraft blocking the runway"
            />
            <span>⚠ RUNWAY TRAFFIC</span>
          </div>
        )}
        <header>
          <div>
            <p className="eyebrow">
              AI-GENERATED INTERACTIVE FLIGHT SIMULATION
            </p>
            <h1>
              LingBot World 2 <em>— Dynamic Landing Scenario</em>
            </h1>
          </div>
          <div className={`live ${worldState.mode}`}>
            <b>●</b>{" "}
            {worldState.mode === "streaming"
              ? "LIVE AI WORLD — STREAMING"
              : worldState.mode === "connected"
                ? "LIVE AI WORLD — READY"
                : worldState.mode === "standby"
                  ? "LIVE AI WORLD — STANDBY (CONNECTS ON BEGIN)"
                : worldState.mode === "loading"
                  ? "CONNECTING TO LIVE AI WORLD…"
                  : worldState.mode === "complete"
                    ? "LIVE SESSION COMPLETE — DISCONNECTED"
                    : worldState.mode === "error"
                      ? worldState.message
                      : "DEMO MODE — LINGBOT API NOT CONNECTED"}
          </div>
        </header>
        <div className="flight-path">
          <span>RWY 27</span>
          <div className="centerline" />
          <div
            className="aircraft"
            style={{ transform: aircraftTransform }}
          >
            <img src="/player-aircraft.png" alt="AI-271 aircraft marker" />
          </div>
        </div>
        <div className={`alert ${p.tone}`}>
          <span>MASTER CAUTION</span>
          <strong>{p.warning}</strong>
          <small>{p.status}</small>
        </div>
        <div className="flight-brief">
          <span>ILS 27</span>
          <b>
            {stage === STAGE.ISSUE
              ? "RUNWAY 27 OCCUPIED"
              : stage === STAGE.REROUTED
                ? "RUNWAY 27 CLEAR"
                : "WIND 06KT / 280°"}
          </b>
          <small>FLAPS 30&nbsp;&nbsp; GEAR DOWN&nbsp;&nbsp; A/P OFF</small>
        </div>
        <div className="callout" aria-live="polite">
          {stage === STAGE.TOUCHDOWN
            ? "FIFTY … FORTY … THIRTY"
            : stage === STAGE.STABILIZED
              ? "ONE THOUSAND — STABILIZED"
              : stage === STAGE.ISSUE
                ? "TRAFFIC — GO AROUND"
                : stage === STAGE.REROUTED
                  ? "RUNWAY CLEAR — CONTINUE"
                  : "LOCALIZER ALIVE"}
        </div>
        {[STAGE.TOUCHDOWN, STAGE.SUCCESS].includes(stage) && (
          <div className="outcome">
            <b>
              {stage === STAGE.TOUCHDOWN ? "TOUCHDOWN" : "LANDING SUCCESSFUL"}
            </b>
            <span>✦</span>
          </div>
        )}
        <div className="horizon">
          <div
            className="horizon-line"
            style={{ transform: `translateY(${hud.pitch * 4}px) rotate(${hud.pitch}deg)` }}
          />
          <span>⌁</span>
          <i>5</i>
          <i>10</i>
        </div>
        <div className="tape altitude">
          <b>ALT</b>
          <strong>
            {Math.max(0, Math.round(2500 - (100 - distance) * 22))}
          </strong>
          <small>FT</small>
        </div>
        <div className="tape speed">
          <b>IAS</b>
          <strong>{stage === STAGE.GO_AROUND ? 160 : 145}</strong>
          <small>KT</small>
        </div>
        <div className="bottom-hud">
          <Meter
            label="V/S"
            value={
              [STAGE.TOUCHDOWN, STAGE.SUCCESS].includes(stage)
                ? "0"
                : verticalSpeed > 0
                  ? `+${verticalSpeed}`
                  : verticalSpeed
            }
            unit="FPM"
            tone="amber"
          />
          <div className="heading">
            <small>MAG HDG</small>
            <b>{hud.heading.toString().padStart(3, "0")}°</b>
            <span>RWY 270</span>
          </div>
          <Meter
            label="ALIGN"
            value={`${Math.max(0, 100 - Math.abs(offset) * 2)}%`}
            unit={p.align}
            tone={p.tone}
          />
        </div>
        <div className="controls">
          <button className="primary" onClick={start} disabled={starting}>
            {starting
              ? "INITIALIZING FINAL…"
              : stage === STAGE.READY
                ? "BEGIN FINAL APPROACH"
                : "RESTART APPROACH"}
          </button>
          <button onClick={issue} disabled={stage !== STAGE.NORMAL}>
            SIMULATE RUNWAY INCURSION
          </button>
          <button
            onClick={goAround}
            disabled={!["LANDING_ISSUE", "UNSTABLE"].includes(stage)}
          >
            EXECUTE GO-AROUND
          </button>
          <button
            onClick={() => move("longitudinal", 1)}
            disabled={!canContinueApproach}
          >
            CONTINUE APPROACH
          </button>
          <button onClick={endLiveSession}>END LIVE SESSION</button>
          <button onClick={start} disabled={starting}>RESET</button>
        </div>
        <div
          className={`control-status ${stage === STAGE.GO_AROUND ? "active" : ""}`}
          aria-live="polite"
        >
          {controlMessage}
        </div>
        <div className="help control-deck" aria-label="Clickable flight controls">
          <b>FLIGHT CONTROLS — CLICK OR USE KEYS</b>
          <div className="control-keys">
            <button
              type="button"
              onClick={() => move("longitudinal", 1)}
              disabled={!canContinueApproach}
              aria-label="Continue approach"
            >
              <kbd>W</kbd><small>DESCEND</small>
            </button>
            <button
              type="button"
              onClick={() => move("longitudinal", -1)}
              disabled={!canContinueApproach}
              aria-label="Hold or climb"
            >
              <kbd>S</kbd><small>HOLD</small>
            </button>
            <button
              type="button"
              onClick={() => move("lateral", -8)}
              disabled={!canContinueApproach}
              aria-label="Align left"
            >
              <kbd>A</kbd><small>ALIGN L</small>
            </button>
            <button
              type="button"
              onClick={() => move("lateral", 8)}
              disabled={!canContinueApproach}
              aria-label="Align right"
            >
              <kbd>D</kbd><small>ALIGN R</small>
            </button>
            <button
              type="button"
              onClick={() => look("horizontal", "left")}
              disabled={controlsLocked}
              aria-label="Look left"
            >
              <kbd>←</kbd><small>LOOK L</small>
            </button>
            <button
              type="button"
              onClick={() => look("horizontal", "right")}
              disabled={controlsLocked}
              aria-label="Look right"
            >
              <kbd>→</kbd><small>LOOK R</small>
            </button>
            <button
              type="button"
              onClick={() => look("vertical", "up")}
              disabled={controlsLocked}
              aria-label="Pitch up"
            >
              <kbd>↑</kbd><small>PITCH +</small>
            </button>
            <button
              type="button"
              onClick={() => look("vertical", "down")}
              disabled={controlsLocked}
              aria-label="Pitch down"
            >
              <kbd>↓</kbd><small>PITCH −</small>
            </button>
          </div>
        </div>
        <div className="distance">
          THRESHOLD{" "}
          <b>{thresholdNm} NM</b>
        </div>
      </section>
    </main>
  );
}
