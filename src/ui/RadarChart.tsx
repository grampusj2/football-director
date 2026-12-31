import React from 'react';
import type { Player } from '../engine/types';

export const RadarChart: React.FC<{ player: Player }> = ({ player }) => {
  const a = player.attributes;
  const cats =
    player.mainPosition === 'GK'
      ? [
          { label: 'セービング', val: a.gkSaving },
          { label: '安定感', val: a.gkHandling },
          { label: 'キック', val: a.gkKicking },
          { label: '冷静さ', val: a.composure },
          { label: '敏捷性', val: a.agility },
          { label: '空中戦', val: a.aerial },
        ]
      : [
          { label: 'フィジカル', val: (a.speed + a.agility + a.stamina + a.strength) / 4 },
          { label: '空中戦', val: a.aerial },
          { label: '攻撃技術', val: (a.finishing + a.shotPower + a.dribbling) / 3 },
          { label: 'パス展開', val: (a.shortPass + a.longPass + a.crossing) / 3 },
          { label: '守備', val: (a.tackling + a.interception) / 2 },
          { label: 'メンタル', val: (a.positioning + a.vision + a.composure) / 3 },
        ];

  const cx = 120;
  const cy = 105;
  const R = 70;
  const pt = (i: number, r: number): [number, number] => {
    const ang = -Math.PI / 2 + (Math.PI * 2 * i) / 6;
    return [cx + Math.cos(ang) * r, cy + Math.sin(ang) * r];
  };

  return (
    <svg viewBox="0 0 240 212" className="w-full max-w-[230px] mx-auto">
      {[0.4, 0.7, 1.0].map((f) => (
        <polygon
          key={f}
          points={cats.map((_, i) => pt(i, R * f).join(',')).join(' ')}
          fill="none"
          stroke="#334155"
          strokeWidth="1"
        />
      ))}
      <polygon
        points={cats.map((c, i) => pt(i, R * (c.val / 99)).join(',')).join(' ')}
        fill="#10b981"
        fillOpacity="0.28"
        stroke="#10b981"
        strokeWidth="2"
      />
      {cats.map((c, i) => {
        const [lx, ly] = pt(i, R + 19);
        return (
          <text
            key={c.label}
            x={lx}
            y={ly}
            textAnchor="middle"
            dominantBaseline="middle"
            fontSize="11"
            fill="#94a3b8"
          >
            {c.label}
          </text>
        );
      })}
    </svg>
  );
};
