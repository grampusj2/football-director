// スキルバッジ（レア金／通常銀／性格・特性）の共通表示コンポーネント
import React from 'react';
import { Sparkles } from 'lucide-react';
import { getSkillDef, getSkillDescription, getSkillTier, isPlusSkill, SKILL_CATEGORY_LABELS } from '../engine/skills';

interface SkillBadgeProps {
  skill: string;
  compact?: boolean;
  muted?: boolean;
  suffix?: string;
}

export const SkillBadge: React.FC<SkillBadgeProps> = ({ skill, compact = false, muted = false, suffix }) => {
  const plus = isPlusSkill(skill);
  const tier = getSkillTier(skill);
  const def = getSkillDef(skill);
  const desc = getSkillDescription(skill);
  const catLabel = def ? SKILL_CATEGORY_LABELS[def.category] : '';
  const tooltip = desc
    ? `[${catLabel}${plus && def ? `・レア金（下位: ${def.name}）` : ''}] ${desc}`
    : skill;

  const sizeCls = compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-[11px]';
  const styleCls = muted
    ? 'border-slate-700 bg-slate-900/60 text-slate-500'
    : plus
    ? 'border-amber-400/75 bg-gradient-to-r from-amber-500/20 via-amber-300/20 to-amber-500/20 text-amber-200 font-bold ring-1 ring-amber-400/25 shadow-[0_0_8px_rgba(251,191,36,0.2)]'
    : tier === 'trait'
    ? 'border-violet-500/50 bg-violet-500/15 text-violet-200 font-medium'
    : 'border-slate-500/60 bg-slate-800/90 text-slate-200 font-medium';

  return (
    <span
      title={tooltip}
      className={`inline-flex items-center gap-1 rounded border whitespace-nowrap tracking-tight ${sizeCls} ${styleCls}`}
    >
      {plus && !muted && <Sparkles className="w-2.5 h-2.5 text-amber-300 shrink-0" />}
      <span>{skill}</span>
      {suffix && <span className="opacity-75 text-[10px]">{suffix}</span>}
    </span>
  );
};
