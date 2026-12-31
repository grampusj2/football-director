import React, { useState } from 'react';
import { ArrowUpRight, ClipboardList, Dumbbell, GraduationCap, Info, Sparkles, Trash2 } from 'lucide-react';
import {
  GROWTH_TYPE_LABELS,
  INDIVIDUAL_FOCUS_LIST,
  TEAM_TRAINING_LABELS,
} from '../engine/constants';
import { countPlusSkills, getInheritableSkillOptions, isPlusSkill, normalizeSkills } from '../engine/skills';
import type { IndividualFocusId, Position, TeamTrainingType } from '../engine/types';
import { useGameStore } from '../store/gameStore';
import { SkillBadge } from './SkillBadge';

const CONVERT_POSITIONS: Position[] = ['CB', 'SB', 'WB', 'DMF', 'CMF', 'SM', 'OMF', 'WG', 'CF'];

export const TrainingView: React.FC = () => {
  const {
    game,
    setWeeklyTraining,
    setPlayerFocus,
    setPlayerConvert,
    addMentoringPair,
    removeMentoringPair,
    setSelectedPlayerId,
  } = useGameStore();
  const [mentorPick, setMentorPick] = useState('');
  const [menteePick, setMenteePick] = useState('');

  if (!game) return null;
  const club = game.clubs[game.playerClubId];
  const squad = Object.values(game.players)
    .filter((p) => p.clubId === club.id)
    .sort((a, b) => a.age - b.age || b.potentialAbility - a.potentialAbility);

  const activeSquad = squad.filter((p) => !p.isLoanedOut);
  const validPairs = (() => {
    const seenIds = new Set<string>();
    const seenMentors = new Set<string>();
    const seenMentees = new Set<string>();
    const out: typeof club.mentoringPairs = [];
    for (const pair of club.mentoringPairs || []) {
      if (!pair || !pair.mentorId || !pair.menteeId || pair.mentorId === pair.menteeId) continue;
      const m = game.players[pair.mentorId];
      const y = game.players[pair.menteeId];
      if (!m || !y || m.clubId !== club.id || y.clubId !== club.id || m.isLoanedOut || y.isLoanedOut) continue;
      if (m.age < 28 || y.age > 22) continue;
      if (seenIds.has(pair.id) || seenMentors.has(pair.mentorId) || seenMentees.has(pair.menteeId)) continue;
      seenIds.add(pair.id);
      seenMentors.add(pair.mentorId);
      seenMentees.add(pair.menteeId);
      out.push(pair);
      if (out.length >= 3) break;
    }
    return out;
  })();

  const posGrp = (pos: Position) =>
    pos === 'GK' ? 'GK' : pos === 'CB' || pos === 'SB' || pos === 'WB' ? 'DF' : pos === 'CF' || pos === 'WG' ? 'FW' : 'MF';

  const mentors = activeSquad
    .filter((p) => p.age >= 28 && !validPairs.some((mp) => mp.mentorId === p.id))
    .sort(
      (a, b) =>
        countPlusSkills(b.skills) - countPlusSkills(a.skills) ||
        normalizeSkills(b.skills).length - normalizeSkills(a.skills).length ||
        b.professionalism - a.professionalism
    );
  const mentees = activeSquad.filter(
    (p) => p.age <= 22 && !validPairs.some((mp) => mp.menteeId === p.id)
  );

  const selMentor = mentors.find((m) => m.id === mentorPick) || null;
  const selMentee = mentees.find((y) => y.id === menteePick) || null;
  const selMentorSkills = selMentor ? normalizeSkills(selMentor.skills) : [];
  const selMenteeSkills = selMentee ? normalizeSkills(selMentee.skills) : [];
  const previewOptions =
    selMentor && selMentee ? getInheritableSkillOptions(selMentorSkills, selMenteeSkills) : [];
  const previewSameGroup =
    selMentor && selMentee ? posGrp(selMentor.mainPosition) === posGrp(selMentee.mainPosition) : false;

  return (
    <div className="space-y-4 text-xs">
      {/* 週間チーム練習 */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex items-center justify-between pb-2 border-b border-slate-800">
          <h2 className="text-sm font-bold text-white flex items-center gap-1.5">
            <Dumbbell className="w-4 h-4 text-emerald-400" />
            今週のチーム全体練習（練習施設 Lv.{club.facilities.trainingLv}）
          </h2>
          <span className="text-slate-400">疲労が溜まっている週は「リカバリー休養」で負傷防止</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          {(Object.entries(TEAM_TRAINING_LABELS) as [TeamTrainingType, typeof TEAM_TRAINING_LABELS.balanced][]).map(
            ([id, cfg]) => {
              const active = club.weeklyTraining === id;
              return (
                <button
                  key={id}
                  onClick={() => setWeeklyTraining(id)}
                  className={`text-left p-2.5 rounded-lg border transition cursor-pointer ${
                    active
                      ? 'bg-emerald-500/15 border-emerald-400 text-white'
                      : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-600'
                  }`}
                >
                  <div className="font-bold">{cfg.label}</div>
                  <div className="text-slate-400 mt-0.5 leading-snug">{cfg.desc}</div>
                </button>
              );
            }
          )}
        </div>
      </div>

      {/* メンタリング（師弟関係・最大3組） */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800">
          <div>
            <h2 className="text-sm font-bold text-white flex items-center gap-1.5">
              <GraduationCap className="w-4 h-4 text-sky-400" />
              メンタリング（師弟関係：最大3組）
            </h2>
            <p className="text-slate-400">ベテラン（28歳以上）が若手（22歳以下）を直接指導します。</p>
          </div>
          <span className="font-mono text-slate-400">{validPairs.length} / 3組設定中</span>
        </div>

        {/* 師弟関係の効果・仕組み解説 */}
        <div className="p-3 rounded-lg bg-slate-950/90 border border-sky-500/30 space-y-1.5 text-[11px] leading-relaxed">
          <div className="inline-flex items-center gap-1.5 font-bold text-sky-400">
            <Info className="w-3.5 h-3.5 shrink-0" />
            師弟関係（メンタリング）で得られる効果
          </div>
          <ul className="list-disc pl-4 space-y-0.5 text-slate-300">
            <li>毎週の成長スピードUP＆メンタル吸収：師匠の「プロ意識」が高いほど若手の成長を後押しします（同じポジション系統だとさらに相性抜群）。</li>
            <li>プロ意識の向上：オフシーズンに弟子のプロ意識が高まり、翌季以降の成長効率が向上します。</li>
            <li>スキル継承：オフシーズンに稀に師匠のスキルを受け継ぎます。選手が稀に持っている金色のレアスキルは通常より低確率で引き継がれますが、その分強力です。</li>
          </ul>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          {validPairs.map((pair) => {
            const m = game.players[pair.mentorId];
            const y = game.players[pair.menteeId];
            const opts = getInheritableSkillOptions(m.skills, y.skills);
            return (
              <div key={pair.id} className="p-3 rounded-lg bg-slate-950/80 border border-slate-800 flex items-center justify-between gap-2">
                <div className="space-y-1 min-w-0">
                  <div className="text-slate-400 truncate">師匠: <b className="text-white">{m.name}</b>（{m.age}歳）</div>
                  <div className="text-slate-400 truncate">弟子: <b className="text-emerald-400">{y.name}</b>（{y.age}歳）</div>
                  <div className="text-[10px] text-slate-400 break-words">
                    継承候補：{opts.length > 0 ? opts.map((o) => o.previewLabel).join(' / ') : '成長・意識向上のみ'}
                  </div>
                </div>
                <button
                  onClick={() => removeMentoringPair(pair.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 font-bold cursor-pointer shrink-0"
                  title="師弟関係を解除"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>解除</span>
                </button>
              </div>
            );
          })}
        </div>

        {validPairs.length < 3 && (
          <div className="space-y-2.5 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={selMentor ? selMentor.id : ''}
                onChange={(e) => setMentorPick(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100 flex-1 min-w-[220px]"
              >
                <option value="">師匠（28歳以上）を選択</option>
                {mentors.map((m) => {
                  const sks = normalizeSkills(m.skills);
                  const plusCnt = countPlusSkills(sks);
                  return (
                    <option key={m.id} value={m.id}>
                      {plusCnt > 0 ? '[レア] ' : ''}[{m.mainPosition}] {m.name}（{m.age}歳 / 意識{m.professionalism} / スキル{sks.length}個{sks.length ? `:${sks.join('・')}` : ''}）
                    </option>
                  );
                })}
              </select>
              <span className="text-slate-500">→</span>
              <select
                value={selMentee ? selMentee.id : ''}
                onChange={(e) => setMenteePick(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100 flex-1 min-w-[200px]"
              >
                <option value="">弟子（22歳以下）を選択</option>
                {mentees.map((y) => (
                  <option key={y.id} value={y.id}>
                    [{y.mainPosition}] {y.name}（{y.age}歳 / 総合{Math.round(y.ovr)} / 潜在{y.potentialAbility} / スキル{normalizeSkills(y.skills).length}個）
                  </option>
                ))}
              </select>
              <button
                disabled={!selMentor || !selMentee}
                onClick={() => {
                  if (selMentor && selMentee) {
                    addMentoringPair(selMentor.id, selMentee.id);
                    setMentorPick('');
                    setMenteePick('');
                  }
                }}
                className="px-3.5 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold disabled:opacity-40 cursor-pointer"
              >
                師弟を組む
              </button>
            </div>

            {/* 決定前の継承スキル・相性プレビュー */}
            {(selMentor || selMentee) && (
              <div className="p-3 rounded-lg bg-slate-950/90 border border-emerald-500/35 space-y-2 text-[11px]">
                <div className="inline-flex items-center gap-1.5 font-bold text-emerald-300">
                  <ClipboardList className="w-3.5 h-3.5 shrink-0" />
                  師弟プレビュー（決定前確認）
                </div>
                {selMentor && !selMentee && (
                  <div className="space-y-1.5 text-slate-300">
                    <div>
                      師匠：<b>{selMentor.name}</b>（{selMentor.mainPosition}・意識{selMentor.professionalism}）
                      {selMentor.professionalism <= 5 && (
                        <span className="ml-2 text-amber-300">※意識がやや低めのため成長サポートは控えめ</span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5 items-center">
                      <span className="text-slate-400">所持スキル（{selMentorSkills.length}個）：</span>
                      {selMentorSkills.length > 0 ? (
                        selMentorSkills.map((sk) => <SkillBadge key={sk} skill={sk} />)
                      ) : (
                        <span className="text-slate-500">なし</span>
                      )}
                    </div>
                    <div className="text-slate-400">弟子を選ぶと、継承・進化候補スキルとポジション相性を確認できます。</div>
                  </div>
                )}
                {!selMentor && selMentee && (
                  <div className="space-y-1.5 text-slate-300">
                    <div>
                      弟子：<b>{selMentee.name}</b>（{selMentee.mainPosition}・意識{selMentee.professionalism}・スキル{selMenteeSkills.length}個）
                    </div>
                    {selMenteeSkills.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 items-center">
                        <span className="text-slate-400">弟子の現在スキル：</span>
                        {selMenteeSkills.map((sk) => <SkillBadge key={sk} skill={sk} compact />)}
                      </div>
                    )}
                    <div className="text-slate-400">師匠を選ぶと、継承・進化できるスキルと相性を確認できます。</div>
                  </div>
                )}
                {selMentor && selMentee && (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`px-2 py-0.5 rounded border font-bold ${previewSameGroup ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300' : 'bg-slate-800 border-slate-700 text-slate-200'}`}>
                        {previewSameGroup ? '相性◎ 同系統（指導効果・大）' : '相性○ 異系統（指導効果・標準）'}
                      </span>
                      <span className="text-slate-300 font-mono">
                        師匠プロ意識 {selMentor.professionalism} → 弟子 {selMentee.professionalism}
                      </span>
                      {selMentor.professionalism <= 5 && (
                        <span className="text-amber-300">※師匠の意識が低めのためサポート控えめ</span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-slate-400 font-semibold">継承・進化候補（上限なし／オフシーズンに抽選）：</span>
                      {previewOptions.length > 0 ? (
                        previewOptions.map((opt) => (
                          <span
                            key={opt.mentorSkill}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border font-bold ${
                              opt.kind === 'upgrade_plus'
                                ? 'border-amber-400/80 bg-amber-500/20 text-amber-200'
                                : opt.kind === 'from_plus'
                                ? 'border-amber-400/50 bg-amber-500/10 text-amber-100'
                                : 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                            }`}
                          >
                            {opt.kind === 'upgrade_plus' || opt.kind === 'from_plus' ? (
                              <Sparkles className="w-2.5 h-2.5 text-amber-300 shrink-0" />
                            ) : (
                              <ArrowUpRight className="w-2.5 h-2.5 shrink-0" />
                            )}
                            {opt.previewLabel}
                          </span>
                        ))
                      ) : (
                        <span className="text-slate-500">継承できる新規スキルなし（成長・意識向上のみ）</span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-800/70">
                      <span className="text-slate-400">師匠の全スキル（{selMentorSkills.length}個）：</span>
                      {selMentorSkills.length > 0 ? (
                        selMentorSkills.map((sk) => {
                          const hasOpt = previewOptions.some((o) => o.mentorSkill === sk);
                          const isUpgrade = previewOptions.some((o) => o.mentorSkill === sk && o.kind === 'upgrade_plus');
                          return (
                            <SkillBadge
                              key={sk}
                              skill={sk}
                              muted={!hasOpt}
                              suffix={!hasOpt ? '（習得済）' : isUpgrade ? '（確率UP）' : isPlusSkill(sk) ? '（直接継承可）' : undefined}
                            />
                          );
                        })
                      ) : (
                        <span className="text-slate-500">なし</span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 個別育成ロール＆コンバート一覧 */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-2 overflow-x-auto">
        <div className="font-bold text-white pb-2 border-b border-slate-800">
          選手別 個別育成ロール＆コンバート設定（年齢昇順：若手の育成管理）
        </div>
        <table className="w-full text-left border-collapse min-w-[680px]">
          <thead>
            <tr className="text-slate-400 border-b border-slate-800">
              <th className="py-2 px-1.5">Pos</th>
              <th className="py-2 px-1.5">選手名</th>
              <th className="py-2 px-1.5">年齢/型</th>
              <th className="py-2 px-1.5">OVR / PA</th>
              <th className="py-2 px-1.5">個別育成ロール</th>
              <th className="py-2 px-1.5">コンバート目標</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {squad.map((p) => (
              <tr key={p.id} className="hover:bg-slate-800/40">
                <td className="py-2 px-1.5 font-mono font-bold text-emerald-400">{p.mainPosition}</td>
                <td className="py-2 px-1.5">
                  <button
                    onClick={() => setSelectedPlayerId(p.id)}
                    className="inline-flex items-center gap-1.5 font-semibold text-slate-100 hover:text-emerald-400 cursor-pointer"
                  >
                    <span>{p.name}</span>
                    {p.awakened && (
                      <span className="px-1 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[9px] font-bold">覚醒</span>
                    )}
                  </button>
                </td>
                <td className="py-2 px-1.5 font-mono text-slate-400">
                  {p.age}歳 / {GROWTH_TYPE_LABELS[p.growthType]}
                </td>
                <td className="py-2 px-1.5 font-mono">
                  <span className="font-bold text-white">{Math.round(p.ovr)}</span>
                  <span className="text-slate-500"> / PA {p.potentialAbility}</span>
                </td>
                <td className="py-2 px-1.5">
                  <select
                    value={p.trainingFocus}
                    onChange={(e) => setPlayerFocus(p.id, e.target.value as IndividualFocusId)}
                    className="bg-slate-950 border border-slate-700 rounded px-2 py-1 text-slate-100"
                  >
                    {Object.entries(INDIVIDUAL_FOCUS_LIST).map(([id, cfg]) => (
                      <option key={id} value={id}>{cfg.label}</option>
                    ))}
                  </select>
                </td>
                <td className="py-2 px-1.5">
                  {p.mainPosition === 'GK' ? (
                    <span className="text-slate-600">—</span>
                  ) : (
                    <div className="flex items-center gap-2">
                      <select
                        value={p.convertTarget || ''}
                        onChange={(e) => setPlayerConvert(p.id, (e.target.value || undefined) as Position | undefined)}
                        className="bg-slate-950 border border-slate-700 rounded px-2 py-1 text-slate-100"
                      >
                        <option value="">なし</option>
                        {CONVERT_POSITIONS.filter((pos) => pos !== p.mainPosition && p.positionAptitude[pos] !== 'S').map((pos) => (
                          <option key={pos} value={pos}>
                            {pos} ({p.positionAptitude[pos] || '-'})
                          </option>
                        ))}
                      </select>
                      {p.convertTarget && (
                        <span className="font-mono text-sky-400">{p.convertProgress}%</span>
                      )}
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
