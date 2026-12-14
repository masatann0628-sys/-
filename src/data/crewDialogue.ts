import { CrewRole, MessagePriority, SystemKey } from '../types/game';

interface LineEntry {
  role: CrewRole;
  normal: string[];
  quiet?: string[];
  priority: MessagePriority;
}

const DIALOGUE_BANK: Record<string, LineEntry> = {
  mission_start: {
    role: 'xo',
    priority: 'info',
    normal: [
      '総員配置完了。作戦海域へ進入しました、艦長の指示を待ちます。',
      '全区画異常なし。航海準備完了、いつでも行動できます、艦長。',
      '指揮所スタンバイ。各員、周囲の音響警戒を厳重に行え。',
    ],
  },
  engine_ok: {
    role: 'engineer',
    priority: 'routine',
    normal: [
      '機関正常。推進システムに異常ありません。',
      '主機出力安定。タービン振動、規定値内に収まっています。',
      '動力炉および蓄電池系統、良好に稼働中です。',
    ],
    quiet: [
      '機関員より小声で報告……低速出力安定、機械音を抑えています。',
      '推進系、静粛運転を継続中。異常振動はありません。',
    ],
  },
  weapons_ok: {
    role: 'weapons',
    priority: 'routine',
    normal: [
      '魚雷管制システム、正常です。',
      '全発射管の油圧および誘導回路、待機状態良好です。',
      '武装および対抗装備、即時展開可能です、艦長。',
    ],
    quiet: [
      '武器管制、待機維持……発射管ハッチは閉鎖したまま静粛中です。',
      '管制盤異常なし。命令があれば静かに準備します。',
    ],
  },
  helm_ok: {
    role: 'helm',
    priority: 'routine',
    normal: [
      '舵効き良好。トリム安定しています。',
      '深度・針路ともに計画通り維持しています、艦長。',
      '縦舵・横舵ともに滑らかに応答しています。',
    ],
    quiet: [
      '舵角を小さく抑え、静かに針路を保っています。',
      'トリム安定。水流音は最小限です。',
    ],
  },
  comms_ok: {
    role: 'comms',
    priority: 'routine',
    normal: [
      '通信機器正常。友軍周波数に妨害はありません。',
      '電測監視継続中。不審なレーダー波は探知していません。',
      '艦内連絡回線、全区画クリアです。',
    ],
    quiet: [
      '無線封止を維持中。受信用回線のみ監視しています。',
    ],
  },
  active_ping: {
    role: 'sonar',
    priority: 'info',
    normal: [
      'アクティブソナー発振！反射波を解析します。',
      '単発ピング送信完了。反響の到達を待機しています。',
      '音波発振！周囲の接触と海底地形を走査中。',
    ],
  },
  contact_new_right: {
    role: 'sonar',
    priority: 'info',
    normal: [
      '艦長、右舷方向に不明な反応があります！',
      '右舷方位より微弱な音響接触を捕捉しました。',
      'ソナー反応あり、右舷側です。現在解析中。',
    ],
    quiet: [
      '艦長……右舷側に微かな反応です。静かに追跡します。',
      '右舷から不明音。音を立てず方位を絞ります。',
    ],
  },
  contact_new_left: {
    role: 'sonar',
    priority: 'info',
    normal: [
      '艦長、左舷方向に不明な反応があります！',
      '左舷方位より新たな接触を探知しました。',
      '左舷側に音響反応をキャッチ。識別を進めます。',
    ],
    quiet: [
      '艦長……左舷に微弱な音紋が入りました。解析します。',
      '左舷側、不明反応あり。引き続き聴音します。',
    ],
  },
  contact_new_bow: {
    role: 'sonar',
    priority: 'info',
    normal: [
      '前方方位に新たな不明反応を探知！',
      '艦首方向に微かな音響接触があります、艦長。',
      '正面より接触を確認。種別は未確定です。',
    ],
    quiet: [
      '前方から微かな反応……静粛のまま聴音を続けます。',
    ],
  },
  contact_new_stern: {
    role: 'sonar',
    priority: 'info',
    normal: [
      '艦尾後方より不明な反応を捕捉しました！',
      '後方方位に接触あり。スクリュー音を確認します。',
    ],
    quiet: [
      '後方から微弱な反応です……背後に警戒を。',
    ],
  },
  xo_check_contact: {
    role: 'xo',
    priority: 'routine',
    normal: [
      '接触情報を確認してください。',
      'ソナー画面で方位と信頼度を注視しましょう、艦長。',
      '敵性艦艇の可能性があります。慎重に識別を続けてください。',
    ],
    quiet: [
      '声量を落とせ……接触の識別完了まで静かに見守るんだ。',
      '静粛を保ったまま、反応の移動方向を確認してください。',
    ],
  },
  contact_identified: {
    role: 'sonar',
    priority: 'info',
    normal: [
      '接触物の識別完了。{name}と判定しました！',
      '音紋照合一致、目標は{name}です、艦長。',
      '解析精度上昇。{name}として記録を更新しました。',
    ],
    quiet: [
      '識別完了……{name}で間違いありません。',
    ],
  },
  contact_lost: {
    role: 'sonar',
    priority: 'warning',
    normal: [
      '敵接触を見失いました！',
      '反応が減衰、接触をロストしました！',
      '音響信号が途絶えました。海流または遮蔽に入った模様です。',
    ],
    quiet: [
      '反応が消えました……見失っています、艦長。',
    ],
  },
  torpedo_incoming: {
    role: 'sonar',
    priority: 'urgent',
    normal: [
      '艦長！魚雷接近！高速スクリュー音を探知！',
      '魚雷警報！魚雷警報！直ちに回避行動とフレアを！',
      '水中飛翔音急速接近！敵魚雷がこちらに向かっています！',
    ],
  },
  torpedo_spoofed: {
    role: 'sonar',
    priority: 'info',
    normal: [
      '敵魚雷の針路が逸れました！囮に誘導されています。',
      '良好です！敵魚雷は本艦を見失った模様。',
      '接近魚雷の音響追尾が外れました、危機を脱しつつあります。',
    ],
  },
  torpedo_launch_wire: {
    role: 'weapons',
    priority: 'info',
    normal: [
      '有線誘導魚雷、発射！誘導線の接続状態は良好です。',
      '発射管ブロー！有線魚雷、進発しました。手動誘導可能です。',
      '有線魚雷撃ち放て完了。テレメトリ正常受信中。',
    ],
  },
  torpedo_launch_acoustic: {
    role: 'weapons',
    priority: 'info',
    normal: [
      '音響追跡型魚雷、発射！規定距離後に聴音シーカーを起動します。',
      '音響魚雷、進発！目標の騒音源へ進入中。',
      '自律音響魚雷を射出しました。周囲の騒音状況に注意してください。',
    ],
  },
  torpedo_wire_cut: {
    role: 'weapons',
    priority: 'warning',
    normal: [
      '有線魚雷との通信が途絶！規定に従い安全自爆シークエンスへ移行します。',
      '誘導線切断を確認！対象魚雷は任務を終了し、安全自爆を行います。',
      '回線喪失！有線魚雷を自動解除・安全自爆処分します。',
    ],
  },
  torpedo_acoustic_lost: {
    role: 'weapons',
    priority: 'warning',
    normal: [
      '音響魚雷が目標音紋を見失いました！再探索を実施中。',
      '追跡信頼度が低下！地形または環境音によりロックを外しました。',
      '魚雷シーカー、目標ロスト。対象が静粛化した可能性があります。',
    ],
  },
  torpedo_acoustic_decoyed: {
    role: 'weapons',
    priority: 'warning',
    normal: [
      '敵の対抗装備に反応！味方音響魚雷がフレアに誘引されました！',
      '目標が囮を射出、魚雷シーカーが誤誘導されています。',
    ],
  },
  missile_launch_explosive: {
    role: 'weapons',
    priority: 'info',
    normal: [
      '爆発型ミサイル、垂直発射！海面突破後に飛翔します。',
      'VLSハッチ開放、攻撃ミサイル射出！上昇フェーズ確認。',
      '爆発型ミサイル進発。目標水上海域へ誘導開始。',
    ],
  },
  missile_launch_chaff: {
    role: 'weapons',
    priority: 'info',
    normal: [
      '非爆発型妨害ミサイル発射！目標上空へチャフ雲を展開します。',
      '電子妨害用チャフミサイル射出。直接威力はありませんが敵電測を攪乱します。',
      '妨害ミサイル進発！散布高度へ向け飛翔中。',
    ],
  },
  chaff_disperse: {
    role: 'comms',
    priority: 'info',
    normal: [
      'チャフ散布を確認！金属片雲が広がり敵センサーを妨害しています。',
      '妨害粒子を展開しました。ソナーおよび電測画面に一時的ノイズが発生します。',
    ],
  },
  chaff_expired: {
    role: 'comms',
    priority: 'routine',
    normal: [
      '妨害システムの効果が終了しました。',
      'チャフ粒子が拡散完了。センサー表示が通常状態へ戻ります。',
    ],
  },
  flare_deploy: {
    role: 'weapons',
    priority: 'info',
    normal: [
      'フレア射出！高輝度囮を展開しました。',
      '対抗フレア放出！敵追尾センサーを撹乱します。',
      '囮フレア作動中。今のうちに舵を切って離脱してください！',
    ],
  },
  sonar_noise_spike: {
    role: 'sonar',
    priority: 'warning',
    normal: [
      'ソナーに異常なノイズを確認！',
      '広帯域の妨害ノイズが発生、探知信頼度が低下しています！',
      '電測・音響ともにクラッター増大。識別精度に注意してください。',
    ],
  },
  sediment_plume: {
    role: 'sonar',
    priority: 'warning',
    normal: [
      '海底付近に強い濁りが発生しています！',
      '爆発の衝撃で海底沈殿物が舞い上がりました！視界とセンサー精度が低下中。',
      '泥煙の拡散を確認。しばらく音響探知が不安定になります。',
    ],
  },
  sediment_clear: {
    role: 'sonar',
    priority: 'routine',
    normal: [
      '海底の沈殿物が落ち着きました。視界と音響精度が回復しています。',
      '濁りが沈静化しました。通常のソナー運用に戻れます。',
    ],
  },
  silent_on: {
    role: 'xo',
    priority: 'info',
    normal: [
      '静粛航行モード移行。照明を落とし、不要機器を停止せよ。以後、私語厳禁。',
      '総員、静粛配置。速度を制限し、艦内音を最小限に抑える。',
      '静粛航行開始……アクティブソナー封止。物音を立てるな。',
    ],
  },
  silent_off: {
    role: 'xo',
    priority: 'info',
    normal: [
      '静粛航行解除。艦内照明および出力制限を通常に戻します。',
      '通常航行体制へ復帰。各系統の制限を解除しました。',
    ],
  },
  emergency_blow: {
    role: 'helm',
    priority: 'warning',
    normal: [
      '緊急浮上！全メインバラストタンク高圧ブロー！掴まれ！',
      'エマージェンシーブロー実行！艦首上げ、急速浮上します！',
    ],
  },
  enemy_hit: {
    role: 'sonar',
    priority: 'info',
    normal: [
      '命中音を確認！目標に有効打を与えました！',
      '強烈な水中爆発を捕捉！目標船体に損傷が発生した模様です。',
      '着弾確認！目標の推進音に乱れが出ています。',
    ],
  },
  enemy_sunk: {
    role: 'sonar',
    priority: 'info',
    normal: [
      '圧壊音を確認！{name}の撃破を判定しました！',
      '{name}のスクリュー音完全停止、沈没を開始しています！',
      '目標無力化！{name}、戦闘能力を喪失しました。',
    ],
  },
  enemy_alerted: {
    role: 'comms',
    priority: 'warning',
    normal: [
      '敵艦のアクティブソナー波を受信！こちらの捜索を開始した模様です。',
      '敵部隊の警戒レベル上昇。騒音を下げて回避を検討してください。',
    ],
  },
  hull_hit: {
    role: 'xo',
    priority: 'urgent',
    normal: [
      '被弾！衝撃に備えろ！各区画、被害状況を報告せよ！',
      '艦体に強い衝撃！ダメージコントロール班は待機せよ！',
    ],
  },
  seabed_scrape: {
    role: 'helm',
    priority: 'urgent',
    normal: [
      '海底に接触しました！直ちに上昇してください、艦長！',
      '艦底が岩盤を擦過！泥煙が発生しています、深度を上げろ！',
    ],
  },
  crush_depth: {
    role: 'engineer',
    priority: 'urgent',
    normal: [
      '圧壊深度に接近中！船殻から軋み音が響いています、浮上してください！',
      '水圧が限界を超えています！このままでは耐圧殻が持ちません！',
    ],
  },
  fuel_low: {
    role: 'engineer',
    priority: 'warning',
    normal: [
      '燃料残量が20%を下回りました！経済速度での航行を推奨します。',
      '燃料低下警報。高速運転を控えてください、艦長。',
    ],
  },
  power_low: {
    role: 'engineer',
    priority: 'warning',
    normal: [
      '電力残量が危険域です！浅深度へ浮上し充電を検討してください。',
      '蓄電池電圧が低下中。不要装備の負荷を抑えてください。',
    ],
  },
  snorkel_charge: {
    role: 'engineer',
    priority: 'routine',
    normal: [
      '潜望鏡深度到達。シュノーケル吸気により電力を補充しています。',
    ],
  },
  waypoint_reached: {
    role: 'helm',
    priority: 'info',
    normal: [
      '{name}に到達しました。次の針路を確認します。',
      '指定海域「{name}」通過確認！作戦記録を更新しました。',
    ],
  },
  wreck_inspected: {
    role: 'sonar',
    priority: 'info',
    normal: [
      '沈没船「{name}」の精密走査を完了しました！調査データを記録。',
      '「{name}」の船体確認完了。異常な音響記録も保存しています。',
    ],
  },
  weather_storm: {
    role: 'comms',
    priority: 'warning',
    normal: [
      '海上の天候が急変、嵐と雷雨に突入しました。海面付近の環境音が増大します。',
      '暴風雨警報。潜望鏡視界の悪化と波浪ノイズに警戒してください。',
    ],
  },
  weather_fog: {
    role: 'comms',
    priority: 'info',
    normal: [
      '海上に濃霧が発生。潜望鏡での光学視認距離が大幅に低下しています。',
    ],
  },
  repair_started: {
    role: 'mechanic',
    priority: 'info',
    normal: [
      '{name}の応急修理を開始しました。完了までお待ちください。',
      '整備班急行！{name}の復旧作業に取り掛かります。',
    ],
  },
  repair_done: {
    role: 'mechanic',
    priority: 'info',
    normal: [
      '{name}の修理完了！正常稼働へ復帰しました、艦長。',
      '復旧確認！{name}は再び使用可能です。',
    ],
  },
  fault_engine: {
    role: 'engineer',
    priority: 'urgent',
    normal: [
      '機関異常発生！推進出力が低下し、騒音が増大しています！',
      '主タービンに損傷！速やかに修理班を派遣してください！',
    ],
  },
  fault_power: {
    role: 'engineer',
    priority: 'urgent',
    normal: [
      '電力系統に異常発生！艦内照明と供給電圧が低下しています！',
      '配電盤で短絡を確認！予備電源へ切替、修理が必要です！',
    ],
  },
  fault_sonar: {
    role: 'sonar',
    priority: 'urgent',
    normal: [
      'ソナー異常！受信感度が大幅に低下し、ノイズが混入しています！',
      '聴音アレイに障害発生！至急の修理をお願いします！',
    ],
  },
  fault_comms: {
    role: 'comms',
    priority: 'warning',
    normal: [
      '通信異常発生！外部電測および有線誘導の安定性が低下中！',
      '無線機系統に故障を確認。通信室での点検が必要です。',
    ],
  },
  fault_hull: {
    role: 'mechanic',
    priority: 'urgent',
    normal: [
      '船体損傷を確認！耐圧構造の強度が低下しています！',
      '外殻フレームに亀裂！深海潜航は危険です、修理を急ぎます！',
    ],
  },
  fault_flooding: {
    role: 'mechanic',
    priority: 'urgent',
    normal: [
      '浸水警報！浸水警報！艦体が重くなり沈下しています！排水と止水を急いで！',
      '隔壁から激しく浸水！直ちに修理を開始し、必要なら緊急浮上を！',
    ],
  },
  fault_steering: {
    role: 'helm',
    priority: 'warning',
    normal: [
      '操縦系統異常！舵の応答が重く、針路が流れます！',
      '操舵油圧が低下！旋回制御が不安定です、修理してください！',
    ],
  },
};

export class CrewDialoguePicker {
  private lastIndices = new Map<string, number[]>();
  private lastEventTime = new Map<string, number>();

  reset(): void {
    this.lastIndices.clear();
    this.lastEventTime.clear();
  }

  pick(
    eventKey: string,
    simTime: number,
    options: { silent?: boolean; cooldownSec?: number; vars?: Record<string, string> } = {},
  ): { role: CrewRole; text: string; priority: MessagePriority; whispered: boolean } | null {
    const entry = DIALOGUE_BANK[eventKey];
    if (!entry) return null;

    const cooldown = options.cooldownSec ?? 0;
    const prevTime = this.lastEventTime.get(eventKey) ?? -999;
    if (cooldown > 0 && simTime - prevTime < cooldown) {
      return null;
    }

    const useQuiet = Boolean(options.silent && entry.quiet && entry.quiet.length > 0);
    const pool = useQuiet ? entry.quiet! : entry.normal;
    if (pool.length === 0) return null;

    const historyKey = `${eventKey}:${useQuiet ? 'q' : 'n'}`;
    const recent = this.lastIndices.get(historyKey) ?? [];
    const candidates: number[] = [];
    for (let i = 0; i < pool.length; i++) {
      if (!recent.includes(i)) candidates.push(i);
    }
    const usable = candidates.length > 0 ? candidates : pool.map((_, i) => i);
    const chosen = usable[Math.floor(Math.random() * usable.length)];

    recent.push(chosen);
    while (recent.length >= pool.length && recent.length > 1) {
      recent.shift();
    }
    this.lastIndices.set(historyKey, recent);
    this.lastEventTime.set(eventKey, simTime);

    let text = pool[chosen];
    if (options.vars) {
      for (const [k, v] of Object.entries(options.vars)) {
        text = text.replace(`{${k}}`, v);
      }
    }

    return {
      role: entry.role,
      text,
      priority: entry.priority,
      whispered: Boolean(options.silent && entry.priority !== 'urgent'),
    };
  }
}

export function faultEventKey(key: SystemKey): string {
  return `fault_${key}`;
}
