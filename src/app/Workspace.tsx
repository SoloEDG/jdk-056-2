import { useEffect, useMemo, useState } from "react";
import type { Formation } from "../shared/document";
import type { EmergencyScenario } from "../shared/emergency";
import { FormationPanel, initialFormations } from "../features/formations";
import { PathPanel } from "../features/paths";
import { makePlan, TimelinePanel } from "../features/timeline";
import { checkPlan, SafetyPanel } from "../features/safety";
import { PreviewPanel, ShowCanvas } from "../features/preview";
import {
  AssignmentPanel,
  DroneDetailPanel,
  EmergencyCanvas,
  EmergencyControls,
  ReplayPanel,
  defaultScenario,
  planEmergency,
} from "../features/emergency";
import { defaultDroneRecords } from "../features/emergency/model/scenario";

type Witness = "nominal" | "worst" | "short";

export function Workspace() {
  const [formations, setFormations] = useState(initialFormations);
  const [active, setActive] = useState("heart");
  const [lift, setLift] = useState(5);
  const [bend, setBend] = useState(5);
  const [minimum, setMinimum] = useState(2.4);
  const [maxSpeed, setMaxSpeed] = useState(5);
  const [time, setTime] = useState(0);
  const [running, setRunning] = useState(false);
  const [top, setTop] = useState(false);
  const [trails, setTrails] = useState(true);
  const plan = useMemo(
    () => makePlan(formations, 40, maxSpeed, lift, bend),
    [formations, maxSpeed, lift, bend],
  );
  const conflicts = useMemo(() => checkPlan(plan, minimum), [plan, minimum]);

  const [emergencyMode, setEmergencyMode] = useState(false);
  const [scenario, setScenario] = useState<EmergencyScenario>(() => defaultScenario(plan, plan.count));
  const [replayTime, setReplayTime] = useState(scenario.failureTime);
  const [replayRunning, setReplayRunning] = useState(false);
  const [witness, setWitness] = useState<Witness>("nominal");
  const [showTracks, setShowTracks] = useState(true);
  const [selectedDrone, setSelectedDrone] = useState(0);

  const result = useMemo(() => planEmergency(plan, scenario), [plan, scenario]);

  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setTime((value) => value + 0.08), 80);
    return () => clearInterval(timer);
  }, [running]);
  useEffect(() => {
    if (time >= plan.total) {
      setTime(plan.total);
      setRunning(false);
    }
  }, [time, plan.total]);

  useEffect(() => {
    if (!replayRunning) return;
    const timer = setInterval(() => {
      setReplayTime((value) => {
        const next = value + result.replay.step * 0.5;
        if (next >= result.replay.end) {
          setReplayRunning(false);
          return result.replay.end;
        }
        return next;
      });
    }, 120);
    return () => clearInterval(timer);
  }, [replayRunning, result.replay.end, result.replay.step]);

  function update(formation: Formation) {
    setRunning(false);
    setFormations((previous) =>
      previous.map((item) => (item.id === formation.id ? formation : item)),
    );
  }
  function seek(value: number) {
    setRunning(false);
    setTime(value);
  }
  function enterEmergency() {
    setEmergencyMode(true);
    setReplayTime(scenario.failureTime);
    setReplayRunning(false);
  }
  function rebuildRecords() {
    setScenario((current) => ({
      ...current,
      drones: defaultDroneRecords(plan, current.failureTime, plan.count),
    }));
    setReplayTime(scenario.failureTime);
  }

  return (
    <div className="drone-app">
      <header>
        <div>
          <span className="eyebrow">SKY CHOREOGRAPHY</span>
          <h1>
            星序 <span>无人机夜空编队设计器</span>
          </h1>
        </div>
        <div className="actions">
          <span className="mono">40 AIRCRAFT / 3D</span>
          <button
            className={emergencyMode ? "primary" : ""}
            aria-pressed={emergencyMode}
            onClick={() => (emergencyMode ? setEmergencyMode(false) : enterEmergency())}
          >
            {emergencyMode ? "返回编排" : "失联应急收队"}
          </button>
        </div>
      </header>
      {!emergencyMode ? (
        <main className="drone-layout">
          <aside>
            <FormationPanel
              formations={formations}
              active={active}
              select={setActive}
              update={update}
            />
            <PathPanel
              lift={lift}
              bend={bend}
              update={(nextLift, nextBend) => {
                setLift(nextLift);
                setBend(nextBend);
                setRunning(false);
              }}
            />
          </aside>
          <div className="show-center">
            <PreviewPanel
              plan={plan}
              top={top}
              setTop={setTop}
              trails={trails}
              setTrails={setTrails}
            />
            <ShowCanvas plan={plan} time={time} top={top} trails={trails} />
            <TimelinePanel
              plan={plan}
              time={time}
              seek={seek}
              running={running}
              toggle={() => {
                if (time >= plan.total) setTime(0);
                setRunning((value) => !value);
              }}
              active={active}
              update={update}
            />
          </div>
          <aside>
            <SafetyPanel
              plan={plan}
              conflicts={conflicts}
              minimum={minimum}
              maxSpeed={maxSpeed}
              seek={seek}
              limits={(nextMinimum, nextSpeed) => {
                setMinimum(nextMinimum);
                setMaxSpeed(nextSpeed);
                setRunning(false);
              }}
            />
          </aside>
        </main>
      ) : (
        <main className="drone-layout emergency-layout">
          <aside>
            <EmergencyControls
              plan={plan}
              scenario={scenario}
              update={setScenario}
              regenerate={rebuildRecords}
            />
            <DroneDetailPanel result={result} drone={selectedDrone} />
          </aside>
          <div className="show-center">
            <EmergencyCanvas
              plan={plan}
              result={result}
              replayTime={replayTime}
              witness={witness}
              top={top}
              showTracks={showTracks}
            />
            <ReplayPanel
              result={result}
              replayTime={replayTime}
              setReplayTime={(t) => {
                setReplayRunning(false);
                setReplayTime(t);
              }}
              running={replayRunning}
              toggle={() => {
                if (replayTime >= result.replay.end) setReplayTime(result.replay.start);
                setReplayRunning((v) => !v);
              }}
              witness={witness}
              setWitness={setWitness}
              top={top}
              setTop={setTop}
              showTracks={showTracks}
              setShowTracks={setShowTracks}
            />
          </div>
          <aside>
            <AssignmentPanel
              result={result}
              selectedDrone={selectedDrone}
              select={(drone) => {
                setSelectedDrone(drone);
                setWitness("worst");
              }}
            />
          </aside>
        </main>
      )}
    </div>
  );
}
