import type { EmergencyScenario } from "../../../shared/emergency";
import type { ShowPlan } from "../../../shared/document";

type Props = {
  plan: ShowPlan;
  scenario: EmergencyScenario;
  update: (next: EmergencyScenario) => void;
  regenerate: () => void;
};

function NumberField({
  label,
  value,
  step,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  step: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}) {
  return (
    <label>
      {label} <output>{value}</output>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(+event.target.value)}
      />
    </label>
  );
}

export function EmergencyControls({ plan, scenario, update, regenerate }: Props) {
  return (
    <section>
      <h2>
        失联应急收队
        <span className={scenario.drones.some((d) => d.lost) ? "warning" : "success"}>
          {scenario.drones.filter((d) => d.lost).length} 架失联
        </span>
      </h2>
      <NumberField
        label="失效时刻 s"
        value={scenario.failureTime}
        step={0.5}
        min={0}
        max={plan.total}
        onChange={(failureTime) => update({ ...scenario, failureTime })}
      />
      <NumberField
        label="连续间距 m"
        value={scenario.separation}
        step={0.2}
        min={1}
        max={6}
        onChange={(separation) => update({ ...scenario, separation })}
      />
      <NumberField
        label="统一功耗 W"
        value={scenario.powerDraw}
        step={10}
        min={80}
        max={300}
        onChange={(powerDraw) => update({ ...scenario, powerDraw })}
      />
      <NumberField
        label="落地预留 Wh"
        value={scenario.reserve}
        step={0.1}
        min={0}
        max={2}
        onChange={(reserve) => update({ ...scenario, reserve })}
      />
      <NumberField
        label="平飞上限 m/s"
        value={scenario.cruiseCap}
        step={0.5}
        min={2}
        max={8}
        onChange={(cruiseCap) => update({ ...scenario, cruiseCap })}
      />
      <button className="primary full" onClick={regenerate}>
        按当前时刻重建能量记录
      </button>
      <p>低电量失联机在面板下方逐机列出；无可靠收队路径的飞机标红。</p>
    </section>
  );
}
