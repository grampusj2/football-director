import React, { useEffect, useState } from 'react';
import { Award, Trophy } from 'lucide-react';
import { computeStandings } from '../engine/season';
import type { Division } from '../engine/types';
import { useGameStore } from '../store/gameStore';

export const LeagueView: React.FC = () => {
  const { game, setSelectedPlayerId } = useGameStore();
  const [viewDiv, setViewDiv] = useState<Division>(() =>
    game ? game.clubs[game.playerClubId].division : 'D2'
  );

  useEffect(() => {
    if (game) setViewDiv(game.clubs[game.playerClubId].division);
  }, [game?.season, game?.playerClubId]);

  if (!game) return null;
  const standings = computeStandings(viewDiv, game.clubs, game.fixtures, game.season);
  const divClubIds = new Set(Object.values(game.clubs).filter((c) => c.division === viewDiv).map((c) => c.id));
  const divPlayers = Object.values(game.players).filter((p) => divClubIds.has(p.clubId));

  const topScorers = [...divPlayers].sort((a, b) => b.seasonGoals - a.seasonGoals || b.seasonAssists - a.seasonAssists).slice(0, 8);
  const topAssisters = [...divPlayers].sort((a, b) => b.seasonAssists - a.seasonAssists || b.seasonGoals - a.seasonGoals).slice(0, 8);

  return (
    <div className="space-y-4 text-xs">
      {/* ディビジョン切替 */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900 border border-slate-800 rounded-xl p-3">
        <div className="flex items-center gap-2">
          <Trophy className="w-4 h-4 text-amber-400" />
          <span className="font-bold text-sm text-white">シーズン{game.season} リーグ順位表・個人成績</span>
        </div>
        <div className="flex gap-1.5">
          {(['D1', 'D2'] as Division[]).map((d) => (
            <button
              key={d}
              onClick={() => setViewDiv(d)}
              className={`px-3 py-1.5 rounded-lg font-semibold border cursor-pointer ${
                viewDiv === d
                  ? 'bg-emerald-500 text-slate-950 border-emerald-500'
                  : 'bg-slate-950 text-slate-300 border-slate-700'
              }`}
            >
              {d === 'D1' ? '1部（D1・プレミア）' : '2部（D2・チャンピオンシップ）'}
            </button>
          ))}
        </div>
      </div>

      {/* 順位表 */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 overflow-x-auto space-y-2">
        <table className="w-full text-left border-collapse font-mono tabular-nums min-w-[540px]">
          <thead>
            <tr className="text-slate-400 border-b border-slate-800">
              <th className="py-2 px-1.5 w-10">順位</th>
              <th className="py-2 px-1.5 font-sans">クラブ</th>
              <th className="py-2 px-1.5 text-right">試</th>
              <th className="py-2 px-1.5 text-right">勝</th>
              <th className="py-2 px-1.5 text-right">分</th>
              <th className="py-2 px-1.5 text-right">敗</th>
              <th className="py-2 px-1.5 text-right">得</th>
              <th className="py-2 px-1.5 text-right">失</th>
              <th className="py-2 px-1.5 text-right">差</th>
              <th className="py-2 px-1.5 text-right font-bold text-white">勝点</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {standings.map((r, idx) => {
              const rank = idx + 1;
              const isMe = r.clubId === game.playerClubId;
              const zoneBorder =
                viewDiv === 'D1'
                  ? rank <= 4
                    ? 'border-l-4 border-l-sky-400'
                    : rank >= 11
                    ? 'border-l-4 border-l-rose-500'
                    : rank === 10
                    ? 'border-l-4 border-l-amber-400'
                    : 'border-l-4 border-l-transparent'
                  : rank <= 2
                  ? 'border-l-4 border-l-emerald-400'
                  : rank === 3
                  ? 'border-l-4 border-l-amber-400'
                  : 'border-l-4 border-l-transparent';

              return (
                <tr key={r.clubId} className={`${zoneBorder} ${isMe ? 'bg-emerald-500/10' : 'hover:bg-slate-800/40'}`}>
                  <td className="py-2 px-2 font-bold">{rank}</td>
                  <td className="py-2 px-1.5 font-sans">
                    <span className="inline-flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: r.color }} />
                      <span className={isMe ? 'font-bold text-emerald-300' : 'text-slate-200'}>{r.clubName}</span>
                    </span>
                  </td>
                  <td className="py-2 px-1.5 text-right text-slate-400">{r.played}</td>
                  <td className="py-2 px-1.5 text-right">{r.won}</td>
                  <td className="py-2 px-1.5 text-right text-slate-400">{r.drawn}</td>
                  <td className="py-2 px-1.5 text-right text-slate-400">{r.lost}</td>
                  <td className="py-2 px-1.5 text-right">{r.gf}</td>
                  <td className="py-2 px-1.5 text-right">{r.ga}</td>
                  <td className="py-2 px-1.5 text-right">{r.gd > 0 ? `+${r.gd}` : r.gd}</td>
                  <td className="py-2 px-1.5 text-right font-black text-white">{r.points}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="text-slate-400 pt-1">
          {viewDiv === 'D1'
            ? '青：欧州杯圏（1〜4位） ／ 黄：入替戦（10位） ／ 赤：自動降格（11〜12位）'
            : '緑：自動昇格（1〜2位） ／ 黄：昇格プレーオフ挑戦枠（3位）'}
        </div>
      </div>

      {/* 得点・アシストランキング */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-2">
          <div className="font-bold text-white flex items-center gap-1.5 pb-1 border-b border-slate-800">
            <Award className="w-4 h-4 text-emerald-400" />
            {viewDiv} 得点ランキング
          </div>
          {topScorers.map((p, i) => (
            <button
              key={p.id}
              onClick={() => setSelectedPlayerId(p.id)}
              className="w-full flex items-center justify-between py-1.5 px-2 rounded hover:bg-slate-800 text-left cursor-pointer"
            >
              <span className="truncate">
                <span className="font-mono text-slate-500 mr-2">{i + 1}.</span>
                <span className="font-semibold text-slate-100">{p.name}</span>
                <span className="text-slate-500 ml-1.5">({game.clubs[p.clubId]?.shortName})</span>
              </span>
              <span className="font-mono font-bold text-emerald-400">{p.seasonGoals}G</span>
            </button>
          ))}
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-2">
          <div className="font-bold text-white flex items-center gap-1.5 pb-1 border-b border-slate-800">
            <Award className="w-4 h-4 text-sky-400" />
            {viewDiv} アシストランキング
          </div>
          {topAssisters.map((p, i) => (
            <button
              key={p.id}
              onClick={() => setSelectedPlayerId(p.id)}
              className="w-full flex items-center justify-between py-1.5 px-2 rounded hover:bg-slate-800 text-left cursor-pointer"
            >
              <span className="truncate">
                <span className="font-mono text-slate-500 mr-2">{i + 1}.</span>
                <span className="font-semibold text-slate-100">{p.name}</span>
                <span className="text-slate-500 ml-1.5">({game.clubs[p.clubId]?.shortName})</span>
              </span>
              <span className="font-mono font-bold text-sky-400">{p.seasonAssists}A</span>
            </button>
          ))}
        </div>
      </div>

      {/* 歴代アーカイブ */}
      {game.archives.length > 0 && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-2">
          <div className="font-bold text-white pb-1 border-b border-slate-800">歴代シーズン記録</div>
          <div className="space-y-1.5 font-mono">
            {game.archives.map((a) => (
              <div key={a.season} className="flex flex-wrap items-center justify-between gap-2 p-2 rounded bg-slate-950/70 border border-slate-800">
                <span>S{a.season}</span>
                <span className="font-sans">D1王者: <b className="text-amber-300">{a.d1ChampionName}</b></span>
                <span className="font-sans">D2王者: <b className="text-emerald-300">{a.d2ChampionName}</b></span>
                <span>自クラブ: {a.playerDivision} {a.playerRank}位</span>
                <span className="font-sans text-slate-400">得点王: {a.topScorerName} ({a.topScorerGoals}G)</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
