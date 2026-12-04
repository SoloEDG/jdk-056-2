import type { EmergencyResult } from "../../../shared/emergency";

export function ReplayPanel({
  result,
  replayTime,
  setReplayTime,
  running,
  toggle,
  witness,
  setWitness,
  top,
  setTop,
  showTracks,
  setShowTracks,
}: {
  result: EmergencyResult;
  replayTime: number;
  setReplayTime: (t: number) => void;
  running: boolean;
  toggle: () => void;
  witness: "nominal" | "worst" | "short";
  setWitness: (w: "nominal" | "worst" | "short") => void;
  top: boolean;
  setTop: (v: boolean) => void;
  showTracks: boolean;
  setShowTracks: (v: boolean) => void;
}) {
  const { start, end, step } = result.replay;
  return (
    <section className="flight-timeline">
      <div className="section-heading">
        <h2>
          应急回放
          <span className="mono">
            {replayTime.toFixed(1)} / {end.toFixed(1)} s
          </span>
        </h2>
        <div className="actions">
          <button className="primary" onClick={toggle}>
            {running ? "暂停" : "播放"}
          </button>
          <button
            onClick={() => setReplayTime(result.failureTime)}
            aria-pressed={Math.abs(replayTime - result.failureTime) < step}
          >
            回到失效时刻
          </button>
        </div>
      </div>
      <input
        aria-label="应急回放时刻"
        type="range"
        min={start}
        max={end}
        step={step}
        value={replayTime}
        onChange={(event) => setReplayTime(+event.target.value)}
      />
      <div className="segmented" style={{ marginTop: 12 }}>
        <button aria-pressed={witness === "nominal"} onClick={() => setWitness("nominal")}>
          名义轨迹
        </button>
        <button aria-pressed={witness === "worst"} onClick={() => setWitness("worst")}>
          最差电量见证
        </button>
        <button aria-pressed={witness === "short"} onClick={() => setWitness("short")}>
          短时续飞见证
        </button>
      </div>
      <div className="segmented" style={{ marginTop: 8 }}>
        <button aria-pressed={top} onClick={() => setTop(!top)}>
          {top ? "俯视地面图" : "立体视角"}
        </button>
        <button aria-pressed={showTracks} onClick={() => setShowTracks(!showTracks)}>
          {showTracks ? "隐藏轨迹线" : "显示轨迹线"}
        </button>
      </div>
      <p>
        失效时刻（{result.failureTime.toFixed(1)} s）之前回放实际演出位置；之后切换为应急见证轨迹。
      </p>
    </section>
  );
}
