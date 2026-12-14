import { GameMode, MissionDefinition, VesselClass } from '../types/game';

export interface VesselSpec {
  maxHp: number;
  maxKnots: number;
  cruiseKnots: number;
  baseNoiseDb: number;
  isSubmarine: boolean;
  isCombatant: boolean;
  sensorRating: number; // 0.3..1.2
  torpedoesWire: number;
  torpedoesAcoustic: number;
  missilesExplosive: number;
  missilesChaff: number;
  flares: number;
  chaffs: number;
  length: number;
  beam: number;
}

export const VESSEL_SPECS: Record<VesselClass, VesselSpec> = {
  enemy_sub: {
    maxHp: 130,
    maxKnots: 25,
    cruiseKnots: 9,
    baseNoiseDb: 58,
    isSubmarine: true,
    isCombatant: true,
    sensorRating: 1.05,
    torpedoesWire: 4,
    torpedoesAcoustic: 4,
    missilesExplosive: 2,
    missilesChaff: 1,
    flares: 4,
    chaffs: 3,
    length: 52,
    beam: 7,
  },
  destroyer: {
    maxHp: 185,
    maxKnots: 28,
    cruiseKnots: 13,
    baseNoiseDb: 86,
    isSubmarine: false,
    isCombatant: true,
    sensorRating: 1.12,
    torpedoesWire: 2,
    torpedoesAcoustic: 4,
    missilesExplosive: 4,
    missilesChaff: 2,
    flares: 4,
    chaffs: 5,
    length: 92,
    beam: 12,
  },
  frigate: {
    maxHp: 140,
    maxKnots: 26,
    cruiseKnots: 12,
    baseNoiseDb: 81,
    isSubmarine: false,
    isCombatant: true,
    sensorRating: 0.96,
    torpedoesWire: 2,
    torpedoesAcoustic: 3,
    missilesExplosive: 3,
    missilesChaff: 1,
    flares: 3,
    chaffs: 4,
    length: 76,
    beam: 10.5,
  },
  cruiser: {
    maxHp: 270,
    maxKnots: 26,
    cruiseKnots: 12,
    baseNoiseDb: 92,
    isSubmarine: false,
    isCombatant: true,
    sensorRating: 1.2,
    torpedoesWire: 2,
    torpedoesAcoustic: 4,
    missilesExplosive: 6,
    missilesChaff: 3,
    flares: 5,
    chaffs: 6,
    length: 118,
    beam: 15,
  },
  supply: {
    maxHp: 160,
    maxKnots: 16,
    cruiseKnots: 10,
    baseNoiseDb: 94,
    isSubmarine: false,
    isCombatant: false,
    sensorRating: 0.42,
    torpedoesWire: 0,
    torpedoesAcoustic: 0,
    missilesExplosive: 0,
    missilesChaff: 0,
    flares: 2,
    chaffs: 3,
    length: 108,
    beam: 16,
  },
  transport: {
    maxHp: 135,
    maxKnots: 14,
    cruiseKnots: 9,
    baseNoiseDb: 96,
    isSubmarine: false,
    isCombatant: false,
    sensorRating: 0.34,
    torpedoesWire: 0,
    torpedoesAcoustic: 0,
    missilesExplosive: 0,
    missilesChaff: 0,
    flares: 1,
    chaffs: 2,
    length: 102,
    beam: 15.5,
  },
  ally_escort: {
    maxHp: 240,
    maxKnots: 14,
    cruiseKnots: 10.5,
    baseNoiseDb: 84,
    isSubmarine: false,
    isCombatant: false,
    sensorRating: 0.5,
    torpedoesWire: 0,
    torpedoesAcoustic: 0,
    missilesExplosive: 0,
    missilesChaff: 0,
    flares: 4,
    chaffs: 4,
    length: 98,
    beam: 15,
  },
};

export const CAMPAIGN_MISSIONS: MissionDefinition[] = [
  {
    id: 'm01',
    number: 'MISSION 01',
    title: '通常哨戒',
    subtitle: '北部海域の定期航行と操艦確認',
    briefing:
      '静穏な北部大陸棚を潜航哨戒し、指定された3つの経由海域（ALPHA・BRAVO・CHARLIE）を順次通過せよ。周辺には商業船舶や海洋生物が存在するため、ソナーと潜望鏡で周囲を確認しながら航行すること。',
    mode: 'campaign',
    weather: 'clear',
    timeOfDay: 10.2,
    playerStart: { x: 0, z: 120, depth: 34, heading: 0 },
    waypoints: [
      { id: 'wp-1', label: '哨戒点 ALPHA', x: 0, z: -260, radius: 135, kind: 'patrol' },
      { id: 'wp-2', label: '哨戒点 BRAVO', x: -380, z: -640, radius: 140, kind: 'patrol' },
      { id: 'wp-3', label: '哨戒点 CHARLIE', x: 260, z: -860, radius: 145, kind: 'patrol' },
    ],
    vessels: [
      {
        vesselClass: 'transport',
        name: '貨物船 バルト星',
        x: 640,
        z: -480,
        heading: 260,
        patrolPoints: [
          { x: 640, z: -480 },
          { x: -680, z: -420 },
          { x: -680, z: -980 },
          { x: 640, z: -980 },
        ],
      },
      {
        vesselClass: 'frigate',
        name: '敵フリゲート かげろう型',
        x: -920,
        z: -1020,
        heading: 105,
        patrolPoints: [
          { x: -920, z: -1020 },
          { x: 880, z: -1180 },
        ],
      },
    ],
    wrecks: [{ id: 'wrk-m1-1', name: '旧式漁船残骸', x: -190, z: -380 }],
  },
  {
    id: 'm02',
    number: 'MISSION 02',
    title: '敵艦艇の発見',
    subtitle: '霧の海域におけるソナー探索と識別',
    briefing:
      '濃霧に包まれた中央海域で所属不明艦の音響反応が報告された。静粛航行やパッシブ／アクティブソナーを駆使して、敵艦艇2隻を信頼度70%以上まで正確に識別せよ。',
    mode: 'campaign',
    weather: 'fog',
    timeOfDay: 6.4,
    playerStart: { x: 0, z: 160, depth: 48, heading: 12 },
    waypoints: [],
    vessels: [
      {
        vesselClass: 'destroyer',
        name: '敵駆逐艦 ボレアース',
        x: -440,
        z: -560,
        heading: 82,
        patrolPoints: [
          { x: -560, z: -560 },
          { x: 480, z: -640 },
          { x: 420, z: -980 },
          { x: -520, z: -920 },
        ],
      },
      {
        vesselClass: 'enemy_sub',
        name: '敵潜水艦 ヴァイパー02',
        x: 460,
        z: -420,
        depth: 82,
        heading: 295,
        patrolPoints: [
          { x: 520, z: -420 },
          { x: -240, z: -760 },
          { x: 180, z: -1060 },
        ],
      },
      {
        vesselClass: 'supply',
        name: '敵補給艦 ヴォルガ',
        x: 780,
        z: -880,
        heading: 230,
        patrolPoints: [
          { x: 860, z: -880 },
          { x: -160, z: -1220 },
        ],
      },
    ],
    wrecks: [{ id: 'wrk-m2-1', name: '沈没掃海艇', x: 140, z: -310 }],
    requiredClassifications: 2,
  },
  {
    id: 'm03',
    number: 'MISSION 03',
    title: '護衛任務',
    subtitle: '友軍輸送船あかつきの安全確保',
    briefing:
      '友軍輸送船「あかつき」が雨天の海峡を北上中である。待ち伏せる敵潜水艦および敵フリゲートから友軍を守り、輸送船を北部の安全海域まで護衛せよ。輸送船が撃沈されると任務失敗となる。',
    mode: 'campaign',
    weather: 'rain',
    timeOfDay: 14.5,
    playerStart: { x: -110, z: 540, depth: 42, heading: 0 },
    waypoints: [
      { id: 'wp-escort', label: '安全到達海域', x: 0, z: -1020, radius: 170, kind: 'escort_goal' },
    ],
    escortVesselName: '友軍輸送船 あかつき',
    vessels: [
      {
        vesselClass: 'ally_escort',
        name: '友軍輸送船 あかつき',
        x: 0,
        z: 460,
        heading: 0,
        patrolPoints: [
          { x: 0, z: 460 },
          { x: 0, z: -1060 },
        ],
      },
      {
        vesselClass: 'enemy_sub',
        name: '敵潜水艦 サーペント04',
        x: 340,
        z: -160,
        depth: 74,
        heading: 255,
        patrolPoints: [
          { x: 380, z: -160 },
          { x: -340, z: -220 },
          { x: 240, z: -560 },
        ],
      },
      {
        vesselClass: 'frigate',
        name: '敵フリゲート ハルバード',
        x: -460,
        z: -620,
        heading: 95,
        patrolPoints: [
          { x: -480, z: -620 },
          { x: 460, z: -640 },
        ],
      },
    ],
    wrecks: [{ id: 'wrk-m3-1', name: '輸送船残骸', x: 260, z: 120 }],
  },
  {
    id: 'm04',
    number: 'MISSION 04',
    title: '敵艦隊との遭遇',
    subtitle: '敵水上打撃群との本格交戦',
    briefing:
      '黄昏時の外洋で、巡洋艦を中核とする敵艦隊を探知した。有線誘導魚雷・音響追跡魚雷・爆発型ミサイル・チャフ妨害ミサイルを連携させ、敵艦艇3隻以上を無力化せよ。',
    mode: 'campaign',
    weather: 'clear',
    timeOfDay: 17.6,
    playerStart: { x: 0, z: 260, depth: 56, heading: 0 },
    waypoints: [],
    vessels: [
      {
        vesselClass: 'cruiser',
        name: '敵巡洋艦 テンペスト',
        x: 0,
        z: -680,
        heading: 90,
        patrolPoints: [
          { x: -580, z: -680 },
          { x: 580, z: -680 },
          { x: 580, z: -1080 },
          { x: -580, z: -1080 },
        ],
      },
      {
        vesselClass: 'destroyer',
        name: '敵駆逐艦 ジャベリン',
        x: -360,
        z: -480,
        heading: 84,
        patrolPoints: [
          { x: -620, z: -480 },
          { x: 420, z: -520 },
          { x: 320, z: -860 },
        ],
      },
      {
        vesselClass: 'enemy_sub',
        name: '敵潜水艦 クラーケン',
        x: 380,
        z: -420,
        depth: 94,
        heading: 260,
        patrolPoints: [
          { x: 440, z: -420 },
          { x: -320, z: -460 },
          { x: -120, z: -860 },
        ],
      },
      {
        vesselClass: 'supply',
        name: '敵補給艦 アトラス',
        x: 440,
        z: -940,
        heading: 270,
        patrolPoints: [
          { x: 640, z: -940 },
          { x: -640, z: -940 },
        ],
      },
    ],
    wrecks: [{ id: 'wrk-m4-1', name: '旧駆逐艦残骸', x: -310, z: -120 }],
    requiredKills: 3,
  },
  {
    id: 'm05',
    number: 'MISSION 05',
    title: '沈没船の調査',
    subtitle: '深海海溝と暗黒域の海底探索',
    briefing:
      '東部海溝付近に沈んだ重要研究船および旧海軍輸送船の調査を命じる。深海ほど暗く視界が低下し、海底地形がソナーを遮蔽する。沈没船2隻をそれぞれ距離125m以内まで接近して精密確認せよ。',
    mode: 'campaign',
    weather: 'fog',
    timeOfDay: 11.8,
    playerStart: { x: 40, z: 80, depth: 85, heading: 52 },
    waypoints: [],
    vessels: [
      {
        vesselClass: 'enemy_sub',
        name: '敵潜水艦 シャドウ07',
        x: 780,
        z: -560,
        depth: 138,
        heading: 205,
        patrolPoints: [
          { x: 820, z: -560 },
          { x: 260, z: -620 },
          { x: 640, z: 180 },
        ],
      },
    ],
    wrecks: [
      { id: 'wrk-m5-1', name: '深海調査船 わだつみ丸', x: 520, z: -260 },
      { id: 'wrk-m5-2', name: '沈没大型輸送船 ヘルメス', x: 660, z: 420 },
    ],
    requiredWrecks: 2,
  },
  {
    id: 'm06',
    number: 'MISSION 06',
    title: '長距離航行',
    subtitle: '燃料・電力管理下の広域横断作戦',
    briefing:
      '限られた燃料と電力で夜間海域の4つの遠距離中継点を踏破せよ。高速航行は燃料と電力を激しく消耗し騒音も増大する。経済速度の維持および浅深度でのシュノーケル充電を活用すること。',
    mode: 'campaign',
    weather: 'rain',
    timeOfDay: 22.2,
    playerStart: { x: -1020, z: 960, depth: 36, heading: 38 },
    initialFuel: 56,
    initialPower: 68,
    waypoints: [
      { id: 'wp-l1', label: '中継点 W-1', x: -460, z: 360, radius: 150, kind: 'patrol' },
      { id: 'wp-l2', label: '中継点 W-2', x: -320, z: -620, radius: 150, kind: 'patrol' },
      { id: 'wp-l3', label: '中継点 W-3', x: 580, z: -680, radius: 155, kind: 'patrol' },
      { id: 'wp-l4', label: '最終帰投点 E-4', x: 960, z: 480, radius: 170, kind: 'extract' },
    ],
    vessels: [
      {
        vesselClass: 'frigate',
        name: '敵フリゲート セイレーン',
        x: 60,
        z: -240,
        heading: 120,
        patrolPoints: [
          { x: -480, z: -240 },
          { x: 620, z: -260 },
        ],
      },
      {
        vesselClass: 'enemy_sub',
        name: '敵潜水艦 ノーチラス改',
        x: 720,
        z: -120,
        depth: 86,
        heading: 190,
        patrolPoints: [
          { x: 720, z: -480 },
          { x: 720, z: 320 },
        ],
      },
    ],
    wrecks: [{ id: 'wrk-m6-1', name: '沈没哨戒艇', x: 180, z: -640 }],
  },
  {
    id: 'm07',
    number: 'MISSION 07',
    title: '緊急事態',
    subtitle: '多重故障・浸水と嵐の包囲網突破',
    briefing:
      '暴風雨下での水中衝撃により機関異常・ソナー異常・浸水が発生した。直ちに故障系統を修理（該当区画へ移動して作業すると高速修理可能）し、接近する敵駆逐艦と敵潜水艦の包囲を抜けて離脱海域に到達せよ。',
    mode: 'campaign',
    weather: 'storm',
    timeOfDay: 20.5,
    playerStart: { x: 0, z: 340, depth: 78, heading: 0 },
    initialFaults: ['engine', 'sonar', 'flooding'],
    requiredRepairs: true,
    waypoints: [
      { id: 'wp-exit', label: '緊急離脱海域', x: 0, z: -980, radius: 185, kind: 'extract' },
    ],
    vessels: [
      {
        vesselClass: 'destroyer',
        name: '敵駆逐艦 レヴィアタン',
        x: -340,
        z: -320,
        heading: 112,
        patrolPoints: [
          { x: -460, z: -260 },
          { x: 460, z: -320 },
          { x: 320, z: -780 },
        ],
      },
      {
        vesselClass: 'enemy_sub',
        name: '敵潜水艦 アビスハント',
        x: 420,
        z: -480,
        depth: 96,
        heading: 248,
        patrolPoints: [
          { x: 480, z: -480 },
          { x: -380, z: -580 },
          { x: 60, z: -860 },
        ],
      },
    ],
    wrecks: [{ id: 'wrk-m7-1', name: '大破貨客船', x: -240, z: 40 }],
  },
];

export function getModePreset(mode: Exclude<GameMode, 'campaign'>): MissionDefinition {
  if (mode === 'free') {
    return {
      id: 'mode-free',
      number: 'FREE MODE',
      title: 'フリー航行',
      subtitle: '制限なしの広域海洋運用・艦内探索',
      briefing: '広大な海洋を自由に航行・潜航・天候変更しながら運用できるサンドボックスモード。',
      mode: 'free',
      weather: 'clear',
      timeOfDay: 11.0,
      playerStart: { x: 0, z: 100, depth: 28, heading: 15 },
      waypoints: [],
      vessels: [
        {
          vesselClass: 'destroyer',
          name: '敵駆逐艦 オライオン',
          x: -740,
          z: -680,
          patrolPoints: [
            { x: -820, z: -680 },
            { x: 760, z: -760 },
            { x: 760, z: -1240 },
          ],
        },
        {
          vesselClass: 'enemy_sub',
          name: '敵潜水艦 タイフーン09',
          x: 680,
          z: -240,
          depth: 90,
          patrolPoints: [
            { x: 720, z: -240 },
            { x: 240, z: 680 },
            { x: -460, z: 420 },
          ],
        },
        {
          vesselClass: 'transport',
          name: '敵輸送船 ノースウィンド',
          x: -580,
          z: 520,
          patrolPoints: [
            { x: -960, z: 520 },
            { x: 960, z: 480 },
          ],
        },
        {
          vesselClass: 'supply',
          name: '敵補給艦 ネプチューン',
          x: 920,
          z: -980,
          patrolPoints: [
            { x: 920, z: -980 },
            { x: -420, z: -1080 },
          ],
        },
      ],
      wrecks: [
        { id: 'wrk-f1', name: '沈没調査船 わだつみ丸', x: 260, z: -210 },
        { id: 'wrk-f2', name: '旧海軍駆逐艦残骸', x: -340, z: 220 },
        { id: 'wrk-f3', name: '深海貨物船 ヘルメス', x: 560, z: 360 },
      ],
    };
  }

  if (mode === 'combat') {
    return {
      id: 'mode-combat',
      number: 'COMBAT MODE',
      title: '実戦交戦訓練',
      subtitle: '全6艦種が集結する艦隊撃破戦',
      briefing: '敵潜水艦・駆逐艦・フリゲート・巡洋艦・補給艦・輸送船の全艦種と交戦する戦闘モード。敵艦艇4隻撃破で作戦成功。',
      mode: 'combat',
      weather: 'rain',
      timeOfDay: 16.4,
      playerStart: { x: 0, z: 360, depth: 50, heading: 0 },
      waypoints: [],
      requiredKills: 4,
      vessels: [
        {
          vesselClass: 'cruiser',
          name: '敵巡洋艦 ソブリン',
          x: 0,
          z: -620,
          patrolPoints: [
            { x: -640, z: -620 },
            { x: 640, z: -620 },
          ],
        },
        {
          vesselClass: 'destroyer',
          name: '敵駆逐艦 ヴァルキリー',
          x: -360,
          z: -390,
          patrolPoints: [
            { x: -640, z: -360 },
            { x: 320, z: -480 },
          ],
        },
        {
          vesselClass: 'frigate',
          name: '敵フリゲート ラピア',
          x: 360,
          z: -390,
          patrolPoints: [
            { x: 640, z: -360 },
            { x: -320, z: -480 },
          ],
        },
        {
          vesselClass: 'enemy_sub',
          name: '敵潜水艦 ファンガス01',
          x: -140,
          z: -280,
          depth: 80,
          patrolPoints: [
            { x: -420, z: -240 },
            { x: 420, z: -300 },
          ],
        },
        {
          vesselClass: 'supply',
          name: '敵補給艦 タイタン',
          x: 480,
          z: -920,
          patrolPoints: [
            { x: 760, z: -920 },
            { x: -760, z: -920 },
          ],
        },
        {
          vesselClass: 'transport',
          name: '敵輸送船 マーキュリー',
          x: -460,
          z: -980,
          patrolPoints: [
            { x: -760, z: -980 },
            { x: 760, z: -980 },
          ],
        },
      ],
      wrecks: [{ id: 'wrk-c1', name: '沈没練習艦', x: 220, z: -110 }],
    };
  }

  return {
    id: 'mode-explore',
    number: 'EXPLORE MODE',
    title: '深海探索',
    subtitle: '沈没船・海山・海溝の平和的調査',
    briefing: '武装脅威の少ない海域で、4隻の沈没船・深海海溝・魚群・クジラを巡る海洋探索モード。',
    mode: 'explore',
    weather: 'clear',
    timeOfDay: 13.0,
    playerStart: { x: 0, z: 90, depth: 52, heading: 24 },
    waypoints: [],
    requiredWrecks: 4,
    vessels: [
      {
        vesselClass: 'ally_escort',
        name: '海洋調査母船 しんかい支援',
        x: -220,
        z: -160,
        patrolPoints: [
          { x: -420, z: -160 },
          { x: 280, z: -260 },
          { x: 140, z: 320 },
        ],
      },
    ],
    wrecks: [
      { id: 'wrk-e1', name: '沈没調査船 わだつみ丸', x: 210, z: -180 },
      { id: 'wrk-e2', name: '旧式客船 パシフィカ', x: -460, z: -340 },
      { id: 'wrk-e3', name: '海溝底輸送船 ヘルメス', x: 580, z: -480 },
      { id: 'wrk-e4', name: '古代風鉄鋼貨物船 アルゴ', x: 460, z: 460 },
    ],
  };
}

export function getMissionById(id: string): MissionDefinition {
  if (id === 'mode-free') return getModePreset('free');
  if (id === 'mode-combat') return getModePreset('combat');
  if (id === 'mode-explore') return getModePreset('explore');
  return CAMPAIGN_MISSIONS.find((m) => m.id === id) ?? CAMPAIGN_MISSIONS[0];
}
