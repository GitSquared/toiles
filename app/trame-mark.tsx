import React from "react";

const weave = [[53,13,1.8,0.95],[60,13,1.2,0.72],[67,13,0.85,0.39],[53,20,1.25,0.78],[60,20,1,0.44],[53,27,1,0.53],[60,27,0.7,0.3]] as const;
const curatorWeave = [[46,6,1.25,0.78],[53,6,1,0.53],[60,6,0.7,0.35]] as const;

export function TrameMark({ curator = false, className, width, height }: { curator?: boolean; className?: string; width?: number; height?: number }) {
  return <svg className={className} width={width} height={height} viewBox={curator ? "9 3 62 53" : "9 6 62 50"} fill="none" aria-hidden="true" focusable="false">
    <g stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
      <path d="M45 13H14V49H60V34" />
      {curator && <path d="M38 31h9m-4.5-4.5v9" />}
    </g>
    {(curator ? [...weave, ...curatorWeave] : weave).map(([cx, cy, r, opacity]) =>
      <circle key={`${cx}:${cy}`} cx={cx} cy={cy} r={r} fill="currentColor" opacity={opacity} />)}
  </svg>;
}
