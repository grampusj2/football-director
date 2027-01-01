import React, { useEffect } from 'react';
import {
  Briefcase,
  Check,
  Dumbbell,
  GraduationCap,
  Home,
  LogOut,
  PlayCircle,
  Shield,
  Trophy,
  Users,
} from 'lucide-react';
import { getPendingEventLabel } from './engine/competitions';
import { LEAGUE_CONFIGS } from './engine/leagues';
import { getTransferWindowStatus } from './engine/transfer';
import { type NavTab, useGameStore } from './store/gameStore';
import { saveActiveMatchStorage } from './store/saveStorage';
import { AcademyView } from './ui/AcademyView';
import { ClubLogo } from './ui/ClubLogo';
import { HomeView } from './ui/HomeView';
import { LeagueView } from './ui/LeagueView';
import { MatchView } from './ui/MatchView';
import { PlayerDetailModal } from './ui/PlayerDetailModal';
import { RosterView } from './ui/RosterView';
import { SquadTacticsView } from './ui/SquadTacticsView';
import { TitleScreen } from './ui/TitleScreen';
import { TrainingView } from './ui/TrainingView';
import { TransferView } from './ui/TransferView';

export const App: React.FC = () => {
  const { game, hydrating, activeSlot, activeTab, setActiveTab, returnToTitle, hydrateFromBackup } = useGameStore();

  useEffect(() => {
    void hydrateFromBackup();
    const flushMatch = () => {
      const m = useGameStore.getState().activeMatch;
      if (m) saveActiveMatchStorage(m);
    };
    window.addEventListener('pagehide', flushMatch);
    window.addEventListener('beforeunload', flushMatch);
    return () => {
      window.removeEventListener('pagehide', flushMatch);
      window.removeEventListener('beforeunload', flushMatch);
    };
  }, [hydrateFromBackup]);

  if (!game && hydrating) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-200 flex items-center justify-center p-4">
        <div className="bg-slate-900 border border-slate-800 rounded-2xl px-6 py-5 text-center space-y-2 shadow-xl">
          <div className="text-sm font-black tracking-wide text-white">FOOTBALL DIRECTOR</div>
          <div className="text-xs text-slate-400">データベースからセーブデータを読み込み中...</div>
        </div>
      </div>
    );
  }

  if (!game) {
    return <TitleScreen />;
  }

  const myClub = game.clubs[game.playerClubId];
  const activeLg = LEAGUE_CONFIGS[game.activeLeagueId ?? myClub.leagueId ?? 'ENG'];
  const prospectCount = game.academyProspects.length;
  const offerCount = game.incomingOffers.length;
  const hasMidweek = Boolean(game.pendingEvent);
  const transferWin = getTransferWindowStatus(game.round, game.pendingEvent);
  const progressText = game.pendingEvent
    ? getPendingEventLabel(game.pendingEvent, activeLg.cupName)
    : game.round <= 22
    ? `第${game.round}節`
    : 'オフシーズン';

  const navItems: { id: NavTab; label: string; icon: React.ReactNode; badge?: number; badgeColor?: string; dot?: boolean }[] = [
    { id: 'home', label: 'ホーム', icon: <Home className="w-4 h-4" /> },
    { id: 'squad', label: '戦術・編成', icon: <Shield className="w-4 h-4" /> },
    { id: 'roster', label: '選手一覧', icon: <Users className="w-4 h-4" /> },
    { id: 'training', label: '育成・練習', icon: <Dumbbell className="w-4 h-4" /> },
    { id: 'academy', label: 'アカデミー', icon: <GraduationCap className="w-4 h-4" />, badge: prospectCount, badgeColor: 'bg-emerald-500 text-slate-950' },
    { id: 'transfer', label: '移籍・経営', icon: <Briefcase className="w-4 h-4" />, badge: offerCount, badgeColor: 'bg-amber-400 text-slate-950' },
    { id: 'league', label: '大会・順位', icon: <Trophy className="w-4 h-4" /> },
    { id: 'match', label: hasMidweek ? 'カップ戦へ' : '試合へ', icon: <PlayCircle className="w-4 h-4" />, dot: hasMidweek },
  ];

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 pb-20 md:pb-6">
      {/* 上部バー */}
      <header className="sticky top-0 z-30 bg-slate-900/95 backdrop-blur border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-3 sm:px-5 h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <ClubLogo
              name={myClub.name}
              shortName={myClub.shortName}
              color={myClub.color}
              accent={myClub.accent}
              logo={myClub.logo}
              size={34}
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="font-bold text-sm text-white truncate">{myClub.name}</span>
                {transferWin !== 'closed' && (
                  <span
                    className={`hidden sm:inline-flex shrink-0 px-1.5 py-0.5 rounded text-[9px] font-bold ${
                      transferWin === 'summer'
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                        : 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                    }`}
                  >
                    {transferWin === 'summer' ? '夏移籍期間' : '冬移籍期間'}
                  </span>
                )}
              </div>
              <div className="text-xs font-mono text-slate-400 truncate">
                Season {game.season} ／{' '}
                <span className={hasMidweek ? 'text-amber-300 font-semibold' : ''}>{progressText}</span>（{activeLg.shortName}・{myClub.division}）
              </div>
            </div>
          </div>

          {/* デスクトップ用ナビ */}
          <nav className="hidden md:flex items-center gap-1 overflow-x-auto">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition whitespace-nowrap cursor-pointer ${
                    active
                      ? item.id === 'match'
                        ? hasMidweek
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-emerald-500 text-slate-950'
                        : 'bg-slate-800 text-white border border-slate-700'
                      : item.id === 'match'
                      ? hasMidweek
                        ? 'text-amber-300 hover:bg-amber-500/15'
                        : 'text-emerald-400 hover:bg-emerald-500/15'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                  {item.badge ? (
                    <span className={`px-1.5 py-0.2 rounded-full font-mono text-[10px] font-black ${item.badgeColor}`}>
                      {item.badge}
                    </span>
                  ) : item.dot ? (
                    <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" />
                  ) : null}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-1.5 shrink-0">
            <span
              title={`スロット${activeSlot}へ自動保存され、リロードしてもそのまま復帰します`}
              className="hidden lg:inline-flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-500/10 border border-emerald-500/25 text-[10px] font-semibold text-emerald-300"
            >
              <Check className="w-3 h-3" />
              Slot {activeSlot} 自動保存
            </span>
            <button
              onClick={returnToTitle}
              title="タイトルへ戻る（進行状況は自動保存されます）"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">タイトル</span>
            </button>
          </div>
        </div>
      </header>

      {/* メインコンテンツ */}
      <main className="max-w-7xl mx-auto px-3 sm:px-5 py-4">
        {activeTab === 'home' && <HomeView />}
        {activeTab === 'squad' && <SquadTacticsView />}
        {activeTab === 'roster' && <RosterView />}
        {activeTab === 'training' && <TrainingView />}
        {activeTab === 'academy' && <AcademyView />}
        {activeTab === 'transfer' && <TransferView />}
        {activeTab === 'league' && <LeagueView />}
        {activeTab === 'match' && <MatchView />}
      </main>

      {/* モバイル下部固定タブバー */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-slate-900/95 backdrop-blur border-t border-slate-800 flex overflow-x-auto">
        {navItems.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              className={`relative flex-1 min-w-[60px] flex flex-col items-center justify-center py-2 text-[10px] font-medium cursor-pointer ${
                active ? (item.dot ? 'text-amber-300' : 'text-emerald-400') : 'text-slate-400'
              }`}
            >
              {item.icon}
              <span className="mt-0.5 whitespace-nowrap">{item.label}</span>
              {item.badge ? (
                <span className={`absolute top-1 right-2 px-1 rounded-full font-mono text-[9px] font-black ${item.badgeColor}`}>
                  {item.badge}
                </span>
              ) : item.dot ? (
                <span className="absolute top-1.5 right-3 w-2 h-2 rounded-full bg-amber-400" />
              ) : null}
            </button>
          );
        })}
      </nav>

      {/* 選手詳細モーダル */}
      <PlayerDetailModal />
    </div>
  );
};
export default App;
