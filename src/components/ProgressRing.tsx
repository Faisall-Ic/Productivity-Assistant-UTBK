import React from 'react';

interface ProgressRingProps {
  percent: number; // 0..100
  size?: number;
  strokeWidth?: number;
  color?: string;
  centerTop?: string;
  centerBottom?: string;
}

export const ProgressRing: React.FC<ProgressRingProps> = ({
  percent,
  size = 112,
  strokeWidth = 10,
  color = 'var(--accent)',
  centerTop,
  centerBottom,
}) => {
  const clamped = Math.max(0, Math.min(100, percent));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (clamped / 100) * circumference;

  return (
    <div
      className="relative inline-flex items-center justify-center shrink-0"
      style={{ width: size, height: size }}
      role="progressbar"
      aria-valuenow={Math.round(clamped)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--fill-2)"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          style={{ transition: 'stroke-dashoffset 0.45s cubic-bezier(0.32, 0.72, 0, 1)' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-2">
        {centerTop ? (
          <span className="text-[1.25rem] font-bold tracking-tight leading-none">{centerTop}</span>
        ) : null}
        {centerBottom ? (
          <span className="text-[0.75rem] mt-1 font-medium" style={{ color: 'var(--label-2)' }}>
            {centerBottom}
          </span>
        ) : null}
      </div>
    </div>
  );
};
