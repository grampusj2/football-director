import { formatMoney } from "../engine/constants";
import React, { useState } from 'react';
import {
  Calendar,
  ChevronRight,
  Download,
  FastForward,
  GraduationCap,
  Newspaper,
  Sparkles,
  Trophy,
  Users,
  X,
  Zap,
} from 'lucide-react';
import {
  getClubCupStatusLabel,
  getClubIntlStatusLabel,
  getFixtureStageLabel,
  getNextUserFixture,
} from '../engine/competitions';
import { GROWTH_TYPE_LABELS, LEAGUE_CONFIGS, TEAM_TRAINING_LABELS } from '../engine/constants';
import { computeStandings } from '../engine/season';
import { getPaRank, getTransferWindowLabel, getTransferWindowStatus } from '../engine/transfer';
import type { DomesticDivision } from '../engine/types';
import { useGameStore } from '../store/gameStore';

export const HomeView: React.FC = () => {
  const {
    game,
    setActiveTab,
    setSelectedPlayerId,
    proceedToNextSeason,
    exportSaveJson,
    runAutoSim,
    setAutoRotateOnSim,
    clearAutoDigest,
  } = useGameStore();
  const [selectedYouth, setSelectedYouth] = useState<string[]>([]);
  const [targetClubId, setTargetClubId] = useState<string>('');

  if (!game) return null;
  const myClub = game.clubs[game.playerClubId];
  const activeLgId = game.activeLeagueId ?? myClub.leagueId ?? 'ENG';
  const activeLg = LEAGUE_CONFIGS[activeLgId];
  const myDomDiv: DomesticDivision = myClub.division === 'INTL' ? 'D1' : myClub.division;
  const myDivLabel = activeLg.divisionLabels[myDomDiv] ?? myDomDiv;
  const myPlayers = Object.values(game.players).filter((p) => p.clubId === myClub.id);
  const standings = computeStandings(myDomDiv, game.clubs, game.fixtures, game.season, activeLgId);
  const myRowIdx = standings.findIndex((r) => r.clubId === myClub.id);
  const myRow = standings[myRowIdx];
  const isSeasonEnd = game.round > 22 && !game.pendingEvent;
  const transferWin = getTransferWindowStatus(game.round, game.pendingEvent);

  const nextFixture = !isSeasonEnd ? getNextUserFixture(game) : undefined;
  const oppClub = nextFixture
    ? game.clubs[nextFixture.homeClubId === myClub.id ? nextFixture.awayClubId : nextFixture.homeClubId]
    : undefined;
  const isHome = nextFixture ? nextFixture.homeClubId === myClub.id : true;
  const nextComp = nextFixture?.competition ?? 'league';
  const nextCompLabel = nextFixture ? getFixtureStageLabel(nextFixture, activeLg.cupName) : '';

  const cupStatus = getClubCupStatusLabel(game, myClub.id);
  const intlStatus = getClubIntlStatusLabel(game, myClub.id);

  const injuredCount = myPlayers.filter((p) => p.injuryWeeks > 0).length;
  const tiredCount = myPlayers.filter((p) => !p.isLoanedOut && p.fatigue > 70).length;
  const avgOvr = (myPlayers.reduce((s, p) => s + p.ovr, 0) / Math.max(1, myPlayers.length)).toFixed(1);
  const graduatingU18Count = game.academyPlayers.filter((p) => p.age >= 18).length;
  const divCount = activeLg.divisions.length;
  const hasLowerDiv = activeLg.divisions.includes('D2');
  const hasD3 = activeLg.divisions.includes('D3');

  const handleDownloadJson = () => {
    const json = exportSaveJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `football_director_s${game.season}_r${game.round}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const toggleYouth = (id: string) => {
    setSelectedYouth((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const digest = game.lastAutoDigest;

  const compBadgeCls =
    nextComp === 'intl'
      ? 'bg-indigo-500/20 border-indigo-400/50 text-indigo-200'
      : nextComp === 'cup'
      ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
      : 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300';

  const cardBorderCls =
    nextComp === 'intl'
      ? 'border-indigo-500/50'
      : nextComp === 'cup'
      ? 'border-amber-500/50'
      : 'border-slate-800';

  return (
    <div className="space-y-4">
      {/* 上段ステータスカード */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5">
          <div className="text-slate-400 truncate">現在順位（{activeLg.shortName}・{myDivLabel}）</div>
          <div className="text-2xl font-black font-mono text-white mt-0.5">
            {myRowIdx + 1}位 <span className="text-sm font-normal text-slate-400">/ {Math.max(1, standings.length)}</span>
          </div>
          <div className="text-slate-400 font-mono mt-1">
            勝点 {myRow?.points ?? 0}（{myRow?.won ?? 0}勝{myRow?.drawn ?? 0}分{myRow?.lost ?? 0}敗）
          </div>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5">
          <div className="text-slate-400">国内カップ / 国際大会</div>
          <div className="mt-1 space-y-1">
            <button
              onClick={() => setActiveTab('league')}
              className="w-full flex items-center justify-between text-left hover:text-amber-300 cursor-pointer"
            >
              <span className="text-slate-400 truncate">{activeLg.cupName}</span>
              <span className="font-bold text-amber-300 truncate ml-2 shrink-0">{cupStatus}</span>
            </button>
            <button
              onClick={() => setActiveTab('league')}
              className="w-full flex items-center justify-between text-left hover:text-indigo-300 cursor-pointer"
            >
              <span className="text-slate-400 truncate">チャンピオンズ杯</span>
              <span className={`font-bold truncate ml-2 shrink-0 ${intlStatus === '不参加' ? 'text-slate-500' : 'text-indigo-300'}`}>
                {intlStatus}
              </span>
            </button>
          </div>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5">
          <div className="text-slate-400">戦力 / 移籍ウィンドウ</div>
          <div className="text-base font-bold text-emerald-400 mt-0.5 font-mono">
            OVR {avgOvr} <span className="text-[11px] font-sans font-normal text-slate-400">（負{injuredCount}・疲{tiredCount}）</span>
          </div>
          <div className="flex items-center justify-between gap-2 mt-1">
            <span
              className={`text-[11px] font-semibold truncate ${
                transferWin === 'summer'
                  ? 'text-emerald-300'
                  : transferWin === 'winter'
                  ? 'text-sky-300'
                  : 'text-slate-400'
              }`}
            >
              {getTransferWindowLabel(transferWin)}
            </span>
            <button
              onClick={() => setActiveTab('training')}
              className="text-emerald-400 hover:underline inline-flex items-center gap-0.5 shrink-0 cursor-pointer"
            >
              {TEAM_TRAINING_LABELS[myClub.weeklyTraining].label.slice(0, 4)} <ChevronRight className="w-3 h-3" />
            </button>
          </div>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 flex flex-col justify-between">
          <div>
            <div className="text-slate-400">強化予算 / クラブ名声</div>
            <div className="text-xl font-black font-mono text-sky-400 mt-0.5 flex flex-wrap items-baseline gap-x-2">
              <span>{formatMoney(myClub.budgetEurM)}</span>
              <span className="text-xs font-bold text-amber-300">クラブ名声 {myClub.reputation}</span>
            </div>
          </div>
          <div className="flex items-center justify-between gap-2 mt-1">
            <span className="text-[11px] font-mono text-slate-400">監督評価 {game.managerReputation ?? 50}</span>
            <button
              onClick={handleDownloadJson}
              className="text-slate-400 hover:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> JSON書出
            </button>
          </div>
        </div>
      </div>

      {/* オート進行ダイジェストレポート */}
      {digest && (
        <div className="bg-slate-900 border border-sky-500/40 rounded-xl p-4 space-y-3 text-xs">
          <div className="flex items-center justify-between pb-2 border-b border-slate-800">
            <div className="font-bold text-sm text-sky-300 flex items-center gap-1.5">
              <Zap className="w-4 h-4" />
              オート進行ダイジェスト（S{digest.season} 第{digest.fromRound}節〜第{digest.toRound}節）
            </div>
            <button onClick={clearAutoDigest} className="text-slate-400 hover:text-white p-1 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-4 p-3 rounded-lg bg-slate-950/80 border border-slate-800 font-mono space-y-1">
              <div className="text-slate-400 font-sans">期間成績（公式戦合算）</div>
              <div className="text-base font-black text-white">
                {digest.won}勝 {digest.drawn}分 {digest.lost}敗
                <span className="text-xs font-normal text-slate-400 ml-2">({digest.gf}得点 / {digest.ga}失点)</span>
              </div>
              <div className="text-slate-300">
                順位変動：{digest.rankBefore}位 → <b className="text-emerald-400">{digest.rankAfter}位</b>
              </div>
            </div>
            <div className="md:col-span-4 p-3 rounded-lg bg-slate-950/80 border border-slate-800 space-y-1">
              <div className="text-slate-400 font-semibold">期間中に急成長した選手 Top5</div>
              {digest.topGrowers.length === 0 ? (
                <div className="text-slate-500">大きなOVR変動なし</div>
              ) : (
                digest.topGrowers.map((g) => (
                  <button
                    key={g.id}
                    onClick={() => setSelectedPlayerId(g.id)}
                    className="w-full flex items-center justify-between hover:text-emerald-300 text-left cursor-pointer"
                  >
                    <span className="truncate">
                      <span className="font-mono text-emerald-400 mr-1">{g.pos}</span>
                      {g.name}
                      {g.isAcademy && <span className="ml-1 text-[10px] px-1 rounded bg-sky-500/20 text-sky-300">U18</span>}
                    </span>
                    <span className="font-mono text-emerald-400 font-bold shrink-0">
                      {g.ovrBefore.toFixed(0)}→{g.ovrAfter.toFixed(0)} (+{(g.ovrAfter - g.ovrBefore).toFixed(1)})
                    </span>
                  </button>
                ))
              )}
            </div>
            <div className="md:col-span-4 p-3 rounded-lg bg-slate-950/80 border border-slate-800 space-y-1">
              <div className="text-slate-400 font-semibold">主なトピック</div>
              {digest.highlights.length === 0 ? (
                <div className="text-slate-500">順調に日程を消化しました</div>
              ) : (
                digest.highlights.slice(0, 4).map((h, i) => (
                  <div key={i} className="text-slate-200 truncate">• {h}</div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* 次戦カード ＋ 高速オート進行バー（シーズン進行中） */}
      {!isSeasonEnd && nextFixture && oppClub ? (
        <div className={`bg-slate-900 border ${cardBorderCls} rounded-xl p-4 sm:p-5 space-y-4`}>
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border font-bold ${compBadgeCls}`}>
                  <Calendar className="w-3.5 h-3.5" />
                  {nextCompLabel}
                </span>
                <span className="text-slate-400">
                  SEASON {game.season} ／ {nextFixture.neutralVenue ? '中立地開催' : isHome ? 'HOME' : 'AWAY'}
                </span>
                {nextFixture.isKnockout && (
                  <span className="px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-400/40 text-rose-200 font-sans font-bold text-[10px]">
                    一発勝負（延長・PKあり）
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2.5 flex-wrap text-lg sm:text-xl font-black text-white">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3.5 h-3.5 rounded-full border border-white/20" style={{ background: isHome ? myClub.color : oppClub.color }} />
                  {isHome ? myClub.name : oppClub.name}
                </span>
                <span className="text-slate-500 text-sm">vs</span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3.5 h-3.5 rounded-full border border-white/20" style={{ background: isHome ? oppClub.color : myClub.color }} />
                  {isHome ? oppClub.name : myClub.name}
                </span>
              </div>
              <p className="text-xs text-slate-400">
                {(() => {
                  const oppPs = Object.values(game.players).filter((p) => p.clubId === oppClub.id && !p.isLoanedOut);
                  const oppAvg = oppPs.length
                    ? (oppPs.reduce((s, p) => s + p.ovr, 0) / oppPs.length).toFixed(1)
                    : oppClub.baseOvr.toFixed(1);
                  const oppLg = LEAGUE_CONFIGS[oppClub.leagueId ?? activeLgId];
                  const oppOrigin = oppClub.leagueId !== activeLgId ? `${oppLg.shortName}・${oppClub.division}` : oppClub.division;
                  return `対戦相手（${oppOrigin}）：${oppClub.desc}（${oppClub.tactics.formation} ／ 平均OVR ${oppAvg}）`;
                })()}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                onClick={() => setActiveTab('squad')}
                className="px-3.5 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-100 cursor-pointer"
              >
                戦術・編成
              </button>
              <button
                onClick={() => setActiveTab('match')}
                className={`px-5 py-2.5 rounded-lg font-bold text-sm cursor-pointer text-slate-950 ${
                  nextComp === 'intl'
                    ? 'bg-indigo-400 hover:bg-indigo-300'
                    : nextComp === 'cup'
                    ? 'bg-amber-400 hover:bg-amber-300'
                    : 'bg-emerald-500 hover:bg-emerald-400'
                }`}
              >
                試合開始 →
              </button>
            </div>
          </div>

          {/* 高速オート進行コントロール */}
          <div className="pt-3 border-t border-slate-800 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-sky-400 inline-flex items-center gap-1">
                <FastForward className="w-4 h-4" />
                高速オート進行：
              </span>
              <button
                onClick={() => runAutoSim(1)}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-sky-500 hover:text-slate-950 border border-slate-700 font-semibold transition cursor-pointer"
              >
                1試合オート
              </button>
              <button
                onClick={() => runAutoSim(5)}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-sky-500 hover:text-slate-950 border border-slate-700 font-semibold transition cursor-pointer"
              >
                5試合オート
              </button>
              <button
                onClick={() => runAutoSim(45)}
                className="px-3.5 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500 text-sky-300 hover:text-slate-950 border border-sky-500/40 font-bold transition cursor-pointer"
              >
                シーズン終了まで一括オート
              </button>
            </div>
            <label className="inline-flex items-center gap-2 text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={game.autoRotateOnSim}
                onChange={(e) => setAutoRotateOnSim(e.target.checked)}
                className="accent-emerald-500 w-3.5 h-3.5"
              />
              <span>オート時に怪我・疲労を考慮してスタメン自動ローテーション</span>
            </label>
          </div>
        </div>
      ) : (
        /* シーズン終了＆ユース昇格＆監督オファーパネル */
        <div className="bg-slate-900 border border-emerald-500/40 rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-slate-800">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-mono text-amber-400">
                <Trophy className="w-4 h-4" />
                <span>SEASON {game.season} FINISHED</span>
              </div>
              <h2 className="text-xl font-black text-white mt-0.5">
                シーズン{game.season}終了！ 最終順位：{activeLg.shortName}・{myDivLabel} {myRowIdx + 1}位（勝点 {myRow?.points ?? 0}）
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                {myDomDiv === 'D4' && myRowIdx < 2
                  ? '2位以内確定！来シーズンから3部（D3）へ自動昇格します。'
                  : myDomDiv === 'D3' && hasD3 && myRowIdx < 2
                  ? '2位以内確定！来シーズンから2部（D2）へ自動昇格します。'
                  : myDomDiv === 'D2' && myRowIdx < 2
                  ? '2位以内確定！来シーズンから1部（D1）へ自動昇格します。'
                  : myDomDiv === 'D1' && myRowIdx < activeLg.intlSlots
                  ? `${myRowIdx === 0 ? 'リーグ優勝おめでとうございます！' : `上位${activeLg.intlSlots}位以内確定！`}来季のチャンピオンズカップ出場権を獲得しました。`
                  : divCount === 1
                  ? '年次決算・欧州大会出場枠・レンタル帰還を確認して次シーズンへ進みましょう。'
                  : hasLowerDiv
                  ? '年次決算・昇降格・レンタル帰還を確認して次シーズンへ進みましょう。'
                  : '年次決算・レンタル帰還を確認して次シーズンへ進みましょう。'}
              </p>
              <div className="flex flex-wrap gap-2 mt-2 text-[11px]">
                <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-400/40 text-amber-200">
                  {activeLg.cupName}：{game.cupState?.championName ? `王者 ${game.cupState.championName}` : cupStatus}（自クラブ：{cupStatus}）
                </span>
                <span className="px-2 py-0.5 rounded bg-indigo-500/15 border border-indigo-400/40 text-indigo-200">
                  チャンピオンズ杯：{game.intlState?.championName ? `王者 ${game.intlState.championName}` : intlStatus}（自クラブ：{intlStatus}）
                </span>
              </div>
              {graduatingU18Count > 0 && !targetClubId && (
                <button
                  onClick={() => setActiveTab('academy')}
                  className="mt-2 inline-flex items-center gap-1 text-xs text-amber-300 hover:underline cursor-pointer"
                >
                  <GraduationCap className="w-4 h-4" />
                  注意：アカデミーに今季卒業となる18歳選手が{graduatingU18Count}名います（昇格確認へ →）
                </button>
              )}
            </div>
            <button
              onClick={() => {
                const moveId = targetClubId && targetClubId !== myClub.id ? targetClubId : undefined;
                proceedToNextSeason(moveId ? [] : selectedYouth, moveId);
                setSelectedYouth([]);
                setTargetClubId('');
              }}
              className={`px-5 py-2.5 rounded-lg font-bold text-sm shrink-0 cursor-pointer text-slate-950 ${
                targetClubId && targetClubId !== myClub.id
                  ? 'bg-amber-400 hover:bg-amber-300'
                  : 'bg-emerald-500 hover:bg-emerald-400'
              }`}
            >
              {targetClubId && targetClubId !== myClub.id
                ? `${game.clubs[targetClubId]?.name ?? '新クラブ'} へ移籍して S${game.season + 1} 開幕へ →`
                : `続投・決算してシーズン${game.season + 1}開幕へ →`}
            </button>
          </div>

          {/* 監督就任オファー（任意移籍・解任なし） */}
          {game.managerOffers && game.managerOffers.length > 0 && (
            <div className="space-y-2 pb-2 border-b border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-amber-300">
                  監督就任オファー（現監督評価：{game.managerReputation ?? 50}）
                </div>
                <span className="text-[11px] text-slate-400">
                  国内外のクラブから届いたオファーを受諾すると来季から指揮権が移行します（続投も自由）
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
                <div
                  onClick={() => setTargetClubId('')}
                  className={`p-3 rounded-lg border cursor-pointer transition ${
                    !targetClubId
                      ? 'bg-emerald-500/15 border-emerald-400'
                      : 'bg-slate-950/70 border-slate-800 hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-white">{myClub.name}（続投）</span>
                    <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">現クラブ</span>
                  </div>
                  <div className="text-slate-400 mt-1">
                    {activeLg.name}・{myDivLabel} ／ 名声 {myClub.reputation}
                  </div>
                  <div className="text-slate-300 mt-1">そのままチーム強化・育成を継続します。</div>
                </div>
                {game.managerOffers.map((off) => {
                  const selected = targetClubId === off.clubId;
                  const offLg = LEAGUE_CONFIGS[off.leagueId];
                  const isAbroad = off.leagueId !== activeLgId;
                  return (
                    <div
                      key={off.id}
                      onClick={() => setTargetClubId(off.clubId)}
                      className={`p-3 rounded-lg border cursor-pointer transition ${
                        selected
                          ? 'bg-amber-500/15 border-amber-400'
                          : 'bg-slate-950/70 border-slate-800 hover:border-slate-600'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-white truncate">{off.clubName}</span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                            isAbroad
                              ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-400/40'
                              : 'bg-sky-500/20 text-sky-300 border border-sky-400/40'
                          }`}
                        >
                          {isAbroad ? '海外移籍' : '国内移籍'}
                        </span>
                      </div>
                      <div className="text-slate-400 mt-1 font-mono">
                        {offLg.name}・{offLg.divisionLabels[off.division] ?? off.division} ／ 名声 {off.reputation}
                      </div>
                      <div className="flex items-center justify-between mt-1 font-mono text-slate-300">
                        <span>予算 <b className="text-sky-400">{formatMoney(off.budgetEurM)}</b></span>
                        <span className="text-slate-400 font-sans">目標: {off.expectation}</span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-1 leading-snug">{off.reason}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {!targetClubId && (
            <div className="space-y-2">
              <div className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-emerald-400" />
                オフシーズン特別昇格枠（HG対象・即トップ加入させたい選手を選択）
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
                {game.youthCandidates.map((yp) => {
                  const checked = selectedYouth.includes(yp.id);
                  const paRank = getPaRank(yp.potentialAbility);
                  return (
                    <div
                      key={yp.id}
                      onClick={() => toggleYouth(yp.id)}
                      className={`p-3 rounded-lg border cursor-pointer transition ${
                        checked
                          ? 'bg-emerald-500/15 border-emerald-400'
                          : 'bg-slate-950/70 border-slate-800 hover:border-slate-600'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-white">
                          <span className="font-mono text-emerald-400 mr-1.5">{yp.mainPosition}</span>
                          {yp.name}
                        </span>
                        <span className="font-mono font-bold text-sky-400">OVR {Math.round(yp.ovr)}</span>
                      </div>
                      <div className="text-slate-400 mt-1">
                        {yp.age}歳 / {yp.heightCm}cm / {yp.archetype}
                      </div>
                      <div className="flex items-center justify-between mt-1.5 font-mono text-slate-300">
                        <span>潜在評価: <b className="text-amber-400">{paRank}</b> (PA {yp.potentialAbility})</span>
                        <span>{GROWTH_TYPE_LABELS[yp.growthType]}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 下段：クラブニュース＋注目選手 */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
        <div className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-2.5">
          <div className="font-bold text-slate-200 flex items-center gap-1.5 pb-2 border-b border-slate-800">
            <Newspaper className="w-4 h-4 text-sky-400" />
            クラブニュース・レポート
          </div>
          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {game.news.slice(0, 18).map((n) => (
              <div key={n.id} className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800/80">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-100">{n.title}</span>
                  <span className="font-mono text-slate-500 shrink-0">S{n.season} 第{n.round}節</span>
                </div>
                <p className="text-slate-400 mt-0.5">{n.detail}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-2.5">
          <div className="font-bold text-slate-200 flex items-center gap-1.5 pb-2 border-b border-slate-800">
            <Users className="w-4 h-4 text-emerald-400" />
            自クラブ主力選手（クリックで20能力詳細）
          </div>
          <div className="space-y-1.5">
            {[...myPlayers]
              .sort((a, b) => b.ovr - a.ovr)
              .slice(0, 6)
              .map((p) => (
                <button
                  key={p.id}
                  onClick={() => setSelectedPlayerId(p.id)}
                  className="w-full text-left flex items-center justify-between p-2 rounded-lg bg-slate-950/70 hover:bg-slate-800 border border-slate-800 transition cursor-pointer"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="px-1.5 py-0.5 rounded bg-slate-800 font-mono font-bold text-emerald-400">{p.mainPosition}</span>
                    <span className="font-medium text-slate-100 truncate">{p.name}</span>
                    <span className="text-slate-500 font-mono">{p.age}歳</span>
                  </div>
                  <div className="font-mono flex items-center gap-2 shrink-0">
                    <span className="text-slate-400">{p.seasonGoals}G {p.seasonAssists}A</span>
                    <span className="font-bold text-white">OVR {Math.round(p.ovr)}</span>
                  </div>
                </button>
              ))}
          </div>
        </div>
      </div>
    </div>
  );
};
