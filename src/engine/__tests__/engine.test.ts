import { describe, expect, it } from 'vitest';
import { getNextUserFixture } from '../competitions';
import { createInitialClubsAndPlayers, generatePlayer } from '../generator';
import { processWeeklyPlayerDevelopment } from '../growth';
import { simulateFixtureFast } from '../match';
import { commitRoundResults, computeStandings, createNewGame, startNextSeason } from '../season';

function pearson(xs: number[], ys: number[]): number {
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0, dx = 0, dy = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i] - mx) * (ys[i] - my);
    dx += (xs[i] - mx) ** 2;
    dy += (ys[i] - my) ** 2;
  }
  return num / Math.sqrt(dx * dy);
}

describe('Football Director Engine — 仕様書準拠テスト', () => {
  it('初期ワールド生成：6リーグ156クラブ（ENG4部制）・3,360名・短縮名規約・HG枠・身長相関が仕様基準を満たす', () => {
    const { clubs, players } = createInitialClubsAndPlayers();
    const clubList = Object.values(clubs);
    const playerList = Object.values(players);

    expect(clubList.length).toBe(156);
    expect(clubList.filter((c) => c.leagueId === 'ENG').length).toBe(48);
    expect(clubList.filter((c) => c.leagueId === 'ENG' && c.division === 'D4').length).toBe(12);
    expect(clubList.filter((c) => c.leagueId === 'ESP').length).toBe(24);
    expect(clubList.filter((c) => c.leagueId === 'GER').length).toBe(24);
    expect(clubList.filter((c) => c.leagueId === 'ITA').length).toBe(24);
    expect(clubList.filter((c) => c.leagueId === 'FRA').length).toBe(24);
    expect(clubList.filter((c) => c.leagueId === 'EUR').length).toBe(12);
    expect(playerList.length).toBe(3360); // 選択ENG 48×25=1200 + 他5カ国 108×20=2160

    // 重複ID/名称ゼロ & 短縮名規約（中黒は最大1つ・末尾にFC/SC等の二重付与なし）
    const idSet = new Set(clubList.map((c) => c.id));
    const nameSet = new Set(clubList.map((c) => c.name));
    expect(idSet.size).toBe(156);
    expect(nameSet.size).toBe(156);
    for (const c of clubList) {
      expect((c.name.match(/・/g) || []).length).toBeLessThanOrEqual(1);
      expect(/・.*(FC|SC|CF|AC|AS)$/.test(c.name)).toBe(false);
    }

    // 選択国ENG全48クラブは25名・HG枠10名以上、他国108クラブは20名
    for (const c of clubList) {
      const sq = playerList.filter((p) => p.clubId === c.id);
      if (c.leagueId === 'ENG') {
        expect(sq.length).toBe(25);
        expect(sq.filter((p) => p.isHomegrown).length).toBeGreaterThanOrEqual(10);
      } else {
        expect(sq.length).toBe(20);
      }
    }

    // GK/CB vs WG/OMF の身長差 > +8cm
    const tall = playerList.filter((p) => p.mainPosition === 'GK' || p.mainPosition === 'CB');
    const short = playerList.filter((p) => p.mainPosition === 'WG' || p.mainPosition === 'OMF');
    const avgTall = tall.reduce((s, p) => s + p.heightCm, 0) / tall.length;
    const avgShort = short.reduce((s, p) => s + p.heightCm, 0) / short.length;
    expect(avgTall - avgShort).toBeGreaterThan(8);

    // 身長と空中戦の正相関（同ポジション内で検証）
    const cfs = Array.from({ length: 200 }, (_, i) =>
      generatePlayer({ clubId: 'test', number: i + 1, mainPosition: 'CF', targetOVR: 74, age: 24, region: 'ENG' })
    );
    const rAerial = pearson(cfs.map((p) => p.heightCm), cfs.map((p) => p.attributes.aerial));
    const rAgility = pearson(cfs.map((p) => p.heightCm), cfs.map((p) => p.attributes.agility));
    expect(rAerial).toBeGreaterThan(0.4);
    expect(rAgility).toBeLessThan(-0.25);
  });

  it('成長・衰退モデル：30代でフィジカル低下・メンタル維持、先発起用がベンチ外より伸びる', () => {
    const { clubs } = createInitialClubsAndPlayers();
    const club = clubs['emkg'];
    club.facilities.trainingLv = 3;

    // 1. 先発 vs ベンチ外（18歳 PA85 を3シーズン比較）
    const pStarter = generatePlayer({ clubId: club.id, number: 10, mainPosition: 'CMF', targetOVR: 66, age: 18, region: 'ENG', forcePA: 85 });
    pStarter.growthType = 'standard';
    const pBench = structuredClone(pStarter);
    pBench.id = 'bench_clone';

    for (let s = 1; s <= 3; s++) {
      for (let r = 1; r <= 22; r++) {
        processWeeklyPlayerDevelopment({ player: pStarter, club, playedMinutes: 90, matchRating: 7.2, season: s, round: r, isPlayerClub: false, newsOut: [] });
        processWeeklyPlayerDevelopment({ player: pBench, club, playedMinutes: 0, season: s, round: r, isPlayerClub: false, newsOut: [] });
      }
      pStarter.age++;
      pBench.age++;
    }
    expect(pStarter.ovr).toBeGreaterThan(pBench.ovr + 2);

    // 2. 31歳→35歳でフィジカルは明確に低下するがメンタルは維持される
    const vet = generatePlayer({ clubId: club.id, number: 7, mainPosition: 'WG', targetOVR: 78, age: 30, region: 'ENG', forcePA: 78 });
    vet.growthType = 'standard';
    const initSpeed = vet.attributes.speed;
    const initVision = vet.attributes.vision;
    for (let age = 30; age <= 34; age++) {
      vet.age = age;
      for (let r = 1; r <= 22; r++) {
        processWeeklyPlayerDevelopment({ player: vet, club, playedMinutes: 75, matchRating: 6.8, season: 1, round: r, isPlayerClub: false, newsOut: [] });
      }
    }
    expect(vet.attributes.speed).toBeLessThan(initSpeed - 4);
    expect(vet.attributes.vision).toBeGreaterThanOrEqual(initVision);
  });

  it('3シーズン連続自動進行：ENG4部制全22節・カップ戦・国際大会・昇降格・得点分布が破綻なく動作する', () => {
    let state = createNewGame('stkp'); // ENG D4クラブから開始
    let totalGoals = 0;
    let totalMatches = 0;

    for (let s = 1; s <= 3; s++) {
      expect(state.season).toBe(s);
      let guard = 0;
      while ((state.round <= 22 || state.pendingEvent !== null) && guard < 60) {
        guard++;
        const myFx = getNextUserFixture(state)!;
        expect(myFx).toBeDefined();
        const myMatch = simulateFixtureFast(myFx, state.clubs, state.players);
        state = commitRoundResults(state, myMatch);
      }
      expect(state.round).toBe(23);
      expect(state.pendingEvent).toBeNull();

      const d1 = computeStandings('D1', state.clubs, state.fixtures, s, 'ENG');
      const d2 = computeStandings('D2', state.clubs, state.fixtures, s, 'ENG');
      const d3 = computeStandings('D3', state.clubs, state.fixtures, s, 'ENG');
      const d4 = computeStandings('D4', state.clubs, state.fixtures, s, 'ENG');
      expect(d1.length).toBe(12);
      expect(d2.length).toBe(12);
      expect(d3.length).toBe(12);
      expect(d4.length).toBe(12);
      expect(d1.every((row) => row.played === 22)).toBe(true);
      expect(d2.every((row) => row.played === 22)).toBe(true);
      expect(d3.every((row) => row.played === 22)).toBe(true);
      expect(d4.every((row) => row.played === 22)).toBe(true);

      const leagueFx = state.fixtures.filter(
        (f) => f.season === s && f.played && (!f.competition || f.competition === 'league')
      );
      expect(leagueFx.length).toBe(528); // 22節 × 24試合（ENG D1/D2/D3/D4）
      expect(state.cupState.championId).toBeTruthy();
      expect(state.intlState.championId).toBeTruthy();

      for (const f of leagueFx) {
        totalGoals += (f.homeGoals || 0) + (f.awayGoals || 0);
        totalMatches++;
      }

      // ユース候補1名昇格して次シーズンへ
      expect(state.youthCandidates.length).toBeGreaterThanOrEqual(3);
      state = startNextSeason(state, [state.youthCandidates[0].id]);

      const arch = state.archives[0];
      expect(arch.d3ChampionId).toBeTruthy();
      expect(arch.d4ChampionId).toBeTruthy();
      expect(arch.cupChampionId).toBeTruthy();
      expect(arch.intlChampionId).toBeTruthy();
    }

    const avgGoals = totalGoals / totalMatches;
    expect(avgGoals).toBeGreaterThan(2.15);
    expect(avgGoals).toBeLessThan(3.4);
    expect(state.archives.length).toBe(3);
  });

  it('高速一括オート進行＆アカデミーU-18成長＆スカウト発掘が正常に連動する', async () => {
    const { autoSimulateRounds } = await import('../season');
    const { upgradeClubFacility } = await import('../transfer');

    let state = createNewGame('emkg');
    expect(state.academyPlayers.length).toBe(6);
    expect(state.transferMarket.length).toBe(10);
    expect(state.transferMarket.filter((c) => c.isFreeAgent && c.askingEurM === 0).length).toBe(2);

    // アカデミースカウトを派遣して1シーズンまるごと一括オート進行
    const initialU18Ovr = state.academyPlayers.reduce((s, p) => s + p.ovr, 0) / state.academyPlayers.length;
    state.academyMissions.push({ id: 'm1', region: 'ENG', style: 'speedster', weeksLeft: 2 });

    state = autoSimulateRounds(state, 45);
    expect(state.round).toBe(23);
    expect(state.pendingEvent).toBeNull();
    expect(state.lastAutoDigest).not.toBeNull();
    expect(state.lastAutoDigest!.won + state.lastAutoDigest!.drawn + state.lastAutoDigest!.lost).toBeGreaterThanOrEqual(22);
    expect(state.lastAutoDigest!.seasonFinished).toBe(true);

    // アカデミースカウトが完了して原石を持ち帰り、U-18在籍生が成長していること
    expect(state.academyMissions.length).toBe(0);
    expect(state.academyProspects.length).toBeGreaterThanOrEqual(2);
    const afterU18Ovr = state.academyPlayers.reduce((s, p) => s + p.ovr, 0) / state.academyPlayers.length;
    expect(afterU18Ovr).toBeGreaterThan(initialU18Ovr + 1.5);

    // 施設投資テスト
    const club = state.clubs[state.playerClubId];
    club.budgetEurM = 100;
    const prevLv = club.facilities.youthLv;
    const up = upgradeClubFacility(club, 'youthLv');
    expect(up.ok).toBe(true);
    expect(club.facilities.youthLv).toBe(prevLv + 1);
  });

  it('ランダム生成した新クラブでENG(D4〜D1)/ESP/EURに156クラブ構成で就任でき、移行後も156クラブを維持する', async () => {
    const { generateRandomClubMaster } = await import('../constants');
    const { migrateGameState } = await import('../../store/gameStore');
    const cases: Array<{ leagueId: 'ENG' | 'ESP' | 'EUR'; div: 'D1' | 'D2' | 'D3' | 'D4' }> = [
      { leagueId: 'ENG', div: 'D4' },
      { leagueId: 'ENG', div: 'D3' },
      { leagueId: 'ENG', div: 'D2' },
      { leagueId: 'ENG', div: 'D1' },
      { leagueId: 'ESP', div: 'D2' },
      { leagueId: 'EUR', div: 'D1' },
    ];
    for (const { leagueId, div } of cases) {
      const custom = generateRandomClubMaster(div, leagueId);
      const state = createNewGame(custom.id, custom);
      expect(state.playerClubId).toBe(custom.id);
      expect(state.activeLeagueId).toBe(leagueId);
      expect(state.clubs[custom.id].name).toBe(custom.name);
      expect(Object.keys(state.clubs).length).toBe(156);
      expect(Object.values(state.clubs).filter((c) => c.leagueId === leagueId && c.division === div).length).toBe(12);
      expect(Object.values(state.players).filter((p) => p.clubId === custom.id).length).toBe(25);
      const roundTripped = migrateGameState(state);
      expect(Object.keys(roundTripped.clubs).length).toBe(156);
      expect(Object.values(roundTripped.clubs).filter((c) => c.leagueId === leagueId && c.division === div).length).toBe(12);
    }
  });

  it('師弟関係サニタイズと移籍適正価格・決定論PAレンジが仕様どおり動作する', async () => {
    const { sanitizeMentoringPairs } = await import('../growth');
    const { evalTransferPrice, getPaRank, getScoutedPaInfo } = await import('../transfer');

    const state = createNewGame('emkg');
    const club = state.clubs['emkg'];
    const squad = Object.values(state.players).filter((p) => p.clubId === club.id);
    const [p1, p2, p3, p4, p5, p6, p7, p8] = squad;
    // 師匠(28歳以上)・弟子(22歳以下)の有効条件を満たすよう年齢を明示設定
    p1.age = 30; p5.age = 29; p7.age = 31; p3.age = 30;
    p2.age = 20; p6.age = 19; p8.age = 21; p4.age = 20;

    // 退団・レンタル・自己ペア・重複・上限3超をまとめて投入
    p4.isLoanedOut = true;
    club.mentoringPairs = [
      { id: 'ghost', mentorId: 'missing_id', menteeId: p2.id },
      { id: 'loaned', mentorId: p3.id, menteeId: p4.id },
      { id: 'self', mentorId: p1.id, menteeId: p1.id },
      { id: 'valid1', mentorId: p1.id, menteeId: p2.id },
      { id: 'dup_mentor', mentorId: p1.id, menteeId: p5.id },
      { id: 'dup_id', mentorId: p5.id, menteeId: p6.id },
      { id: 'valid2', mentorId: p5.id, menteeId: p6.id },
      { id: 'valid3', mentorId: p7.id, menteeId: p8.id },
    ];
    // dup_id と valid2 が同一メンター重複にならないようID衝突ケースも別途確認
    club.mentoringPairs[5] = { id: 'valid1', mentorId: p3.id, menteeId: p5.id };

    const cleaned = sanitizeMentoringPairs(club, state.players);
    expect(cleaned.length).toBe(3);
    expect(cleaned.map((x) => x.id)).toEqual(['valid1', 'valid2', 'valid3']);

    // p2 が23歳に達したら自動卒業（除外）されること
    p2.age = 23;
    const afterGrad = sanitizeMentoringPairs({ ...club, mentoringPairs: cleaned }, state.players);
    expect(afterGrad.length).toBe(2);
    expect(afterGrad.some((x) => x.id === 'valid1')).toBe(false);
    p2.age = 20;

    // p1 を擬似引退（削除）すれば valid1 も消えて2組になる
    delete state.players[p1.id];
    const afterRetire = sanitizeMentoringPairs({ ...club, mentoringPairs: cleaned }, state.players);
    expect(afterRetire.length).toBe(2);

    // 適正価格判定（購入側・売却オファー側）
    expect(evalTransferPrice(85, 100, 'buy').label).toBe('超割安');
    expect(evalTransferPrice(92, 100, 'buy').label).toBe('割安');
    expect(evalTransferPrice(100, 100, 'buy').label).toBe('適正価格');
    expect(evalTransferPrice(112, 100, 'buy').label).toBe('やや割高');
    expect(evalTransferPrice(125, 100, 'buy').label).toBe('割高');
    expect(evalTransferPrice(130, 100, 'offer').label).toBe('超高額・売り時');
    expect(evalTransferPrice(112, 100, 'offer').label).toBe('好条件');
    expect(evalTransferPrice(100, 100, 'offer').label).toBe('適正価格');
    expect(evalTransferPrice(88, 100, 'offer').label).toBe('安め');

    // スカウトPAレンジは同一選手で決定論的に安定する
    const lv1a = getScoutedPaInfo(p2, 1);
    const lv1b = getScoutedPaInfo(p2, 1);
    expect(lv1a).toEqual(lv1b);
    expect(lv1a.exact).toBe(false);
    expect(lv1a.rank).toBe(getPaRank(p2.potentialAbility));
    const lv3 = getScoutedPaInfo(p2, 3);
    expect(lv3.exact).toBe(true);
    expect(lv3.pa).toBe(Math.round(p2.potentialAbility));
  });

  it('おすすめ戦術診断・交代時OVR再計算・週次メンタリング・地域別スカウト設定が正常動作する', async () => {
    const { recommendFormationAndTactics } = await import('../tactics');
    const { createLiveMatch, executeSubstitution } = await import('../match');
    const { applyWeeklyMentoringBoost } = await import('../growth');
    const { REGION_CONFIG, REGION_UNLOCK_LV } = await import('../constants');

    // 1. 極端な編成でおすすめフォーメーション＆理由が返ること
    const threeBackSquad = [
      generatePlayer({ clubId: 't', number: 1, mainPosition: 'GK', targetOVR: 78, age: 26, region: 'ENG' }),
      generatePlayer({ clubId: 't', number: 2, mainPosition: 'CB', targetOVR: 80, age: 25, region: 'ENG' }),
      generatePlayer({ clubId: 't', number: 3, mainPosition: 'CB', targetOVR: 79, age: 26, region: 'ENG' }),
      generatePlayer({ clubId: 't', number: 4, mainPosition: 'CB', targetOVR: 78, age: 24, region: 'ENG' }),
      generatePlayer({ clubId: 't', number: 5, mainPosition: 'WB', targetOVR: 79, age: 24, region: 'ENG' }),
      generatePlayer({ clubId: 't', number: 6, mainPosition: 'WB', targetOVR: 79, age: 25, region: 'ENG' }),
      generatePlayer({ clubId: 't', number: 7, mainPosition: 'DMF', targetOVR: 78, age: 26, region: 'WEU' }),
      generatePlayer({ clubId: 't', number: 8, mainPosition: 'CMF', targetOVR: 78, age: 25, region: 'WEU' }),
      generatePlayer({ clubId: 't', number: 9, mainPosition: 'OMF', targetOVR: 80, age: 24, region: 'WEU' }),
      generatePlayer({ clubId: 't', number: 10, mainPosition: 'CF', targetOVR: 82, age: 24, region: 'SAM' }),
      generatePlayer({ clubId: 't', number: 11, mainPosition: 'CF', targetOVR: 80, age: 23, region: 'SAM' }),
    ];
    const rec3 = recommendFormationAndTactics(threeBackSquad);
    expect(['3-5-2', '5-3-2']).toContain(rec3.preset.formation);
    expect(rec3.topFormations.length).toBe(3);
    expect(rec3.reasons.length).toBeGreaterThanOrEqual(3);

    // 2. 交代時にCFをGKスロットへ入れたら適性OVRが約0.35倍に再計算されること
    const state = createNewGame('emkg');
    const fx = state.fixtures.find((f) => f.season === 1 && f.round === 1 && (f.homeClubId === 'emkg' || f.awayClubId === 'emkg'))!;
    const match = createLiveMatch(fx, state.clubs, state.players);
    const side = match.homeClubId === 'emkg' ? 'home' : 'away';
    const bench = side === 'home' ? match.hBench : match.aBench;
    const cfIdx = bench.findIndex((p) => p.mainPosition !== 'GK');
    expect(cfIdx).toBeGreaterThanOrEqual(0);
    const beforeOvr = bench[cfIdx].ovr;
    const ok = executeSubstitution(match, side, 0, cfIdx); // slot 0 = GK
    expect(ok).toBe(true);
    const subIn = (side === 'home' ? match.hXI : match.aXI)[0];
    expect(subIn.slotPos).toBe('GK');
    expect(subIn.ovr).toBeLessThan(beforeOvr * 0.45);

    // 3. 週次メンタリングブーストで弟子の経験値・能力が増えること
    const club = state.clubs['emkg'];
    const mentor = generatePlayer({ clubId: club.id, number: 30, mainPosition: 'CMF', targetOVR: 80, age: 31, region: 'EAS' });
    mentor.professionalism = 9;
    mentor.attributes.composure = 90;
    mentor.attributes.vision = 90;
    mentor.attributes.positioning = 90;
    const mentee = generatePlayer({ clubId: club.id, number: 31, mainPosition: 'CMF', targetOVR: 64, age: 18, region: 'ENG' });
    mentee.attributes.composure = 55;
    mentee.attributes.vision = 55;
    mentee.attributes.positioning = 55;
    state.players[mentor.id] = mentor;
    state.players[mentee.id] = mentee;
    club.mentoringPairs = [{ id: 'mp_t', mentorId: mentor.id, menteeId: mentee.id }];
    const expBefore = mentee.attributeExp.composure;
    applyWeeklyMentoringBoost(club, state.players);
    expect(mentee.attributeExp.composure + (mentee.attributes.composure - 55) * 100).toBeGreaterThan(expBefore);

    // 4. 全7地域にスカウト費用・PA/天才補正・メリット/デメリットが設定されていること
    for (const r of Object.keys(REGION_UNLOCK_LV) as (keyof typeof REGION_CONFIG)[]) {
      const cfg = REGION_CONFIG[r];
      expect(cfg.scoutCostEurM).toBeGreaterThan(0);
      expect(cfg.merit.length).toBeGreaterThan(0);
      expect(cfg.demerit.length).toBeGreaterThan(0);
    }
    expect(REGION_CONFIG.AFR.paBonus).toBeGreaterThan(REGION_CONFIG.ENG.paBonus);
    expect(REGION_CONFIG.AFR.scoutCostEurM).toBeGreaterThan(REGION_CONFIG.ENG.scoutCostEurM);
  });

  it('スカウト地域文言に内部数値・倍率が露出せず、強化ライブ試合（連続シーケンス・AT・ライブ指示・自動交代）が動作する', async () => {
    const { REGION_CONFIG, REGION_UNLOCK_LV } = await import('../constants');
    const { createLiveMatch, stepMatchMinute, applyLiveTactics, formatMatchMinute } = await import('../match');

    for (const r of Object.keys(REGION_UNLOCK_LV) as (keyof typeof REGION_CONFIG)[]) {
      const cfg = REGION_CONFIG[r];
      expect(cfg.tendency.length).toBeGreaterThan(0);
      expect(cfg.merit).not.toMatch(/[+\-]\d|[%％倍]|cm/);
      expect(cfg.demerit).not.toMatch(/[+\-]\d|[%％倍]|cm/);
    }

    const state = createNewGame('emkg');
    const fx = state.fixtures.find((f) => f.season === 1 && f.round === 1 && (f.homeClubId === 'emkg' || f.awayClubId === 'emkg'))!;
    const match = createLiveMatch(fx, state.clubs, state.players);
    const userSide = match.homeClubId === 'emkg' ? 'home' : 'away';
    expect(match.addedTime).toBeGreaterThanOrEqual(2);
    expect(match.addedTime).toBeLessThanOrEqual(4);
    expect(formatMatchMinute(92)).toBe("90+2'");

    // 試合開始＋ライブ監督指示（姿勢・プレス）
    stepMatchMinute(match, { userSide, autoSubUser: true, nowMs: 1000, tickDurationMs: 380 });
    expect((match.playSeq || []).length).toBeGreaterThanOrEqual(2);
    expect(match.headline).toBeTruthy();

    applyLiveTactics(match, userSide, { mentality: 'attacking', press: 'high' });
    expect(userSide === 'home' ? match.hMentality : match.aMentality).toBe('attacking');
    expect((userSide === 'home' ? match.hTac : match.aTac).press).toBe('high');

    // 自動交代ON＋ハイライト有効のままアディショナルタイム終了までノンストップ進行
    let now = 2000;
    let seenClips = 0;
    while (!match.finished) {
      now += 400;
      stepMatchMinute(match, {
        userSide,
        autoSubUser: true,
        nowMs: now,
        tickDurationMs: 380,
        enableHighlights: true,
        highlightSpeedMul: 0.8,
      });
      if (match.activeHighlight) {
        seenClips++;
        expect(match.activeHighlight.frames.length).toBeGreaterThanOrEqual(4);
        expect(match.activeHighlight.frames[0].hPos.length).toBe(11);
        expect(match.activeHighlight.frames[0].aPos.length).toBe(11);
        expect(match.activeHighlight.frames[0].caption).toBeTruthy();
      }
    }
    expect(match.minute).toBe(90 + (match.addedTime || 0));
    expect(match.logs.some((l) => l.type === 'ft')).toBe(true);
    expect(seenClips).toBeGreaterThanOrEqual(2);
    // ユーザー側でも自動交代が1回以上発動していること（高プレスで疲労が進むため）
    const subsLeft = userSide === 'home' ? match.hSubsLeft : match.aSubsLeft;
    expect(subsLeft).toBeLessThan(5);

    // seasonStartPaが全選手に初期化され、通常時は今シーズンPA差分が0であること
    for (const p of Object.values(state.players)) {
      expect(p.seasonStartPa).toBe(p.potentialAbility);
    }
  });

  it('FC26準拠の厳選29スキル体系・固有レア名称24種・旧セーブ移行・新師弟継承ルール・ビルドアップ戦術が正常動作する', async () => {
    const {
      SKILL_DEFS,
      applyInheritedSkill,
      countPlusSkills,
      getInheritableSkillOptions,
      getMentoringInheritRate,
      getSkillPower,
      normalizeSkills,
      toPlusSkill,
    } = await import('../skills');
    const { calcTacticModifier, calcTeamLineRatings, createLiveMatch } = await import('../match');
    const { generateAcademyProspect } = await import('../academy');

    // 厳選29種（負傷癖なし）・hasPlus 24種すべてに固有rareNameがあり「＋」を含まない
    expect(SKILL_DEFS.length).toBe(29);
    expect(SKILL_DEFS.some((d) => d.name === '負傷癖')).toBe(false);
    const plusDefs = SKILL_DEFS.filter((d) => d.hasPlus);
    expect(plusDefs.length).toBe(24);
    const rareNames = plusDefs.map((d) => d.rareName);
    expect(rareNames.every((rn) => Boolean(rn) && !rn!.includes('＋'))).toBe(true);
    expect(new Set(rareNames).size).toBe(24);
    expect(toPlusSkill('高精度')).toBe('スナイパー');

    // 旧スキル名および旧`*＋`表記の自動移行＆銀金重複のレア統合
    const migrated = normalizeSkills(['決定機の鬼', '高精度＋', '無尽蔵の肺', 'キャプテンシー', '決定機の鬼']);
    expect(migrated).toEqual(['スナイパー', '容赦なし', 'リーダーシップ']);

    // 自然生成は4個上限かつレア(金)は限られた選手のみ
    const state = createNewGame('emkg');
    const allP = Object.values(state.players);
    for (const p of allP) {
      expect(p.skills.length).toBeLessThanOrEqual(4);
    }
    const goldHolders = allP.filter((p) => countPlusSkills(p.skills) > 0);
    expect(goldHolders.length).toBeGreaterThan(0);
    expect(goldHolders.length).toBeLessThan(allP.length * 0.25);

    // 師弟関係：弟子が4個所持でも上限なしで継承可／下位未所持でも直接レア継承でき、下位所持の方が高確率
    const mentorSkills = ['スナイパー', '針穴の魔術師', '鋭いパス', 'リーダーシップ'];
    const menteeSkills = ['高精度', '迅速', 'トラッパー', 'ティキタカ'];
    const opts = getInheritableSkillOptions(mentorSkills, menteeSkills);
    const upgradeOpt = opts.find((o) => o.kind === 'upgrade_plus');
    const directOpt = opts.find((o) => o.baseName === '鋭いパス' && o.kind === 'from_plus');
    const normalOpt = opts.find((o) => o.kind === 'trait');
    expect(upgradeOpt).toBeTruthy();
    expect(directOpt).toBeTruthy();
    expect(normalOpt).toBeTruthy();

    // 確率順序：下位未所持レア < 下位所持レア < 通常/特性（同系統・異系統とも）
    expect(getMentoringInheritRate('from_plus', true)).toBeLessThan(getMentoringInheritRate('upgrade_plus', true));
    expect(getMentoringInheritRate('upgrade_plus', true)).toBeLessThan(getMentoringInheritRate('normal', true));
    expect(getMentoringInheritRate('from_plus', false)).toBeLessThan(getMentoringInheritRate('upgrade_plus', false));
    expect(getMentoringInheritRate('upgrade_plus', false)).toBeLessThan(getMentoringInheritRate('normal', false));

    // from_plus は下位未所持でも直接レアスキルが付与されること（ロール値に依らない）
    const afterDirect = applyInheritedSkill(menteeSkills, directOpt!, 0.99);
    expect(afterDirect.directPlus).toBe(true);
    expect(afterDirect.gainedSkill).toBe('針穴の魔術師');
    expect(afterDirect.nextSkills).toContain('針穴の魔術師');
    expect(afterDirect.nextSkills.length).toBe(5);

    // upgrade_plus は下位スキルをレアスキルに昇格・置換すること
    const afterUpgrade = applyInheritedSkill(afterDirect.nextSkills, upgradeOpt!, 0.99);
    expect(afterUpgrade.upgraded).toBe(true);
    expect(afterUpgrade.nextSkills).toContain('スナイパー');
    expect(afterUpgrade.nextSkills).not.toContain('高精度');
    expect(afterUpgrade.nextSkills.length).toBe(5);

    // ビルドアップ戦術差（short vs direct）
    const baseTac = { formation: '4-3-3' as const, attack: 'balanced' as const, route: 'balanced' as const, line: 'mid' as const, press: 'mid' as const, build: 'short' as const, lineupIds: [], benchIds: [] };
    const highPressOpp = { ...baseTac, press: 'high' as const };
    const shortMod = calcTacticModifier(baseTac, highPressOpp);
    const directMod = calcTacticModifier({ ...baseTac, build: 'direct' }, highPressOpp);
    expect(shortMod.mid).toBeGreaterThan(directMod.mid);
    expect(directMod.att).toBeGreaterThan(shortMod.att);

    // 非線形パワー係数（通常1.0 vs レア2.8）＆ラインレーティングでの優位性
    expect(getSkillPower(['高精度'], '高精度')).toBe(1.0);
    expect(getSkillPower(['スナイパー'], '高精度')).toBe(2.8);
    const fx = state.fixtures.find((f) => f.season === 1 && f.round === 1)!;
    const lm = createLiveMatch(fx, state.clubs, state.players);
    const xiBase = lm.hXI.map((p) => ({ ...p, skills: [] as string[] }));
    const xiSilver = xiBase.map((p, i) => (i === 9 ? { ...p, skills: ['高精度'] } : p));
    const xiGold = xiBase.map((p, i) => (i === 9 ? { ...p, skills: ['スナイパー'] } : p));
    const rBase = calcTeamLineRatings(xiBase, baseTac, baseTac);
    const rSilver = calcTeamLineRatings(xiSilver, baseTac, baseTac);
    const rGold = calcTeamLineRatings(xiGold, baseTac, baseTac);
    expect(rSilver.att).toBeGreaterThan(rBase.att);
    expect(rGold.att - rBase.att).toBeGreaterThan((rSilver.att - rBase.att) * 2.5);

    // アカデミーからもごく稀にレア(金)持ちが誕生し得る（多数試行で検証）
    let academyGoldCount = 0;
    for (let i = 0; i < 400; i++) {
      const pr = generateAcademyProspect({
        clubId: 'emkg',
        region: 'SAM',
        style: 'technician',
        youthLv: 5,
        scoutLv: 5,
        round: 1,
      });
      if (countPlusSkills(pr.player.skills) > 0) academyGoldCount++;
    }
    expect(academyGoldCount).toBeGreaterThan(0);
    expect(academyGoldCount).toBeLessThan(80);
  });

  it('初期ポジション帯バランスと二重確定・二重シーズン進行ガードが正常動作する', () => {
    const state = createNewGame('emkg');
    const allP = Object.values(state.players);
    const fws = allP.filter((p) => p.mainPosition === 'CF' || p.mainPosition === 'WG');
    const dfs = allP.filter((p) => p.mainPosition === 'CB' || p.mainPosition === 'SB');
    const gks = allP.filter((p) => p.mainPosition === 'GK');
    const fwAvg = fws.reduce((s, p) => s + p.ovr, 0) / fws.length;
    const dfAvg = dfs.reduce((s, p) => s + p.ovr, 0) / dfs.length;
    const gkAvg = gks.reduce((s, p) => s + p.ovr, 0) / gks.length;
    expect(Math.abs(fwAvg - dfAvg)).toBeLessThan(3.5);
    expect(Math.abs(gkAvg - dfAvg)).toBeLessThan(3.5);

    // 節終了前のstartNextSeasonは何もしない
    const earlyNext = startNextSeason(state, []);
    expect(earlyNext.season).toBe(1);
    expect(earlyNext.round).toBe(1);

    // 同一fixtureへの二重commitRoundResultsは無視される
    const fx = state.fixtures.find(
      (f) => f.season === 1 && f.round === 1 && (f.homeClubId === state.playerClubId || f.awayClubId === state.playerClubId)
    )!;
    const m = simulateFixtureFast(fx, state.clubs, state.players);
    const after1 = commitRoundResults(state, m);
    expect(after1.round).toBe(2);
    const after2 = commitRoundResults(after1, m);
    expect(after2.round).toBe(2);
  });

  it('30シーズン長期耐久検証：144クラブ破綻0・人数/GK安全網・セーブ容量<12MB・全6リーグOVR/金/得点率安定', async () => {
    const { autoSimulateRounds } = await import('../season');
    const { countPlusSkills } = await import('../skills');
    const { LEAGUE_CONFIGS, LEAGUE_ORDER } = await import('../constants');

    const t0 = Date.now();
    let g = createNewGame('emkg');
    let totalGoals = 0;
    let totalMatches = 0;
    let lastJsonKB = 0;
    const ovrSnap: Record<string, number> = {};
    let lastGold = 0;

    for (let s = 1; s <= 30; s++) {
      g = autoSimulateRounds(g, 45);
      expect(g.round).toBe(23);
      expect(g.pendingEvent).toBeNull();

      const allP = Object.values(g.players);
      const myClub = g.clubs[g.playerClubId];
      const myPs = allP.filter((p) => p.clubId === myClub.id && !p.isLoanedOut);
      expect(myPs.length).toBeGreaterThanOrEqual(16);
      expect(myPs.filter((p) => p.mainPosition === 'GK').length).toBeGreaterThanOrEqual(1);

      const leagueFx = g.fixtures.filter(
        (f) => f.season === s && f.played && (!f.competition || f.competition === 'league')
      );
      expect(leagueFx.length).toBe(528);
      expect(g.cupState.championId).toBeTruthy();
      expect(g.intlState.championId).toBeTruthy();

      // 非選択5カ国の軽量リーグも12クラブ×全22節消化済みであること
      for (const lgId of LEAGUE_ORDER) {
        if (lgId === g.activeLeagueId) continue;
        const ll = g.lightLeagues[lgId];
        expect(ll).toBeDefined();
        expect(ll!.cupChampionId).toBeTruthy();
        for (const div of LEAGUE_CONFIGS[lgId].divisions) {
          const st = ll!.divisions[div]?.standings ?? [];
          expect(st.length).toBe(12);
          expect(st.every((row) => row.played === 22)).toBe(true);
        }
      }

      const byClub = new Map<string, typeof allP>();
      for (const p of allP) {
        const arr = byClub.get(p.clubId);
        if (arr) arr.push(p);
        else byClub.set(p.clubId, [p]);
      }
      for (const c of Object.values(g.clubs)) {
        if (c.id === myClub.id) continue;
        const cps = byClub.get(c.id) ?? [];
        if (c.leagueId === g.activeLeagueId) {
          expect(cps.length).toBeGreaterThanOrEqual(18);
          expect(cps.length).toBeLessThanOrEqual(27);
        } else {
          expect(cps.length).toBeGreaterThanOrEqual(18);
          expect(cps.length).toBeLessThanOrEqual(24);
        }
        expect(cps.filter((p) => p.mainPosition === 'GK').length).toBeGreaterThanOrEqual(1);
      }

      if (s >= 20) {
        for (const f of leagueFx) {
          totalGoals += (f.homeGoals || 0) + (f.awayGoals || 0);
          totalMatches++;
        }
      }

      if (s === 30) {
        const jsonKB = new TextEncoder().encode(JSON.stringify(g)).length / 1024;
        lastJsonKB = jsonKB;
        const meanOvr = (lgId: string, div: string) => {
          const ids = new Set(Object.values(g.clubs).filter((c) => c.leagueId === lgId && c.division === div).map((c) => c.id));
          const ps = allP.filter((p) => ids.has(p.clubId));
          return ps.reduce((a, p) => a + p.ovr, 0) / Math.max(1, ps.length);
        };
        ovrSnap.ENG_D1 = meanOvr('ENG', 'D1');
        ovrSnap.ENG_D2 = meanOvr('ENG', 'D2');
        ovrSnap.ENG_D3 = meanOvr('ENG', 'D3');
        ovrSnap.ENG_D4 = meanOvr('ENG', 'D4');
        ovrSnap.ESP_D1 = meanOvr('ESP', 'D1');
        ovrSnap.GER_D1 = meanOvr('GER', 'D1');
        ovrSnap.ITA_D1 = meanOvr('ITA', 'D1');
        ovrSnap.FRA_D1 = meanOvr('FRA', 'D1');
        ovrSnap.EUR_D1 = meanOvr('EUR', 'D1');
        const meanRep = (lgId: string, div: string) => {
          const cs = Object.values(g.clubs).filter((c) => c.leagueId === lgId && c.division === div);
          return cs.reduce((a, c) => a + (c.reputation ?? 60), 0) / Math.max(1, cs.length);
        };
        ovrSnap.REP_ENG_D1 = meanRep('ENG', 'D1');
        ovrSnap.REP_ENG_D2 = meanRep('ENG', 'D2');
        ovrSnap.REP_ENG_D3 = meanRep('ENG', 'D3');
        ovrSnap.REP_ENG_D4 = meanRep('ENG', 'D4');
        ovrSnap.REP_ESP_D1 = meanRep('ESP', 'D1');
        ovrSnap.REP_EUR_D1 = meanRep('EUR', 'D1');
        lastGold = allP.filter((p) => countPlusSkills(p.skills) > 0).length;
      }

      g = startNextSeason(g, []);
    }

    const elapsedMs = Date.now() - t0;
    const avgGoalsLate = totalGoals / totalMatches;
    console.info(
      `[30S-v5] time=${elapsedMs}ms json=${lastJsonKB.toFixed(1)}KB ` +
        `ENG=${ovrSnap.ENG_D1.toFixed(2)}/${ovrSnap.ENG_D2.toFixed(2)}/${ovrSnap.ENG_D3.toFixed(2)}/${ovrSnap.ENG_D4.toFixed(2)} ` +
        `REP=${ovrSnap.REP_ENG_D1.toFixed(1)}/${ovrSnap.REP_ENG_D2.toFixed(1)}/${ovrSnap.REP_ENG_D3.toFixed(1)}/${ovrSnap.REP_ENG_D4.toFixed(1)} ` +
        `ESP=${ovrSnap.ESP_D1.toFixed(2)} GER=${ovrSnap.GER_D1.toFixed(2)} ITA=${ovrSnap.ITA_D1.toFixed(2)} ` +
        `FRA=${ovrSnap.FRA_D1.toFixed(2)} EUR=${ovrSnap.EUR_D1.toFixed(2)} ` +
        `gold=${lastGold} goals=${avgGoalsLate.toFixed(2)} tlog=${g.transferLog.length}`
    );
    expect(elapsedMs).toBeLessThan(160000);
    expect(lastJsonKB).toBeLessThan(12000);
    expect(ovrSnap.ENG_D1).toBeGreaterThanOrEqual(73);
    expect(ovrSnap.ENG_D1).toBeLessThanOrEqual(84);
    expect(ovrSnap.ENG_D2).toBeGreaterThanOrEqual(65);
    expect(ovrSnap.ENG_D2).toBeLessThanOrEqual(76);
    expect(ovrSnap.ENG_D3).toBeGreaterThanOrEqual(57);
    expect(ovrSnap.ENG_D3).toBeLessThanOrEqual(69);
    expect(ovrSnap.ENG_D4).toBeGreaterThanOrEqual(51);
    expect(ovrSnap.ENG_D4).toBeLessThanOrEqual(63);
    // 30シーズン経過後も名声の階層秩序（D1 > D2 > D3 > D4）と適正レンジを維持
    expect(ovrSnap.REP_ENG_D1).toBeGreaterThanOrEqual(72);
    expect(ovrSnap.REP_ENG_D1).toBeLessThanOrEqual(92);
    expect(ovrSnap.REP_ENG_D2).toBeGreaterThanOrEqual(56);
    expect(ovrSnap.REP_ENG_D2).toBeLessThanOrEqual(74);
    expect(ovrSnap.REP_ENG_D3).toBeGreaterThanOrEqual(44);
    expect(ovrSnap.REP_ENG_D3).toBeLessThanOrEqual(62);
    expect(ovrSnap.REP_ENG_D4).toBeGreaterThanOrEqual(34);
    expect(ovrSnap.REP_ENG_D4).toBeLessThanOrEqual(52);
    expect(ovrSnap.REP_ENG_D1).toBeGreaterThan(ovrSnap.REP_ENG_D2 + 5);
    expect(ovrSnap.REP_ENG_D2).toBeGreaterThan(ovrSnap.REP_ENG_D3 + 5);
    expect(ovrSnap.REP_ENG_D3).toBeGreaterThan(ovrSnap.REP_ENG_D4 + 4);
    expect(ovrSnap.REP_ESP_D1).toBeGreaterThanOrEqual(70);
    expect(ovrSnap.REP_ESP_D1).toBeLessThanOrEqual(92);
    expect(ovrSnap.REP_EUR_D1).toBeGreaterThanOrEqual(65);
    expect(ovrSnap.REP_EUR_D1).toBeLessThanOrEqual(88);
    for (const k of ['ESP_D1', 'GER_D1', 'ITA_D1', 'FRA_D1', 'EUR_D1']) {
      expect(ovrSnap[k]).toBeGreaterThanOrEqual(71);
      expect(ovrSnap[k]).toBeLessThanOrEqual(85);
    }
    expect(lastGold).toBeGreaterThanOrEqual(30);
    expect(avgGoalsLate).toBeGreaterThanOrEqual(2.0);
    expect(avgGoalsLate).toBeLessThanOrEqual(3.2);
  }, 180000);

  it('日本・東亜(EAS)の日韓名前分離と移籍市場の調査・ウォッチリスト・交渉・他クラブ引き抜きが正常動作する', async () => {
    const { generatePlayer } = await import('../generator');
    const {
      evaluateMarketNegotiation,
      evaluateRivalTransferBid,
      generateTransferMarket,
      getScoutedOvrInfo,
      mergeMarketWithWatchlist,
    } = await import('../transfer');

    // 1. EAS名前プール：漢字（日本）とカタカナ（韓国）が絶対に混在しないこと
    const hasKanji = (s: string) => /[\u4e00-\u9fff]/.test(s);
    const hasKatakana = (s: string) => /[\u30a0-\u30ff]/.test(s);
    let jpCount = 0;
    let krCount = 0;
    for (let i = 0; i < 200; i++) {
      const p = generatePlayer({ clubId: 'mkt', number: 1, mainPosition: 'CMF', targetOVR: 72, age: 22, region: 'EAS' });
      const k = hasKanji(p.name);
      const kata = hasKatakana(p.name);
      expect(k && kata).toBe(false);
      if (k) {
        expect(p.name).toContain(' ');
        jpCount++;
      } else {
        expect(kata).toBe(true);
        expect(p.name).toContain('・');
        krCount++;
      }
    }
    expect(jpCount).toBeGreaterThan(80);
    expect(krCount).toBeGreaterThan(20);

    // 2. 縮小版世界移籍市場（10名・フリー2名含む）＆スカウトLv.1の決定論的推定OVR範囲
    const mkt = generateTransferMarket(2, 'D1');
    expect(mkt.length).toBe(10);
    expect(mkt.filter((c) => c.isFreeAgent && c.askingEurM === 0).length).toBe(2);
    const c0 = mkt.find((c) => !c.isFreeAgent) ?? mkt[0];
    const info1a = getScoutedOvrInfo(c0.player, 1);
    const info1b = getScoutedOvrInfo(c0.player, 1);
    expect(info1a).toEqual(info1b);
    expect(info1a.exact).toBe(false);
    expect(Math.round(c0.player.ovr)).toBeGreaterThanOrEqual(info1a.min);
    expect(Math.round(c0.player.ovr)).toBeLessThanOrEqual(info1a.max);
    expect(getScoutedOvrInfo(c0.player, 2).exact).toBe(true);

    // 3. ウォッチリスト保持マージ
    const watched = mkt.slice(0, 3).map((c) => ({ ...c, watchlisted: true }));
    const fresh = generateTransferMarket(2, 'D1');
    const merged = mergeMarketWithWatchlist([...watched, ...mkt.slice(3)], fresh);
    for (const w of watched) {
      expect(merged.some((m) => m.id === w.id && m.watchlisted)).toBe(true);
    }

    // 4. 市場値引き交渉＆他クラブ引き抜きオファー評価
    const neg = evaluateMarketNegotiation(c0, 12, 3);
    expect(['accepted', 'counter', 'rejected']).toContain(neg.outcome);
    expect(neg.finalPriceEurM).toBeLessThanOrEqual(c0.askingEurM);

    const g = createNewGame('emkg');
    expect(g.freeScoutsLeft).toBeGreaterThanOrEqual(1);
    expect(g.clubScoutLevels).toEqual({});
    const rivalClub = Object.values(g.clubs).find((cl) => cl.id !== 'emkg' && cl.leagueId === 'ENG' && cl.division === 'D2')!;
    const rivalSquad = Object.values(g.players).filter((pl) => pl.clubId === rivalClub.id && !pl.isAcademy && !pl.isLoanedOut);
    const rivalPlayer = rivalSquad.find((pl) => pl.mainPosition !== 'GK')!;
    const bidRes = evaluateRivalTransferBid({
      player: rivalPlayer,
      sellerClub: rivalClub,
      buyerClub: g.clubs['emkg'],
      sellerSquad: rivalSquad,
      offerEurM: 200,
      scoutLv: 3,
    });
    expect(typeof bidRes.accepted).toBe('boolean');
    expect(bidRes.reason).toBeTruthy();
  });

  it('ロイヤルカップ（48クラブ）・チャンピオンズカップ構成とノックアウト延長戦・PK決着が正常動作する', async () => {
    const { autoSimulateRounds } = await import('../season');
    const { createLiveMatch, stepMatchMinute } = await import('../match');

    let state = createNewGame('emkg');
    // 初期カップ構成（シード16＋R1 16試合32クラブ＝計48クラブ）
    expect(state.cupState.byeClubIds.length).toBe(16);
    expect(state.cupState.activeClubIds.length).toBe(48);
    const r1Fx = state.fixtures.filter((f) => f.competition === 'cup' && f.stage === 'R1');
    expect(r1Fx.length).toBe(16);

    // 初期国際大会構成（4グループ×4クラブ、GS1〜GS3計24試合）
    expect(state.intlState.groups.length).toBe(4);
    expect(state.intlState.groups.every((grp) => grp.clubIds.length === 4)).toBe(true);
    const gsFx = state.fixtures.filter((f) => f.competition === 'intl');
    expect(gsFx.length).toBe(24);

    // 1シーズン通し進行で両大会の王者が決まること
    state = autoSimulateRounds(state, 45);
    expect(state.cupState.currentStage).toBe('DONE');
    expect(state.cupState.championId).toBeTruthy();
    expect(state.intlState.currentStage).toBe('DONE');
    expect(state.intlState.championId).toBeTruthy();

    // ノックアウト試合：90分同点→延長戦(+交代枠1)→120分同点→PK決着
    const g2 = createNewGame('emkg');
    const koFx = {
      ...g2.fixtures.find((f) => f.competition === 'cup' && f.stage === 'R1')!,
      isKnockout: true,
      neutralVenue: true,
    };
    const m = createLiveMatch(koFx, g2.clubs, g2.players);
    const regEnd = 90 + (m.addedTime || 0);
    while (m.minute < regEnd - 1) {
      stepMatchMinute(m, { userSide: 'home', autoSubUser: false, nowMs: 0, enableHighlights: false });
    }
    const subsBeforeET = m.hSubsLeft;
    m.hGoals = 1;
    m.aGoals = 1;
    const origRandom = Math.random;
    Math.random = () => 0.99;
    try {
      stepMatchMinute(m, { userSide: 'home', autoSubUser: false, nowMs: 0, enableHighlights: false });
      expect(m.extraTime).toBe(true);
      expect(m.finished).toBe(false);
      expect(m.hSubsLeft).toBe(subsBeforeET + 1);

      const etEnd = 120 + (m.addedTimeET || 0);
      while (m.minute < etEnd) {
        stepMatchMinute(m, { userSide: 'home', autoSubUser: false, nowMs: 0, enableHighlights: false });
      }
      expect(m.finished).toBe(true);
      expect(m.penalties).toBeTruthy();
      expect(m.penalties!.homeScore).not.toBe(m.penalties!.awayScore);
      expect(m.penalties!.kicks.length).toBeGreaterThanOrEqual(6);
      expect([m.homeClubId, m.awayClubId]).toContain(m.winnerClubId);
    } finally {
      Math.random = origRandom;
    }
  });

  it('非ENG開始（ESP）：軽量5リーグ進行・コパ・デル・ソル・16クラブ欧州杯枠が正確', async () => {
    const { autoSimulateRounds } = await import('../season');
    const { ALL_CLUB_MASTERS, LEAGUE_CONFIGS, LEAGUE_ORDER } = await import('../constants');

    const espClub = ALL_CLUB_MASTERS.find((c) => c.leagueId === 'ESP' && c.division === 'D1')!;
    let state = createNewGame(espClub.id);
    expect(state.activeLeagueId).toBe('ESP');
    expect(state.cupState.name).toBe(LEAGUE_CONFIGS.ESP.cupName);
    expect(state.lightLeagues.ESP).toBeUndefined();
    for (const lgId of LEAGUE_ORDER) {
      if (lgId !== 'ESP') expect(state.lightLeagues[lgId]).toBeDefined();
    }

    for (let s = 1; s <= 2; s++) {
      state = autoSimulateRounds(state, 45);
      const espLeagueFx = state.fixtures.filter(
        (f) => f.season === s && f.played && (!f.competition || f.competition === 'league')
      );
      expect(espLeagueFx.length).toBe(264); // ESP 2部 × 12クラブ × 11試合/節 × 12? -> 22節 × 6試合 × 2部 = 264
      expect(state.cupState.championId).toBeTruthy();
      for (const lgId of LEAGUE_ORDER) {
        if (lgId === 'ESP') continue;
        expect(state.lightLeagues[lgId]!.cupChampionId).toBeTruthy();
        for (const div of LEAGUE_CONFIGS[lgId].divisions) {
          const st = state.lightLeagues[lgId]!.divisions[div]!.standings;
          expect(st.length).toBe(12);
          expect(st.every((r) => r.played === 22)).toBe(true);
        }
      }
      state = startNextSeason(state, []);

      // 次シーズンのチャンピオンズカップ出場16クラブの内訳を確認
      const qIds = state.intlState.qualifierIds ?? state.intlState.groups.flatMap((grp) => grp.clubIds);
      expect(qIds.length).toBe(16);
      const byLg: Record<string, number> = {};
      for (const id of qIds) {
        const lg = state.clubs[id].leagueId;
        byLg[lg] = (byLg[lg] ?? 0) + 1;
      }
      expect(byLg.ENG).toBe(3);
      expect(byLg.ESP).toBe(3);
      expect(byLg.GER).toBe(3);
      expect(byLg.ITA).toBe(3);
      expect(byLg.FRA).toBe(2);
      expect(byLg.EUR).toBe(2);
    }
  });

  it('移籍ウィンドウ・2段階交渉・事前合意・実戦レンタル（軽量国成長）・買取OP・CPU移籍履歴', async () => {
    const {
      evaluateClubTransferOffer,
      evaluateLoanInOffer,
      evaluatePersonalTerms,
      executePendingTransfers,
      findLoanOutDestinations,
      getPlayerTransferInterest,
      getTransferWindowStatus,
    } = await import('../transfer');
    const { simulateLightLeaguesRound } = await import('../worldSim');
    const { autoSimulateRounds } = await import('../season');

    // 1. ウィンドウ判定
    expect(getTransferWindowStatus(1)).toBe('summer');
    expect(getTransferWindowStatus(4)).toBe('summer');
    expect(getTransferWindowStatus(5)).toBe('closed');
    expect(getTransferWindowStatus(10)).toBe('closed');
    expect(getTransferWindowStatus(11)).toBe('winter');
    expect(getTransferWindowStatus(14)).toBe('winter');
    expect(getTransferWindowStatus(15)).toBe('closed');
    expect(getTransferWindowStatus(22)).toBe('closed');
    expect(getTransferWindowStatus(23, null)).toBe('summer');

    // 2. 2段階交渉（関心度 → クラブ間 → 個人条件）
    const g = createNewGame('emkg');
    const buyer = g.clubs['emkg'];
    buyer.budgetEurM = 500;
    const seller = Object.values(g.clubs).find((c) => c.leagueId === 'EUR' && c.division === 'D1')!;
    const sellerSq = Object.values(g.players).filter((p) => p.clubId === seller.id);
    const target = sellerSq.find((p) => p.mainPosition !== 'GK')!;
    const interest = getPlayerTransferInterest(target, seller, buyer);
    expect(interest.score).toBeGreaterThanOrEqual(5);
    expect(interest.desiredWageEurM).toBeGreaterThan(0);
    const cOffer = evaluateClubTransferOffer({ player: target, sellerClub: seller, buyerClub: buyer, sellerSquad: sellerSq, offerEurM: 250, scoutLv: 3 });
    expect(['accepted', 'counter', 'rejected']).toContain(cOffer.outcome);
    const pTerms = evaluatePersonalTerms({ player: target, sellerClub: seller, buyerClub: buyer, wageTier: 'super', squadRole: 'key' });
    expect(pTerms.accepted).toBe(true);

    // 3. 事前合意（pendingTransfers）の冬ウィンドウ執行
    const log: typeof g.transferLog = [];
    const news: typeof g.news = [];
    const remaining = executePendingTransfers({
      pendingTransfers: [
        {
          id: 'pt_test',
          kind: 'buy',
          playerId: target.id,
          playerName: target.name,
          fromClubId: seller.id,
          fromClubName: seller.name,
          toClubId: buyer.id,
          feeEurM: 10,
          wageEurM: 1.5,
          squadRole: 'key',
          agreedSeason: 1,
          agreedRound: 7,
          targetWindow: 'winter',
        },
      ],
      targetWindow: 'winter',
      clubs: g.clubs,
      players: g.players,
      transferLog: log,
      season: 1,
      round: 11,
      playerClubId: buyer.id,
      newsOut: news,
    });
    expect(remaining.length).toBe(0);
    expect(g.players[target.id].clubId).toBe(buyer.id);
    expect(g.players[target.id].squadRole).toBe('key');
    expect(log.length).toBe(1);

    // 4. 実戦レンタル放出（他国軽量クラブへ出し、成長・帰還・履歴保存）
    const gLoan = createNewGame('emkg');
    const young = Object.values(gLoan.players).find((p) => p.clubId === 'emkg' && p.mainPosition !== 'GK')!;
    young.age = 19;
    young.ovr = 66;
    young.potentialAbility = 84;
    const dests = findLoanOutDestinations(young, gLoan.clubs['emkg'], gLoan.clubs, gLoan.players);
    expect(dests.length).toBeGreaterThanOrEqual(2);
    const foreignDest = dests.find((d) => d.leagueId !== 'ENG') ?? dests[0];
    young.clubId = foreignDest.id;
    young.loanFromClubId = 'emkg';
    young.isLoanedOut = false;
    const ovrBefore = young.ovr;
    const loanNews: typeof gLoan.news = [];
    for (let r = 1; r <= 12; r++) {
      simulateLightLeaguesRound({
        lightLeagues: gLoan.lightLeagues,
        activeLeagueId: 'ENG',
        clubs: gLoan.clubs,
        players: gLoan.players,
        playerClubId: 'emkg',
        season: 1,
        round: r,
        newsOut: loanNews,
      });
    }
    expect(young.seasonApps).toBeGreaterThanOrEqual(1);
    expect(young.ovr).toBeGreaterThanOrEqual(ovrBefore);
    gLoan.round = 23;
    gLoan.pendingEvent = null;
    const nextG = startNextSeason(gLoan, []);
    const returned = nextG.players[young.id];
    expect(returned.clubId).toBe('emkg');
    expect(returned.loanFromClubId).toBeUndefined();
    expect(returned.isLoanedOut).toBe(false);
    expect(returned.history.some((h) => h.season === 1 && h.apps >= 1)).toBe(true);

    // 5. 買取OP付きレンタル獲得評価 & CPU間移籍ログ生成
    const loanTarget = Object.values(nextG.players).find((p) => p.clubId !== nextG.playerClubId && p.age <= 22 && p.mainPosition !== 'GK')!;
    const loanSeller = nextG.clubs[loanTarget.clubId];
    const loanSellerSq = Object.values(nextG.players).filter((p) => p.clubId === loanSeller.id);
    const loanInRes = evaluateLoanInOffer({ player: loanTarget, sellerClub: loanSeller, buyerClub: nextG.clubs[nextG.playerClubId], sellerSquad: loanSellerSq });
    expect(loanInRes.loanFeeEurM).toBeGreaterThan(0);
    expect(loanInRes.buyOptionEurM).toBeGreaterThan(loanInRes.loanFeeEurM);

    const afterWin = autoSimulateRounds(createNewGame('emkg'), 45);
    expect(afterWin.transferLog.length).toBeGreaterThan(0);
  });

  it('監督キャリア移籍：full↔light 切替・新クラブ編成更新・次シーズン完走が正常動作する', async () => {
    const { autoSimulateRounds } = await import('../season');
    const { generateManagerOffers } = await import('../worldSim');

    let state = createNewGame('emkg');
    state = autoSimulateRounds(state, 45);
    const offers = generateManagerOffers({
      clubs: state.clubs,
      playerClubId: state.playerClubId,
      activeLeagueId: state.activeLeagueId,
      managerReputation: Math.max(70, state.managerReputation),
      playerRank: 1,
      wonTitle: true,
    });
    expect(offers.length).toBeGreaterThanOrEqual(2);

    // 海外リーグのクラブ（ESPまたはEUR）へ移籍
    const foreignClub =
      Object.values(state.clubs).find((c) => c.leagueId === 'ESP' && c.division === 'D1') ??
      Object.values(state.clubs).find((c) => c.leagueId !== 'ENG')!;
    const moved = startNextSeason(state, [], foreignClub.id);

    expect(moved.activeLeagueId).toBe(foreignClub.leagueId);
    expect(moved.playerClubId).toBe(foreignClub.id);
    expect(moved.lightLeagues.ENG).toBeDefined();
    expect(moved.lightLeagues[foreignClub.leagueId]).toBeUndefined();
    expect(moved.managerHistory.length).toBe(1);
    const newClub = moved.clubs[moved.playerClubId];
    expect(newClub.tactics.lineupIds.length).toBe(11);
    expect(newClub.tactics.lineupIds.every((id) => moved.players[id]?.clubId === newClub.id)).toBe(true);

    // 移籍後も1シーズン完走できること
    const s2End = autoSimulateRounds(moved, 45);
    expect(s2End.round).toBe(23);
    expect(s2End.cupState.championId).toBeTruthy();
    expect(s2End.intlState.championId).toBeTruthy();
  });

  it('バグ修正回帰テスト：injuryProne向き・先発1名負傷補完・レンタル成績保存・v2/v3→v4移行', async () => {
    const { applyMatchStatsToPlayers } = await import('../growth');
    const { createLiveMatch } = await import('../match');
    const { migrateGameState } = await import('../../store/gameStore');

    // 1. injuryProne が高い(10)方が低い(1)より負傷発生率が高いこと
    const gInj = createNewGame('emkg');
    const club = gInj.clubs['emkg'];
    const baseP = Object.values(gInj.players).find((p) => p.clubId === club.id && p.mainPosition !== 'GK')!;
    let lowInj = 0;
    let highInj = 0;
    for (let i = 0; i < 3000; i++) {
      const pLow = { ...structuredClone(baseP), injuryProne: 1, fatigue: 85, injuryWeeks: 0, skills: [] as string[] };
      const pHigh = { ...structuredClone(baseP), injuryProne: 10, fatigue: 85, injuryWeeks: 0, skills: [] as string[] };
      const mpLow = { playerId: pLow.id, name: pLow.name, number: pLow.number, mainPosition: pLow.mainPosition, slotPos: pLow.mainPosition, ovr: pLow.ovr, heightCm: pLow.heightCm, preferredFoot: pLow.preferredFoot, weakFoot: pLow.weakFoot, attributes: pLow.attributes, skills: [], staminaNow: 80, minutesPlayed: 90, subBonus: 0, shots: 0, saves: 0, goals: 0, assists: 0, rating: 7.0, yellowCard: false };
      applyMatchStatsToPlayers({ participants: [mpLow], players: { [pLow.id]: pLow }, season: 1, round: 1, isPlayerClub: false, newsOut: [] });
      applyMatchStatsToPlayers({ participants: [mpLow], players: { [pHigh.id]: pHigh }, season: 1, round: 1, isPlayerClub: false, newsOut: [] });
      if (pLow.injuryWeeks > 0) lowInj++;
      if (pHigh.injuryWeeks > 0) highInj++;
    }
    expect(highInj).toBeGreaterThan(lowInj * 1.4);

    // 2. 先発1名のみ負傷時、他10名のスロット構成を破壊せず負傷枠だけ補完すること（Bug #3）
    const gSq = createNewGame('emkg');
    const fx = gSq.fixtures.find(
      (f) => f.competition === 'league' && f.round === 1 && (f.homeClubId === 'emkg' || f.awayClubId === 'emkg')
    )!;
    const beforeM = createLiveMatch(fx, gSq.clubs, gSq.players);
    const side = beforeM.homeClubId === 'emkg' ? 'home' : 'away';
    const origXI = (side === 'home' ? beforeM.hXI : beforeM.aXI).map((x) => x.playerId);
    const injuredId = origXI[5];
    gSq.players[injuredId].injuryWeeks = 3;
    const afterM = createLiveMatch(fx, gSq.clubs, gSq.players);
    const newXI = (side === 'home' ? afterM.hXI : afterM.aXI).map((x) => x.playerId);
    expect(newXI).not.toContain(injuredId);
    for (let i = 0; i < 11; i++) {
      if (i !== 5) expect(newXI[i]).toBe(origXI[i]);
    }

    // 3. レンタル武者修行中の成績が startNextSeason 後の history に保存されること（Bug #4）
    let gLoan = createNewGame('emkg');
    const loaned = Object.values(gLoan.players).find((p) => p.clubId === 'emkg' && p.age <= 22)!;
    loaned.isLoanedOut = true;
    loaned.loanApps = 15;
    loaned.loanGoals = 7;
    loaned.loanRatingSum = 108; // 平均 7.20
    loaned.seasonApps = 0;
    loaned.seasonGoals = 0;
    loaned.seasonRatingSum = 0;
    gLoan.round = 23;
    gLoan.pendingEvent = null;
    gLoan = startNextSeason(gLoan, []);
    const afterLoan = gLoan.players[loaned.id];
    const s1Hist = afterLoan.history.find((h) => h.season === 1);
    expect(s1Hist).toBeDefined();
    expect(s1Hist!.apps).toBe(15);
    expect(s1Hist!.goals).toBe(7);
    expect(s1Hist!.avgRating).toBeCloseTo(7.2, 1);

    // 4. 旧v2データ（ENG D1/D2の24クラブのみ・カップ/国際/lightLeaguesなし・round=5）からのv4移行
    const fresh = createNewGame('emkg');
    const v2Clubs: typeof fresh.clubs = {};
    for (const [id, c] of Object.entries(fresh.clubs)) {
      if (c.leagueId === 'ENG' && (c.division === 'D1' || c.division === 'D2')) {
        v2Clubs[id] = { ...c, name: `${c.name}・OLD` };
      }
    }
    const v2Players: typeof fresh.players = {};
    for (const [id, p] of Object.entries(fresh.players)) {
      if (v2Clubs[p.clubId]) v2Players[id] = p;
    }
    const v2Fixtures = fresh.fixtures
      .filter((f) => f.competition === 'league' && (f.division === 'D1' || f.division === 'D2'))
      .map((f) => (f.round < 5 ? { ...f, played: true, homeGoals: 1, awayGoals: 1 } : f));
    const v2Raw = {
      ...fresh,
      version: 2,
      round: 5,
      clubs: v2Clubs,
      players: v2Players,
      fixtures: v2Fixtures,
    } as Record<string, unknown>;
    delete v2Raw.cupState;
    delete v2Raw.intlState;
    delete v2Raw.pendingEvent;
    delete v2Raw.lightLeagues;
    delete v2Raw.activeLeagueId;
    const migrated = migrateGameState(v2Raw as unknown as typeof fresh);
    expect(migrated.version).toBe(5);
    expect(Object.keys(migrated.clubs).length).toBe(156);
    expect(migrated.clubs['emkg'].name).toBe(fresh.clubs['emkg'].name); // 短縮名へ自動更新
    expect(Object.keys(migrated.lightLeagues).length).toBe(5);
    expect(migrated.lightLeagues.ESP!.divisions.D1!.standings.every((r) => r.played === 4)).toBe(true);
    const d3PastPlayed = migrated.fixtures.filter(
      (f) => f.competition === 'league' && f.division === 'D3' && f.round < 5 && f.played
    );
    const d4PastPlayed = migrated.fixtures.filter(
      (f) => f.competition === 'league' && f.division === 'D4' && f.round < 5 && f.played
    );
    expect(d3PastPlayed.length).toBe(24);
    expect(d4PastPlayed.length).toBe(24);
    expect(migrated.cupState).toBeDefined();
    expect(migrated.intlState).toBeDefined();
    expect(migrated.pendingEvent).toBeNull();

    // 5. 旧v3データ（48クラブ）からのv5移行
    const legacyIntlIds = new Set(['madr', 'barc', 'baym', 'dort', 'juve', 'milan', 'inte', 'psg', 'ajax', 'benf', 'port', 'celt']);
    const v3Clubs: typeof fresh.clubs = {};
    for (const [id, c] of Object.entries(fresh.clubs)) {
      if ((c.leagueId === 'ENG' && c.division !== 'D4') || legacyIntlIds.has(id)) {
        v3Clubs[id] = { ...c, division: legacyIntlIds.has(id) ? 'INTL' : c.division };
      }
    }
    const v3Players: typeof fresh.players = {};
    for (const [id, p] of Object.entries(fresh.players)) {
      if (v3Clubs[p.clubId]) v3Players[id] = p;
    }
    const v3Raw = { ...fresh, version: 3, round: 3, clubs: v3Clubs, players: v3Players } as Record<string, unknown>;
    delete v3Raw.lightLeagues;
    delete v3Raw.activeLeagueId;
    const migV3 = migrateGameState(v3Raw as unknown as typeof fresh);
    expect(migV3.version).toBe(5);
    expect(Object.keys(migV3.clubs).length).toBe(156);
    expect(Object.keys(migV3.lightLeagues).length).toBe(5);
    expect(migV3.lightLeagues.GER!.divisions.D1!.standings.every((r) => r.played === 2)).toBe(true);

    // 6. 旧v4データ（ESP指揮・144クラブ・ENG D4なし・round=4）からのv5移行でENG軽量D4が自動補完されること
    const espFresh = createNewGame('rmad');
    const v4Clubs: typeof espFresh.clubs = {};
    for (const [id, c] of Object.entries(espFresh.clubs)) {
      if (!(c.leagueId === 'ENG' && c.division === 'D4')) v4Clubs[id] = c;
    }
    const v4Players: typeof espFresh.players = {};
    for (const [id, p] of Object.entries(espFresh.players)) {
      if (v4Clubs[p.clubId]) v4Players[id] = p;
    }
    const v4Light = structuredClone(espFresh.lightLeagues);
    if (v4Light.ENG) delete v4Light.ENG.divisions.D4;
    const migV4 = migrateGameState({
      ...espFresh,
      version: 4,
      round: 4,
      clubs: v4Clubs,
      players: v4Players,
      lightLeagues: v4Light,
    });
    expect(migV4.version).toBe(5);
    expect(Object.keys(migV4.clubs).length).toBe(156);
    expect(migV4.lightLeagues.ENG!.divisions.D4!.standings.length).toBe(12);
    expect(migV4.lightLeagues.ENG!.divisions.D4!.standings.every((r) => r.played === 3)).toBe(true);
  });

  it('2スロットセーブ管理：スロット1とスロット2を独立して作成・切替・削除できる', async () => {
    const { useGameStore } = await import('../../store/gameStore');
    // テスト環境用のインメモリ localStorage モック
    const mem = new Map<string, string>();
    const origLS = globalThis.localStorage;
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => mem.get(k) ?? null,
        setItem: (k: string, v: string) => { mem.set(k, v); },
        removeItem: (k: string) => { mem.delete(k); },
        clear: () => mem.clear(),
      },
    });
    try {
      useGameStore.getState().startNewCareer('stkp', undefined, 1);
      expect(useGameStore.getState().activeSlot).toBe(1);
      expect(useGameStore.getState().slotSummaries[1]?.clubName).toBe('ストックポートFC');
      expect(useGameStore.getState().slotSummaries[2]).toBeNull();

      useGameStore.getState().startNewCareer('rmad', undefined, 2);
      expect(useGameStore.getState().activeSlot).toBe(2);
      expect(useGameStore.getState().slotSummaries[1]?.clubName).toBe('ストックポートFC');
      expect(useGameStore.getState().slotSummaries[2]?.clubName).toBe('マドリードCF');

      await useGameStore.getState().deleteSaveSlot(1);
      expect(useGameStore.getState().slotSummaries[1]).toBeNull();
      expect(useGameStore.getState().slotSummaries[2]?.clubName).toBe('マドリードCF');
    } finally {
      Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: origLS });
    }
  });

  it('順位・昇降格・大会成績でクラブ名声がしっかり増減し、昇格クラブが移籍市場で選手を獲得できる', async () => {
    const {
      applyDivisionStandingsReputation,
      applyPromotionReputation,
      applyTournamentReputationBonuses,
      calcLeagueRankReputationDelta,
    } = await import('../worldSim');
    const { evaluatePersonalTerms, getPlayerTransferInterest } = await import('../transfer');
    const { autoSimulateRounds } = await import('../season');

    const g = createNewGame('stkp'); // ENG D4 クラブ
    const stkp = structuredClone(g.clubs['stkp']);
    const startRep = stkp.reputation;
    expect(startRep).toBeLessThanOrEqual(45);

    // 1. 順位による増減（1位〜4位は明確に上昇、10位〜12位は明確に低下）
    const d1Sample = structuredClone(g.clubs['emkg']);
    d1Sample.reputation = 78;
    expect(calcLeagueRankReputationDelta(d1Sample, 'D1', 1, 12)).toBeGreaterThanOrEqual(5);
    expect(calcLeagueRankReputationDelta(d1Sample, 'D1', 2, 12)).toBeGreaterThanOrEqual(3);
    expect(calcLeagueRankReputationDelta(d1Sample, 'D1', 4, 12)).toBeGreaterThanOrEqual(2);
    expect(calcLeagueRankReputationDelta(d1Sample, 'D1', 10, 12)).toBeLessThanOrEqual(-2);
    expect(calcLeagueRankReputationDelta(d1Sample, 'D1', 12, 12)).toBeLessThanOrEqual(-4);

    // 2. D4→D3→D2→D1 の3連続優勝＆昇格で名声がD1中堅レベル（71以上）まで伸びること
    const climb = structuredClone(stkp);
    climb.reputation = 38;
    climb.reputation = Math.min(99, climb.reputation + calcLeagueRankReputationDelta(climb, 'D4', 1, 12));
    applyPromotionReputation(climb, 'D4', 'D3');
    climb.division = 'D3';
    expect(climb.reputation).toBeGreaterThanOrEqual(44);

    climb.reputation = Math.min(99, climb.reputation + calcLeagueRankReputationDelta(climb, 'D3', 1, 12));
    applyPromotionReputation(climb, 'D3', 'D2');
    climb.division = 'D2';
    expect(climb.reputation).toBeGreaterThanOrEqual(56);

    climb.reputation = Math.min(99, climb.reputation + calcLeagueRankReputationDelta(climb, 'D2', 1, 12));
    applyPromotionReputation(climb, 'D2', 'D1');
    climb.division = 'D1';
    expect(climb.reputation).toBeGreaterThanOrEqual(71);

    // 3. 昇格後のD1クラブなら同格D1・下位D2の選手と個人交渉で合意できること
    const d1MidClub = Object.values(g.clubs).find((c) => c.leagueId === 'ENG' && c.division === 'D1' && c.reputation <= 82)!;
    const d1Target = Object.values(g.players).find(
      (p) => p.clubId === d1MidClub.id && !p.isAcademy && !p.skills.includes('クラブの象徴')
    )!;
    const interest = getPlayerTransferInterest(d1Target, d1MidClub, climb);
    expect(interest.score).toBeGreaterThanOrEqual(45);
    const terms = evaluatePersonalTerms({
      player: d1Target,
      sellerClub: d1MidClub,
      buyerClub: climb,
      wageTier: 'high',
      squadRole: 'key',
    });
    expect(terms.accepted).toBe(true);

    // 4. 降格で名声がしっかり下がること
    const relegated = structuredClone(d1Sample);
    relegated.reputation = 80;
    const relDrop = applyPromotionReputation(relegated, 'D1', 'D2');
    expect(relDrop).toBeLessThanOrEqual(-5);

    // 5. カップ優勝・チャンピオンズ杯優勝ボーナスが正しく付与されること
    const cupTestClubs = structuredClone(g.clubs);
    const emBefore = cupTestClubs['emkg'].reputation;
    const { cupDeltas, intlDeltas } = applyTournamentReputationBonuses({
      clubs: cupTestClubs,
      fixtures: [],
      season: 1,
      cupState: { ...g.cupState, championId: 'emkg', runnerUpId: 'stkp' },
      intlState: { ...g.intlState, championId: 'emkg' },
    });
    expect(cupDeltas['emkg']?.delta).toBeGreaterThanOrEqual(4);
    expect(cupDeltas['stkp']?.delta).toBeGreaterThanOrEqual(3);
    expect(intlDeltas['emkg']?.delta).toBeGreaterThanOrEqual(5);
    expect(cupTestClubs['emkg'].reputation).toBeGreaterThan(emBefore);

    // 6. 順位表一括適用と実シーズン終了時のクラブ名声変動ニュース生成
    const dummyRows = Object.values(g.clubs)
      .filter((c) => c.leagueId === 'ENG' && c.division === 'D1')
      .map((c) => ({
        clubId: c.id,
        clubName: c.name,
        color: c.color,
        played: 22,
        won: 10,
        drawn: 5,
        lost: 7,
        gf: 30,
        ga: 25,
        gd: 5,
        points: 35,
      }));
    const standClubs = structuredClone(g.clubs);
    const stDeltas = applyDivisionStandingsReputation(dummyRows, 'D1', standClubs);
    expect(stDeltas[dummyRows[0].clubId]).toBeGreaterThan(0);
    expect(stDeltas[dummyRows[11].clubId]).toBeLessThan(0);

    const endS1 = autoSimulateRounds(g, 45);
    const nextS2 = startNextSeason(endS1, []);
    expect(nextS2.news.some((n) => n.title.includes('クラブ名声'))).toBe(true);
  }, 60000);
});


