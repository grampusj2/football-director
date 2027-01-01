import { describe, expect, it } from 'vitest';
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
  it('初期ワールド生成：24クラブ・600名・HG枠・身長相関が仕様基準を満たす', () => {
    const { clubs, players } = createInitialClubsAndPlayers();
    const clubList = Object.values(clubs);
    const playerList = Object.values(players);

    expect(clubList.length).toBe(24);
    expect(clubList.filter((c) => c.division === 'D1').length).toBe(12);
    expect(clubList.filter((c) => c.division === 'D2').length).toBe(12);
    expect(playerList.length).toBe(600);

    // 全クラブでHG枠10名以上
    for (const c of clubList) {
      const sq = playerList.filter((p) => p.clubId === c.id);
      expect(sq.length).toBe(25);
      expect(sq.filter((p) => p.isHomegrown).length).toBeGreaterThanOrEqual(10);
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

  it('3シーズン連続自動進行：全22節消化・昇降格・得点分布が破綻なく動作する', () => {
    let state = createNewGame('emkg');
    let totalGoals = 0;
    let totalMatches = 0;

    for (let s = 1; s <= 3; s++) {
      expect(state.season).toBe(s);
      for (let r = 1; r <= 22; r++) {
        const myFx = state.fixtures.find(
          (f) => f.season === s && f.round === r && (f.homeClubId === state.playerClubId || f.awayClubId === state.playerClubId)
        )!;
        expect(myFx).toBeDefined();
        const myMatch = simulateFixtureFast(myFx, state.clubs, state.players);
        state = commitRoundResults(state, myMatch);
      }

      const d1 = computeStandings('D1', state.clubs, state.fixtures, s);
      const d2 = computeStandings('D2', state.clubs, state.fixtures, s);
      expect(d1.length).toBe(12);
      expect(d2.length).toBe(12);
      expect(d1.every((row) => row.played === 22)).toBe(true);
      expect(d2.every((row) => row.played === 22)).toBe(true);

      const seasonFx = state.fixtures.filter((f) => f.season === s && f.played);
      expect(seasonFx.length).toBe(264); // 22節 × 12試合
      for (const f of seasonFx) {
        totalGoals += (f.homeGoals || 0) + (f.awayGoals || 0);
        totalMatches++;
      }

      // ユース候補1名昇格して次シーズンへ
      expect(state.youthCandidates.length).toBeGreaterThanOrEqual(3);
      state = startNextSeason(state, [state.youthCandidates[0].id]);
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
    expect(state.transferMarket.length).toBe(18);

    // アカデミースカウトを派遣して1シーズンまるごと一括オート進行
    const initialU18Ovr = state.academyPlayers.reduce((s, p) => s + p.ovr, 0) / state.academyPlayers.length;
    state.academyMissions.push({ id: 'm1', region: 'ENG', style: 'speedster', weeksLeft: 2 });

    state = autoSimulateRounds(state, 22);
    expect(state.round).toBe(23);
    expect(state.lastAutoDigest).not.toBeNull();
    expect(state.lastAutoDigest!.won + state.lastAutoDigest!.drawn + state.lastAutoDigest!.lost).toBe(22);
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

  it('ランダム生成した新クラブでD1/D2どちらにも24クラブ構成で正常に就任・開幕できる', async () => {
    const { generateRandomClubMaster } = await import('../constants');
    for (const div of ['D2', 'D1'] as const) {
      const custom = generateRandomClubMaster(div);
      const state = createNewGame(custom.id, custom);
      expect(state.playerClubId).toBe(custom.id);
      expect(state.clubs[custom.id].name).toBe(custom.name);
      expect(Object.values(state.clubs).filter((c) => c.division === 'D1').length).toBe(12);
      expect(Object.values(state.clubs).filter((c) => c.division === 'D2').length).toBe(12);
      expect(Object.values(state.players).filter((p) => p.clubId === custom.id).length).toBe(25);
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

  it('30シーズン長期耐久検証：クラッシュ0・人数/GK安全網・セーブ容量一定・OVR/レア(金)/得点率安定', async () => {
    const { autoSimulateRounds } = await import('../season');
    const { countPlusSkills } = await import('../skills');

    let g = createNewGame('emkg');
    let totalGoals = 0;
    let totalMatches = 0;
    let lastJsonKB = 0;
    let lastAvgOvr = 0;
    let lastD1Ovr = 0;
    let lastD2Ovr = 0;
    let lastGold = 0;

    for (let s = 1; s <= 30; s++) {
      g = autoSimulateRounds(g, 22);
      const jsonKB = new TextEncoder().encode(JSON.stringify(g)).length / 1024;
      const allP = Object.values(g.players);
      const myClub = g.clubs[g.playerClubId];
      const myPs = allP.filter((p) => p.clubId === myClub.id && !p.isLoanedOut);
      expect(myPs.length).toBeGreaterThanOrEqual(16);
      expect(myPs.filter((p) => p.mainPosition === 'GK').length).toBeGreaterThanOrEqual(1);

      expect(g.fixtures.length).toBe(264);
      expect(jsonKB).toBeLessThan(1500);

      for (const c of Object.values(g.clubs)) {
        if (c.id === myClub.id) continue;
        const cps = allP.filter((p) => p.clubId === c.id);
        expect(cps.length).toBeGreaterThanOrEqual(22);
        expect(cps.length).toBeLessThanOrEqual(27);
        expect(cps.filter((p) => p.mainPosition === 'GK').length).toBeGreaterThanOrEqual(1);
      }

      const seasonFx = g.fixtures.filter((f) => f.season === s && f.played);
      expect(seasonFx.length).toBe(264);
      if (s >= 20) {
        for (const f of seasonFx) {
          totalGoals += (f.homeGoals || 0) + (f.awayGoals || 0);
          totalMatches++;
        }
      }

      if (s === 30) {
        const d1Ids = new Set(Object.values(g.clubs).filter((c) => c.division === 'D1').map((c) => c.id));
        const d2Ids = new Set(Object.values(g.clubs).filter((c) => c.division === 'D2').map((c) => c.id));
        const d1P = allP.filter((p) => d1Ids.has(p.clubId));
        const d2P = allP.filter((p) => d2Ids.has(p.clubId));
        lastJsonKB = jsonKB;
        lastAvgOvr = allP.reduce((a, p) => a + p.ovr, 0) / allP.length;
        lastD1Ovr = d1P.reduce((a, p) => a + p.ovr, 0) / d1P.length;
        lastD2Ovr = d2P.reduce((a, p) => a + p.ovr, 0) / d2P.length;
        lastGold = allP.filter((p) => countPlusSkills(p.skills) > 0).length;
      }

      g = startNextSeason(g, []);
    }

    const avgGoalsLate = totalGoals / totalMatches;
    expect(lastJsonKB).toBeLessThan(1500);
    expect(lastAvgOvr).toBeGreaterThanOrEqual(69.5);
    expect(lastAvgOvr).toBeLessThanOrEqual(76.5);
    expect(lastD1Ovr).toBeGreaterThanOrEqual(74);
    expect(lastD1Ovr).toBeLessThanOrEqual(81);
    expect(lastD2Ovr).toBeGreaterThanOrEqual(65);
    expect(lastD2Ovr).toBeLessThanOrEqual(73);
    expect(lastGold).toBeGreaterThanOrEqual(20);
    expect(avgGoalsLate).toBeGreaterThanOrEqual(2.0);
    expect(avgGoalsLate).toBeLessThanOrEqual(3.1);
  }, 60000);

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

    // 2. スカウトLv.1の推定OVR範囲は実際のOVRを含みつつ決定論的（シード固定）
    const mkt = generateTransferMarket(2, 'D1');
    expect(mkt.length).toBeGreaterThanOrEqual(12);
    const c0 = mkt[0];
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
    const rivalClub = Object.values(g.clubs).find((cl) => cl.id !== 'emkg' && cl.division === 'D2')!;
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
});
