import React, { useEffect, useState } from 'react';
import { ArrowLeftRight, Award, Briefcase, Globe, Shield, Trophy } from 'lucide-react';
import {
  CUP_STAGE_LABELS,
  CUP_STAGE_ORDER,
  INTL_CUP_NAME,
  INTL_STAGE_LABELS,
  computeIntlGroupStandings,
  getClubCupStatusLabel,
  getClubIntlStatusLabel,
} from '../engine/competitions';
import { LEAGUE_CONFIGS, LEAGUE_ORDER, formatMoney } from '../engine/constants';
import { computeStandings } from '../engine/season';
import type { CupStage, DomesticDivision, Fixture, LeagueId } from '../engine/types';
import { useGameStore } from '../store/gameStore';

type ViewTab = 'LEAGUE' | 'CUP' | 'INTL' | 'TRANSFERS';

export const LeagueView: React.FC = () => {
  const { game, setSelectedPlayerId } = useGameStore();
  const [viewTab, setViewTab] = useState<ViewTab>('LEAGUE');
  const [viewLeagueId, setViewLeagueId] = useState<LeagueId>(() => game?.activeLeagueId ?? 'ENG');
  const [viewDiv, setViewDiv] = useState<DomesticDivision>(() => {
    if (!game) return 'D3';
    const d = game.clubs[game.playerClubId].division;
    return d === 'INTL' ? 'D1' : d;
  });

  useEffect(() => {
    if (game) {
      const lg = game.activeLeagueId ?? game.clubs[game.playerClubId].leagueId ?? 'ENG';
      const d = game.clubs[game.playerClubId].division;
      setViewLeagueId(lg);
      setViewDiv(d === 'INTL' ? 'D1' : d);
    }
  }, [game?.season, game?.playerClubId, game?.activeLeagueId]);

  if (!game) return null;

  const myClubId = game.playerClubId;
  const activeLgId = game.activeLeagueId ?? game.clubs[myClubId].leagueId ?? 'ENG';
  const activeLg = LEAGUE_CONFIGS[activeLgId];
  const viewLg = LEAGUE_CONFIGS[viewLeagueId];
  const safeViewDiv: DomesticDivision = viewLg.divisions.includes(viewDiv)
    ? viewDiv
    : viewLg.divisions[0];

  const handleSelectLeague = (lgId: LeagueId) => {
    setViewLeagueId(lgId);
    const cfg = LEAGUE_CONFIGS[lgId];
    if (!cfg.divisions.includes(viewDiv)) {
      setViewDiv(cfg.divisions[0]);
    }
  };

  const renderFixtureCard = (f: Fixture) => {
    const h = game.clubs[f.homeClubId];
    const a = game.clubs[f.awayClubId];
    const isMe = f.homeClubId === myClubId || f.awayClubId === myClubId;
    const hWin = f.played && f.winnerClubId === f.homeClubId;
    const aWin = f.played && f.winnerClubId === f.awayClubId;
    const scoreTxt = f.played ? `${f.homeGoals} - ${f.awayGoals}` : 'vs';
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
          isMe ? 'bg-emerald-500/10 border-emerald-400/50' : 'bg-slate-950/70 border-slate-800'
        }`}
      >
        <div className="flex-1 min-w-0 flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full shrink-0 border border-white/20" style={{ background: h?.color }} />
          <span className={`truncate ${hWin ? 'font-bold text-white' : 'text-slate-300'}`}>
            {h?.name ?? f.homeClubId}
          </span>
          {h && (
            <span className="text-[10px] font-mono text-slate-500 shrink-0">
              ({f.competition === 'intl' ? `${h.leagueId}` : h.division})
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
              ({f.competition === 'intl' ? `${a.leagueId}` : a.division})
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
    d4: game.archives.filter((a) => a.d4ChampionId === myClubId).length,
    cup: game.archives.filter((a) => a.cupChampionId === myClubId).length,
    intl: game.archives.filter((a) => a.intlChampionId === myClubId).length,
  };
  const totalTitles = myTitles.d1 + myTitles.d2 + myTitles.d3 + myTitles.d4 + myTitles.cup + myTitles.intl;
  const activeCupClubCount = activeLg.divisions.length * 12;

  return (
    <div className="space-y-4 text-xs">
      {/* 上部ナビ：各国リーグ / 国内カップ / 国際大会 / 移籍履歴 */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900 border border-slate-800 rounded-xl p-3">
        <div className="flex items-center gap-2">
          <Trophy className="w-4 h-4 text-amber-400" />
          <span className="font-bold text-sm text-white">シーズン{game.season} 欧州6リーグ・大会・移籍記録</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button
            onClick={() => setViewTab('LEAGUE')}
            className={`px-3 py-1.5 rounded-lg font-semibold border cursor-pointer transition ${
              viewTab === 'LEAGUE'
                ? 'bg-emerald-500 text-slate-950 border-emerald-500'
                : 'bg-slate-950 text-slate-300 border-slate-700 hover:border-slate-500'
            }`}
          >
            各国リーグ順位表
          </button>
          <button
            onClick={() => setViewTab('CUP')}
            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg font-semibold border cursor-pointer transition ${
              viewTab === 'CUP'
                ? 'bg-amber-400 text-slate-950 border-amber-400'
                : 'bg-slate-950 text-amber-200 border-slate-700 hover:border-amber-400/50'
            }`}
          >
            <Shield className="w-3.5 h-3.5" />
            {activeLg.cupName}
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
          <button
            onClick={() => setViewTab('TRANSFERS')}
            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg font-semibold border cursor-pointer transition ${
              viewTab === 'TRANSFERS'
                ? 'bg-sky-400 text-slate-950 border-sky-400'
                : 'bg-slate-950 text-sky-200 border-slate-700 hover:border-sky-400/50'
            }`}
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            移籍履歴 ({game.transferLog?.length ?? 0})
          </button>
        </div>
      </div>

      {/* ===== 各国リーグ順位表（全6リーグ×各部） ===== */}
      {viewTab === 'LEAGUE' && (() => {
        const isActiveLg = viewLeagueId === activeLgId;
        const lightLg = game.lightLeagues?.[viewLeagueId];
        const standings = isActiveLg
          ? computeStandings(safeViewDiv, game.clubs, game.fixtures, game.season, viewLeagueId)
          : lightLg?.divisions[safeViewDiv]?.standings ?? [];
        const divClubIds = new Set(
          Object.values(game.clubs)
            .filter((c) => c.leagueId === viewLeagueId && c.division === safeViewDiv)
            .map((c) => c.id)
        );
        const divPlayers = Object.values(game.players).filter((p) => divClubIds.has(p.clubId));
        const topScorers = [...divPlayers].sort((a, b) => b.seasonGoals - a.seasonGoals || b.seasonAssists - a.seasonAssists).slice(0, 8);
        const topAssisters = [...divPlayers].sort((a, b) => b.seasonAssists - a.seasonAssists || b.seasonGoals - a.seasonGoals).slice(0, 8);
        const hasD2 = viewLg.divisions.includes('D2');
        const hasD3 = viewLg.divisions.includes('D3');
        const hasD4 = viewLg.divisions.includes('D4');

        return (
          <>
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 space-y-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {LEAGUE_ORDER.map((lgId) => {
                  const cfg = LEAGUE_CONFIGS[lgId];
                  const selected = viewLeagueId === lgId;
                  const isMine = lgId === activeLgId;
                  return (
                    <button
                      key={lgId}
                      onClick={() => handleSelectLeague(lgId)}
                      className={`px-2.5 py-1.5 rounded-lg border font-semibold cursor-pointer transition inline-flex items-center gap-1.5 ${
                        selected
                          ? 'bg-slate-100 text-slate-950 border-white font-bold'
                          : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-600'
                      }`}
                    >
                      <span>{cfg.name}</span>
                      <span className="font-mono text-[10px] opacity-75">{cfg.shortName}</span>
                      {isMine && (
                        <span className={`px-1 rounded text-[9px] font-bold ${selected ? 'bg-emerald-600 text-white' : 'bg-emerald-500/20 text-emerald-300'}`}>
                          指揮中
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {viewLg.divisions.map((d) => (
                    <button
                      key={d}
                      onClick={() => setViewDiv(d)}
                      className={`px-3 py-1 rounded-md border font-semibold cursor-pointer transition ${
                        safeViewDiv === d
                          ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                          : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-600'
                      }`}
                    >
                      {viewLg.divisionLabels[d] ?? d}（{d}）
                    </button>
                  ))}
                </div>
                <div className="text-[11px] text-slate-400 flex flex-wrap items-center gap-2">
                  <span>欧州杯出場枠：上位{viewLg.intlSlots}位</span>
                  <span>／</span>
                  <span>
                    {viewLg.cupName}：
                    {isActiveLg
                      ? game.cupState?.championName
                        ? `王者 ${game.cupState.championName}`
                        : '開催中'
                      : lightLg?.cupChampionName
                      ? `王者 ${lightLg.cupChampionName}`
                      : '開催中'}
                  </span>
                </div>
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 overflow-x-auto space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-slate-200">
                  {viewLg.name}・{viewLg.divisionLabels[safeViewDiv] ?? safeViewDiv}（{safeViewDiv}）
                </div>
                {!isActiveLg && (
                  <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px]">
                    他リーグ結果
                  </span>
                )}
              </div>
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
                      safeViewDiv === 'D1'
                        ? rank <= viewLg.intlSlots
                          ? 'border-l-4 border-l-indigo-400'
                          : hasD2 && rank >= 11
                          ? 'border-l-4 border-l-rose-500'
                          : hasD2 && rank === 10
                          ? 'border-l-4 border-l-amber-400'
                          : 'border-l-4 border-l-transparent'
                        : safeViewDiv === 'D2'
                        ? rank <= 2
                          ? 'border-l-4 border-l-emerald-400'
                          : rank === 3 || (hasD3 && rank === 10)
                          ? 'border-l-4 border-l-amber-400'
                          : hasD3 && rank >= 11
                          ? 'border-l-4 border-l-rose-500'
                          : 'border-l-4 border-l-transparent'
                        : safeViewDiv === 'D3'
                        ? rank <= 2
                          ? 'border-l-4 border-l-emerald-400'
                          : rank === 3 || (hasD4 && rank === 10)
                          ? 'border-l-4 border-l-amber-400'
                          : hasD4 && rank >= 11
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
                {safeViewDiv === 'D1'
                  ? hasD2
                    ? `青紫：チャンピオンズ杯出場圏（1〜${viewLg.intlSlots}位） ／ 黄：D2入替戦（10位） ／ 赤：自動降格（11〜12位）`
                    : `青紫：チャンピオンズ杯出場圏（1〜${viewLg.intlSlots}位） ／ 1部単独リーグのため降格なし`
                  : safeViewDiv === 'D2'
                  ? hasD3
                    ? '緑：D1自動昇格（1〜2位） ／ 黄：入替戦（3位昇格PO・10位残留PO） ／ 赤：D3自動降格（11〜12位）'
                    : '緑：D1自動昇格（1〜2位） ／ 黄：D1昇格プレーオフ（3位）'
                  : safeViewDiv === 'D3'
                  ? hasD4
                    ? '緑：D2自動昇格（1〜2位） ／ 黄：入替戦（3位昇格PO・10位残留PO） ／ 赤：D4自動降格（11〜12位）'
                    : '緑：D2自動昇格（1〜2位） ／ 黄：D2昇格プレーオフ（3位）'
                  : '緑：D3自動昇格（1〜2位） ／ 黄：D3昇格プレーオフ（3位）'}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-2">
                <div className="font-bold text-white flex items-center gap-1.5 pb-1 border-b border-slate-800">
                  <Award className="w-4 h-4 text-emerald-400" />
                  {viewLg.shortName}・{safeViewDiv} 得点ランキング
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
                  {viewLg.shortName}・{safeViewDiv} アシストランキング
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

      {/* ===== 国内カップ戦 ===== */}
      {viewTab === 'CUP' && (() => {
        const cup = game.cupState;
        const cupFixtures = game.fixtures.filter((f) => f.season === game.season && f.competition === 'cup');
        const stagesDesc = [...CUP_STAGE_ORDER].reverse();
        return (
          <div className="space-y-4">
            <div className="bg-slate-900 border border-amber-500/35 rounded-xl p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-800">
                <div>
                  <h3 className="text-sm font-bold text-amber-300 flex items-center gap-1.5">
                    <Shield className="w-4 h-4" />
                    {activeLg.cupName}（{activeLg.name}・全{activeCupClubCount}クラブ・一発勝負トーナメント）
                  </h3>
                  <p className="text-slate-400 mt-0.5">
                    {activeCupClubCount >= 48
                      ? '1回戦は3部・4部・2部下位の32クラブが激突し、2回戦から1部全12＋2部上位4の16シードが合流。格下ホーム＆延長・PK決着。'
                      : activeCupClubCount === 36
                      ? '1回戦は3部の8クラブが激突し、2回戦から全32クラブが参戦。格下ホーム＆延長・PK決着。'
                      : activeCupClubCount === 24
                      ? '1回戦は16クラブが戦い、2回戦から上位8シードが合流。格下ホーム＆延長・PK決着。'
                      : '1回戦から全12クラブが参加し、上位4シードは準々決勝から登場。格下ホーム＆延長・PK決着。'}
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

            {/* 他国の国内カップ王者 */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-2">
              <div className="font-bold text-slate-200">他国の国内カップ戦（シーズン{game.season}）</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {LEAGUE_ORDER.filter((lg) => lg !== activeLgId).map((lgId) => {
                  const cfg = LEAGUE_CONFIGS[lgId];
                  const champ = game.lightLeagues?.[lgId]?.cupChampionName;
                  return (
                    <div key={lgId} className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800 flex items-center justify-between gap-2">
                      <span className="text-slate-300 font-semibold">{cfg.cupName}（{cfg.shortName}）</span>
                      <span className={champ ? 'font-bold text-amber-300 truncate' : 'text-slate-500'}>
                        {champ ? champ : '開催中'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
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
                    {INTL_CUP_NAME}（欧州6リーグ上位計16クラブ）
                  </h3>
                  <p className="text-slate-400 mt-0.5">
                    ENG3・ESP3・GER3・ITA3・FRA2・EUR2の計16クラブが4グループに分かれ、各組上位2クラブが決勝トーナメントへ進出します。
                  </p>
                </div>
                <div className="px-3 py-1.5 rounded-lg bg-slate-950 border border-indigo-500/40 text-indigo-200 font-bold">
                  {intl?.championName ? `王者：${intl.championName}` : `自クラブ：${getClubIntlStatusLabel(game, myClubId)}`}
                </div>
              </div>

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
                                <td className="py-1.5 pl-1.5 font-sans truncate max-w-[165px]">
                                  <span className={isMe ? 'font-bold text-emerald-300' : 'text-slate-200'}>
                                    {r.clubName}
                                  </span>
                                  {c && (
                                    <span className="ml-1 text-[9px] font-mono text-slate-500">({c.leagueId})</span>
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

      {/* ===== 欧州移籍履歴 ===== */}
      {viewTab === 'TRANSFERS' && (() => {
        const logs = [...(game.transferLog ?? [])];
        const kindLabel: Record<string, { text: string; cls: string }> = {
          permanent: { text: '完全', cls: 'bg-emerald-500/20 text-emerald-300' },
          loan: { text: 'レンタル', cls: 'bg-sky-500/20 text-sky-300' },
          buy_option: { text: '買取OP', cls: 'bg-amber-500/20 text-amber-300' },
          free: { text: 'フリー', cls: 'bg-indigo-500/20 text-indigo-300' },
        };
        return (
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 overflow-x-auto space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="font-bold text-white flex items-center gap-1.5">
                <ArrowLeftRight className="w-4 h-4 text-sky-400" />
                欧州移籍履歴（直近最大120件）
              </div>
              <span className="text-slate-400 font-mono">{logs.length}件</span>
            </div>
            {logs.length === 0 ? (
              <div className="py-8 text-center text-slate-500">
                まだ成立した移籍はありません。夏・冬移籍期間に自クラブや他クラブの移籍が記録されます。
              </div>
            ) : (
              <table className="w-full text-left border-collapse min-w-[680px]">
                <thead>
                  <tr className="text-slate-400 border-b border-slate-800">
                    <th className="py-1.5 px-1.5">時期</th>
                    <th className="py-1.5 px-1.5">種別</th>
                    <th className="py-1.5 px-1.5">選手</th>
                    <th className="py-1.5 px-1.5">移籍元</th>
                    <th className="py-1.5 px-1.5">移籍先</th>
                    <th className="py-1.5 px-1.5 text-right">移籍金</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {logs.map((tr) => {
                    const k = kindLabel[tr.kind] ?? { text: tr.kind, cls: 'bg-slate-800 text-slate-300' };
                    const isMine = tr.fromClubId === myClubId || tr.toClubId === myClubId;
                    return (
                      <tr key={tr.id} className={isMine ? 'bg-emerald-500/10' : 'hover:bg-slate-800/40'}>
                        <td className="py-1.5 px-1.5 font-mono text-slate-400 whitespace-nowrap">
                          S{tr.season} {tr.window === 'summer' ? '夏' : '冬'}
                        </td>
                        <td className="py-1.5 px-1.5 whitespace-nowrap">
                          <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${k.cls}`}>{k.text}</span>
                        </td>
                        <td className="py-1.5 px-1.5 whitespace-nowrap">
                          <span className="font-mono text-emerald-400 mr-1">{tr.pos}</span>
                          <span className="font-semibold text-slate-100">{tr.playerName}</span>
                          <span className="text-slate-500 ml-1 font-mono text-[10px]">({tr.age}歳・{Math.round(tr.ovr)})</span>
                        </td>
                        <td className="py-1.5 px-1.5 text-slate-300 whitespace-nowrap">
                          {tr.fromClubName}
                          {tr.fromLeagueId && <span className="text-[10px] font-mono text-slate-500 ml-1">({tr.fromLeagueId})</span>}
                        </td>
                        <td className="py-1.5 px-1.5 text-slate-100 font-semibold whitespace-nowrap">
                          {tr.toClubName}
                          {tr.toLeagueId && <span className="text-[10px] font-mono text-slate-500 ml-1">({tr.toLeagueId})</span>}
                        </td>
                        <td className="py-1.5 px-1.5 text-right font-mono font-bold text-emerald-400 whitespace-nowrap">
                          {tr.feeEurM > 0 ? formatMoney(tr.feeEurM) : '0円'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        );
      })()}

      {/* 監督経歴 */}
      {game.managerHistory && game.managerHistory.length > 0 && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-2">
          <div className="font-bold text-white flex items-center justify-between gap-2 pb-1 border-b border-slate-800">
            <span className="inline-flex items-center gap-1.5">
              <Briefcase className="w-4 h-4 text-sky-400" />
              監督キャリア経歴
            </span>
            <span className="font-mono text-[11px] text-amber-300">現在評価：{game.managerReputation ?? 50}</span>
          </div>
          <div className="space-y-1.5 font-mono">
            {[...game.managerHistory].reverse().map((mh, idx) => (
              <div
                key={`${mh.season}_${mh.clubId}_${idx}`}
                className="flex flex-wrap items-center gap-x-3 gap-y-1 p-2 rounded bg-slate-950/70 border border-slate-800 text-[11px]"
              >
                <span className="font-black text-white">S{mh.season}</span>
                <span className="font-sans font-bold text-emerald-300">{mh.clubName}</span>
                <span className="text-slate-400">({mh.leagueId}・{mh.division})</span>
                <span className="text-slate-200">{mh.rank}位</span>
                {mh.titles.length > 0 && (
                  <span className="font-sans text-amber-300 font-semibold">獲得：{mh.titles.join(' / ')}</span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 歴代シーズン記録・自クラブ通算獲得タイトル */}
      {game.archives.length > 0 && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-1 border-b border-slate-800">
            <div className="font-bold text-white flex items-center gap-1.5">
              <Trophy className="w-4 h-4 text-amber-400" />
              現クラブ歴代タイトル（計 {totalTitles}冠）
            </div>
            <div className="flex flex-wrap gap-2 font-mono text-[11px]">
              <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-amber-300">D1 {myTitles.d1}</span>
              <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-emerald-300">D2 {myTitles.d2}</span>
              <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-sky-300">D3 {myTitles.d3}</span>
              <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-violet-300">D4 {myTitles.d4}</span>
              <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-amber-200">国内杯 {myTitles.cup}</span>
              <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-indigo-300">欧州杯 {myTitles.intl}</span>
            </div>
          </div>

          <div className="font-bold text-slate-300 pt-1">歴代シーズン記録</div>
          <div className="space-y-1.5 font-mono">
            {game.archives.map((a) => {
              const aLg = a.leagueId ? LEAGUE_CONFIGS[a.leagueId] : activeLg;
              return (
                <div key={a.season} className="flex flex-wrap items-center gap-x-3 gap-y-1 p-2.5 rounded bg-slate-950/70 border border-slate-800 text-[11px]">
                  <span className="font-black text-white">S{a.season}</span>
                  <span className="text-slate-400">[{aLg.shortName}]</span>
                  <span className="font-sans">D1: <b className="text-amber-300">{a.d1ChampionName}</b></span>
                  {a.d2ChampionName && a.d2ChampionName !== '-' && (
                    <span className="font-sans">D2: <b className="text-emerald-300">{a.d2ChampionName}</b></span>
                  )}
                  {a.d3ChampionName && (
                    <span className="font-sans">D3: <b className="text-sky-300">{a.d3ChampionName}</b></span>
                  )}
                  {a.d4ChampionName && (
                    <span className="font-sans">D4: <b className="text-violet-300">{a.d4ChampionName}</b></span>
                  )}
                  {a.cupChampionName && (
                    <span className="font-sans">{aLg.cupName}: <b className="text-amber-200">{a.cupChampionName}</b></span>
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
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
