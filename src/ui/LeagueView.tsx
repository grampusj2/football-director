import React, { useEffect, useState } from 'react';
import { Award, Globe, Shield, Trophy } from 'lucide-react';
import {
  CUP_STAGE_LABELS,
  CUP_STAGE_ORDER,
  DOMESTIC_CUP_NAME,
  INTL_CUP_NAME,
  INTL_STAGE_LABELS,
  computeIntlGroupStandings,
  getClubCupStatusLabel,
  getClubIntlStatusLabel,
} from '../engine/competitions';
import { DIVISION_LABELS } from '../engine/constants';
import { computeStandings } from '../engine/season';
import type { CupStage, DomesticDivision, Fixture } from '../engine/types';
import { useGameStore } from '../store/gameStore';

type ViewTab = DomesticDivision | 'CUP' | 'INTL';

export const LeagueView: React.FC = () => {
  const { game, setSelectedPlayerId } = useGameStore();
  const [viewTab, setViewTab] = useState<ViewTab>(() => {
    if (!game) return 'D3';
    const d = game.clubs[game.playerClubId].division;
    return d === 'INTL' ? 'D1' : d;
  });

  useEffect(() => {
    if (game) {
      const d = game.clubs[game.playerClubId].division;
      setViewTab(d === 'INTL' ? 'D1' : d);
    }
  }, [game?.season, game?.playerClubId]);

  if (!game) return null;

  const myClubId = game.playerClubId;

  const renderFixtureCard = (f: Fixture) => {
    const h = game.clubs[f.homeClubId];
    const a = game.clubs[f.awayClubId];
    const isMe = f.homeClubId === myClubId || f.awayClubId === myClubId;
    const hWin = f.played && f.winnerClubId === f.homeClubId;
    const aWin = f.played && f.winnerClubId === f.awayClubId;
    const scoreTxt = f.played
      ? `${f.homeGoals} - ${f.awayGoals}`
      : 'vs';
    const subTxt =
      f.played && f.homePenalties !== undefined
        ? `PK ${f.homePenalties}-${f.awayPenalties}`
        : f.played && f.extraTime
        ? '延長'
        : f.neutralVenue
        ? '中立地'
        : '';

    return (
      <div
        key={f.id}
        className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-[11px] ${
          isMe
            ? 'bg-emerald-500/10 border-emerald-400/50'
            : 'bg-slate-950/70 border-slate-800'
        }`}
      >
        <div className="flex-1 min-w-0 flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full shrink-0 border border-white/20" style={{ background: h?.color }} />
          <span className={`truncate ${hWin ? 'font-bold text-white' : 'text-slate-300'}`}>
            {h?.name ?? f.homeClubId}
          </span>
          {h && (
            <span className="text-[10px] font-mono text-slate-500 shrink-0">
              ({h.division === 'INTL' ? h.country ?? '海外' : h.division})
            </span>
          )}
        </div>

        <div className="px-2 text-center font-mono shrink-0">
          <div className={`font-black ${f.played ? 'text-white' : 'text-slate-500'}`}>{scoreTxt}</div>
          {subTxt && <div className="text-[9px] text-amber-300 leading-none mt-0.5">{subTxt}</div>}
        </div>

        <div className="flex-1 min-w-0 flex items-center justify-end gap-1.5 text-right">
          {a && (
            <span className="text-[10px] font-mono text-slate-500 shrink-0">
              ({a.division === 'INTL' ? a.country ?? '海外' : a.division})
            </span>
          )}
          <span className={`truncate ${aWin ? 'font-bold text-white' : 'text-slate-300'}`}>
            {a?.name ?? f.awayClubId}
          </span>
          <span className="w-2 h-2 rounded-full shrink-0 border border-white/20" style={{ background: a?.color }} />
        </div>
      </div>
    );
  };

  // 自クラブ通算タイトル集計
  const myTitles = {
    d1: game.archives.filter((a) => a.d1ChampionId === myClubId).length,
    d2: game.archives.filter((a) => a.d2ChampionId === myClubId).length,
    d3: game.archives.filter((a) => a.d3ChampionId === myClubId).length,
    cup: game.archives.filter((a) => a.cupChampionId === myClubId).length,
    intl: game.archives.filter((a) => a.intlChampionId === myClubId).length,
  };
  const totalTitles = myTitles.d1 + myTitles.d2 + myTitles.d3 + myTitles.cup + myTitles.intl;

  const isLeagueTab = viewTab === 'D1' || viewTab === 'D2' || viewTab === 'D3';

  return (
    <div className="space-y-4 text-xs">
      {/* 大会・ディビジョン切替 */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900 border border-slate-800 rounded-xl p-3">
        <div className="flex items-center gap-2">
          <Trophy className="w-4 h-4 text-amber-400" />
          <span className="font-bold text-sm text-white">シーズン{game.season} 大会結果・順位表・歴代記録</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(['D1', 'D2', 'D3'] as DomesticDivision[]).map((d) => (
            <button
              key={d}
              onClick={() => setViewTab(d)}
              className={`px-3 py-1.5 rounded-lg font-semibold border cursor-pointer transition ${
                viewTab === d
                  ? 'bg-emerald-500 text-slate-950 border-emerald-500'
                  : 'bg-slate-950 text-slate-300 border-slate-700 hover:border-slate-500'
              }`}
            >
              {d === 'D1' ? '1部（D1）' : d === 'D2' ? '2部（D2）' : '3部（D3）'}
            </button>
          ))}
          <button
            onClick={() => setViewTab('CUP')}
            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg font-semibold border cursor-pointer transition ${
              viewTab === 'CUP'
                ? 'bg-amber-400 text-slate-950 border-amber-400'
                : 'bg-slate-950 text-amber-200 border-slate-700 hover:border-amber-400/50'
            }`}
          >
            <Shield className="w-3.5 h-3.5" />
            ロイヤル杯
          </button>
          <button
            onClick={() => setViewTab('INTL')}
            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg font-semibold border cursor-pointer transition ${
              viewTab === 'INTL'
                ? 'bg-indigo-400 text-slate-950 border-indigo-400'
                : 'bg-slate-950 text-indigo-200 border-slate-700 hover:border-indigo-400/50'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            チャンピオンズ杯
          </button>
        </div>
      </div>

      {/* ===== リーグ順位表（D1 / D2 / D3） ===== */}
      {isLeagueTab && (() => {
        const viewDiv: DomesticDivision = viewTab;
        const standings = computeStandings(viewDiv, game.clubs, game.fixtures, game.season);
        const divClubIds = new Set(Object.values(game.clubs).filter((c) => c.division === viewDiv).map((c) => c.id));
        const divPlayers = Object.values(game.players).filter((p) => divClubIds.has(p.clubId));
        const topScorers = [...divPlayers].sort((a, b) => b.seasonGoals - a.seasonGoals || b.seasonAssists - a.seasonAssists).slice(0, 8);
        const topAssisters = [...divPlayers].sort((a, b) => b.seasonAssists - a.seasonAssists || b.seasonGoals - a.seasonGoals).slice(0, 8);

        return (
          <>
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 overflow-x-auto space-y-2">
              <div className="font-bold text-slate-200">{DIVISION_LABELS[viewDiv]}</div>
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
                    const isMe = r.clubId === myClubId;
                    const zoneBorder =
                      viewDiv === 'D1'
                        ? rank <= 4
                          ? 'border-l-4 border-l-indigo-400'
                          : rank >= 11
                          ? 'border-l-4 border-l-rose-500'
                          : rank === 10
                          ? 'border-l-4 border-l-amber-400'
                          : 'border-l-4 border-l-transparent'
                        : viewDiv === 'D2'
                        ? rank <= 2
                          ? 'border-l-4 border-l-emerald-400'
                          : rank === 3 || rank === 10
                          ? 'border-l-4 border-l-amber-400'
                          : rank >= 11
                          ? 'border-l-4 border-l-rose-500'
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
                            <span className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/20" style={{ background: r.color }} />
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
                  ? '青紫：国際大会出場圏（1〜4位） ／ 黄：D2入替戦（10位） ／ 赤：自動降格（11〜12位）'
                  : viewDiv === 'D2'
                  ? '緑：D1自動昇格（1〜2位） ／ 黄：入替戦（3位昇格PO・10位残留PO） ／ 赤：D3自動降格（11〜12位）'
                  : '緑：D2自動昇格（1〜2位） ／ 黄：D2昇格プレーオフ（3位）'}
              </div>
            </div>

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
          </>
        );
      })()}

      {/* ===== 国内カップ戦（ロイヤルカップ） ===== */}
      {viewTab === 'CUP' && (() => {
        const cup = game.cupState;
        const cupFixtures = game.fixtures.filter((f) => f.season === game.season && f.competition === 'cup');
        const stagesDesc = [...CUP_STAGE_ORDER].reverse();
        return (
          <div className="bg-slate-900 border border-amber-500/35 rounded-xl p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-800">
              <div>
                <h3 className="text-sm font-bold text-amber-300 flex items-center gap-1.5">
                  <Shield className="w-4 h-4" />
                  {DOMESTIC_CUP_NAME}（全36国内クラブ・一発勝負トーナメント）
                </h3>
                <p className="text-slate-400 mt-0.5">
                  1回戦は3部の8クラブが激突し、2回戦から全32クラブが参戦。格下ホーム＆延長・PK決着。
                </p>
              </div>
              <div className="px-3 py-1.5 rounded-lg bg-slate-950 border border-amber-500/40 text-amber-200 font-bold">
                {cup?.championName ? `王者：${cup.championName}` : `自クラブ：${getClubCupStatusLabel(game, myClubId)}`}
              </div>
            </div>

            {stagesDesc.map((st: CupStage) => {
              const list = cupFixtures.filter((f) => f.stage === st);
              if (list.length === 0) return null;
              return (
                <div key={st} className="space-y-2">
                  <div className="font-bold text-slate-200 flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-400/40 text-amber-300 font-mono text-[11px]">
                      {CUP_STAGE_LABELS[st]}
                    </span>
                    <span className="text-slate-500 text-[11px]">（{list.length}試合）</span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {list.map(renderFixtureCard)}
                  </div>
                </div>
              );
            })}
          </div>
        );
      })()}

      {/* ===== 国際大会（チャンピオンズカップ） ===== */}
      {viewTab === 'INTL' && (() => {
        const intl = game.intlState;
        const intlFixtures = game.fixtures.filter((f) => f.season === game.season && f.competition === 'intl');
        const koStages = ['F', 'SF', 'QF'] as const;
        return (
          <div className="space-y-4">
            <div className="bg-slate-900 border border-indigo-500/40 rounded-xl p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-800">
                <div>
                  <h3 className="text-sm font-bold text-indigo-300 flex items-center gap-1.5">
                    <Globe className="w-4 h-4" />
                    {INTL_CUP_NAME}（国内上位4＋海外強豪12＝全16クラブ）
                  </h3>
                  <p className="text-slate-400 mt-0.5">
                    4グループ×4クラブの総当たり後、各組上位2クラブが決勝トーナメント（ベスト8〜決勝）へ進出します。
                  </p>
                </div>
                <div className="px-3 py-1.5 rounded-lg bg-slate-950 border border-indigo-500/40 text-indigo-200 font-bold">
                  {intl?.championName ? `王者：${intl.championName}` : `自クラブ：${getClubIntlStatusLabel(game, myClubId)}`}
                </div>
              </div>

              {/* 決勝トーナメント */}
              {koStages.some((st) => intlFixtures.some((f) => f.stage === st)) && (
                <div className="space-y-3">
                  {koStages.map((st) => {
                    const list = intlFixtures.filter((f) => f.stage === st);
                    if (list.length === 0) return null;
                    return (
                      <div key={st} className="space-y-2">
                        <div className="font-bold text-indigo-200 flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded bg-indigo-500/20 border border-indigo-400/40 font-mono text-[11px]">
                            {INTL_STAGE_LABELS[st]}
                          </span>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                          {list.map(renderFixtureCard)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* グループリーグ順位表 */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {(intl?.groups ?? []).map((grp) => {
                  const rows = computeIntlGroupStandings(grp, game.clubs, game.fixtures, game.season);
                  const grpFx = intlFixtures.filter((f) => f.groupName === grp.name);
                  return (
                    <div key={grp.name} className="bg-slate-950/75 border border-slate-800 rounded-xl p-3 space-y-2">
                      <div className="font-bold text-indigo-300 font-mono">グループ {grp.name}</div>
                      <table className="w-full text-left border-collapse font-mono text-[11px] tabular-nums">
                        <thead>
                          <tr className="text-slate-500 border-b border-slate-800">
                            <th className="py-1 font-sans">クラブ</th>
                            <th className="py-1 text-right">試</th>
                            <th className="py-1 text-right">勝</th>
                            <th className="py-1 text-right">分</th>
                            <th className="py-1 text-right">敗</th>
                            <th className="py-1 text-right">差</th>
                            <th className="py-1 text-right">勝点</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/70">
                          {rows.map((r, i) => {
                            const c = game.clubs[r.clubId];
                            const isMe = r.clubId === myClubId;
                            return (
                              <tr
                                key={r.clubId}
                                className={`${i < 2 ? 'border-l-2 border-l-indigo-400' : 'border-l-2 border-l-transparent'} ${isMe ? 'bg-emerald-500/10' : ''}`}
                              >
                                <td className="py-1.5 pl-1.5 font-sans truncate max-w-[160px]">
                                  <span className={isMe ? 'font-bold text-emerald-300' : 'text-slate-200'}>
                                    {r.clubName}
                                  </span>
                                  {c?.country && c.division === 'INTL' && (
                                    <span className="ml-1 text-[9px] text-slate-500">({c.country})</span>
                                  )}
                                </td>
                                <td className="py-1.5 text-right text-slate-400">{r.played}</td>
                                <td className="py-1.5 text-right">{r.won}</td>
                                <td className="py-1.5 text-right text-slate-400">{r.drawn}</td>
                                <td className="py-1.5 text-right text-slate-400">{r.lost}</td>
                                <td className="py-1.5 text-right">{r.gd > 0 ? `+${r.gd}` : r.gd}</td>
                                <td className="py-1.5 text-right font-black text-white">{r.points}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                      <div className="space-y-1 pt-1 border-t border-slate-800/70">
                        {grpFx.map(renderFixtureCard)}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        );
      })()}

      {/* 自クラブ通算獲得タイトル */}
      {game.archives.length > 0 && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-1 border-b border-slate-800">
            <div className="font-bold text-white flex items-center gap-1.5">
              <Trophy className="w-4 h-4 text-amber-400" />
              自クラブ通算タイトル（計 {totalTitles}冠）
            </div>
            <div className="flex flex-wrap gap-2 font-mono text-[11px]">
              <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-amber-300">D1 {myTitles.d1}</span>
              <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-emerald-300">D2 {myTitles.d2}</span>
              <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-sky-300">D3 {myTitles.d3}</span>
              <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-amber-200">ロイヤル杯 {myTitles.cup}</span>
              <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-indigo-300">欧州杯 {myTitles.intl}</span>
            </div>
          </div>

          <div className="font-bold text-slate-300 pt-1">歴代シーズン記録</div>
          <div className="space-y-1.5 font-mono">
            {game.archives.map((a) => (
              <div key={a.season} className="flex flex-wrap items-center gap-x-3 gap-y-1 p-2.5 rounded bg-slate-950/70 border border-slate-800 text-[11px]">
                <span className="font-black text-white">S{a.season}</span>
                <span className="font-sans">D1: <b className="text-amber-300">{a.d1ChampionName}</b></span>
                <span className="font-sans">D2: <b className="text-emerald-300">{a.d2ChampionName}</b></span>
                {a.d3ChampionName && (
                  <span className="font-sans">D3: <b className="text-sky-300">{a.d3ChampionName}</b></span>
                )}
                {a.cupChampionName && (
                  <span className="font-sans">ロイヤル杯: <b className="text-amber-200">{a.cupChampionName}</b></span>
                )}
                {a.intlChampionName && (
                  <span className="font-sans">欧州杯: <b className="text-indigo-300">{a.intlChampionName}</b></span>
                )}
                <span className="text-slate-300">
                  自軍: {a.playerDivision} {a.playerRank}位
                  {a.playerCupResult ? ` / 杯:${a.playerCupResult}` : ''}
                  {a.playerIntlResult && a.playerIntlResult !== '不参加' ? ` / 欧:${a.playerIntlResult}` : ''}
                </span>
                <span className="font-sans text-slate-400">得点王: {a.topScorerName} ({a.topScorerGoals}G)</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
