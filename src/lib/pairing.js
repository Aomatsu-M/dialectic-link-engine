// DLE-FR-021: 選択項目から適合度を算出し、重複のないペアを作る。
// サーバへ移す際にそのまま使えるよう、副作用のない純関数だけで書く。
// 入力は「同梱モック39人＋操作中の本人1人」でも「実データ40人」でも同じ。

const jaccard = (a, b) => {
  const A = new Set(a || [])
  const B = new Set(b || [])
  if (A.size === 0 && B.size === 0) return 0
  let inter = 0
  A.forEach((x) => {
    if (B.has(x)) inter += 1
  })
  const union = new Set([...A, ...B]).size
  return union === 0 ? 0 : inter / union
}

/** 反証条件の語の重なり（日本語・英語どちらでも動くよう、記号で割って比較する）。 */
const tokens = (text) =>
  String(text || '')
    .toLowerCase()
    .split(/[\s、。，．,.:;!?"'（）()「」]+/)
    .filter((t) => t.length > 1)

/**
 * 1組の適合度。返り値の reasons は DLE-FR-024 の非評価的な短文のみ。
 * score は 0〜10 に正規化した整数。
 */
export function scorePair(a, b, ruleType) {
  const sameClaim = a.claim_code === b.claim_code
  const evidenceOverlap = jaccard(a.evidence_ids, b.evidence_ids)
  const sameInference = a.inference_type === b.inference_type
  const falsifierOverlap = jaccard(tokens(a.falsifier), tokens(b.falsifier))

  let raw = 0
  switch (ruleType) {
    case 'same_claim_diff_evidence':
      raw = (sameClaim ? 6 : 0) + (1 - evidenceOverlap) * 4
      break
    case 'diff_claim_same_evidence':
      raw = (sameClaim ? 0 : 6) + evidenceOverlap * 4
      break
    case 'same_claim_diff_inference':
      raw = (sameClaim ? 6 : 0) + (sameInference ? 0 : 4)
      break
    case 'diff_falsifier':
      raw = (1 - falsifierOverlap) * 7 + (sameInference ? 0 : 3)
      break
    default:
      raw = 0
  }

  const reasons = []
  if (sameClaim) reasons.push('同じ結論コード')
  else reasons.push('結論コードが違う')
  if (evidenceOverlap === 0) reasons.push('使った根拠が重ならない')
  else if (evidenceOverlap >= 0.5) reasons.push('使った根拠が重なっている')
  if (!sameInference) reasons.push('推論の型が違う')
  if (falsifierOverlap < 0.2) reasons.push('反証条件の置き方が違う')

  return { score: Math.round(Math.max(0, Math.min(10, raw))), reasons }
}

/**
 * 最大重みマッチング（貪欲＋2-opt 局所改善）。
 * n=40 程度では厳密解（blossom）を持ち込まなくても、
 * 辺重み降順の貪欲解に交換改善をかければ実用上そのまま使える。
 * 入力順に依存しないよう alias_id で安定ソートしてあり、同じ入力からは常に同じ結果になる。
 */
export function maxWeightMatching(snapshots, ruleType) {
  const nodes = [...snapshots].sort((x, y) => (x.alias_id < y.alias_id ? -1 : 1))
  const n = nodes.length
  const w = Array.from({ length: n }, () => new Array(n).fill(0))
  const why = Array.from({ length: n }, () => new Array(n).fill(null))
  const edges = []
  for (let i = 0; i < n; i += 1) {
    for (let j = i + 1; j < n; j += 1) {
      const { score, reasons } = scorePair(nodes[i], nodes[j], ruleType)
      w[i][j] = score
      w[j][i] = score
      why[i][j] = reasons
      why[j][i] = reasons
      edges.push([i, j, score])
    }
  }
  // 重み降順・同点は index 昇順（決定論的）
  edges.sort((p, q) => q[2] - p[2] || p[0] - q[0] || p[1] - q[1])

  const partner = new Array(n).fill(-1)
  for (const [i, j] of edges) {
    if (partner[i] === -1 && partner[j] === -1) {
      partner[i] = j
      partner[j] = i
    }
  }

  // 2-opt：2組を組み替えて合計重みが増えるなら入れ替える。
  let improved = true
  let guard = 0
  while (improved && guard < 200) {
    improved = false
    guard += 1
    for (let i = 0; i < n; i += 1) {
      for (let k = i + 1; k < n; k += 1) {
        const j = partner[i]
        const l = partner[k]
        if (j === -1 || l === -1 || j === k || i === l) continue
        const now = w[i][j] + w[k][l]
        const swapA = w[i][k] + w[j][l]
        const swapB = w[i][l] + w[j][k]
        if (swapA > now) {
          partner[i] = k
          partner[k] = i
          partner[j] = l
          partner[l] = j
          improved = true
        } else if (swapB > now) {
          partner[i] = l
          partner[l] = i
          partner[j] = k
          partner[k] = j
          improved = true
        }
      }
    }
  }

  const assignments = []
  const seen = new Set()
  for (let i = 0; i < n; i += 1) {
    const j = partner[i]
    if (j === -1 || seen.has(i)) continue
    seen.add(i)
    seen.add(j)
    assignments.push({
      id: `PAIR-${assignments.length + 1}`,
      group_type: 'pair',
      alias_a: nodes[i].alias_id,
      alias_b: nodes[j].alias_id,
      alias_c: null,
      score: w[i][j],
      match_reasons: why[i][j],
      teacher_confirmed: false,
      teacher_modified: false,
    })
  }

  // DLE-FR-022: 余りが出たら1組だけ3人組にする。
  const leftovers = []
  for (let i = 0; i < n; i += 1) if (partner[i] === -1) leftovers.push(nodes[i].alias_id)

  if (leftovers.length === 1 && assignments.length > 0) {
    const host = assignments[assignments.length - 1]
    host.group_type = 'trio'
    host.alias_c = leftovers[0]
    host.match_reasons = [...host.match_reasons, '3人組：1人が聞き手・記録役を務める']
  } else if (leftovers.length >= 2) {
    assignments.push({
      id: `PAIR-${assignments.length + 1}`,
      group_type: leftovers.length === 3 ? 'trio' : 'pair',
      alias_a: leftovers[0],
      alias_b: leftovers[1],
      alias_c: leftovers[2] || null,
      score: 0,
      match_reasons: ['提出時刻の関係で規則によらず組んだ'],
      teacher_confirmed: false,
      teacher_modified: false,
    })
  }

  return { assignments, unassigned: leftovers.length === 1 && assignments.length === 0 ? leftovers : [] }
}

/** 規則ごとの成立本数（教師ダッシュボードの分布グラフ用） */
export function ruleDistribution(snapshots, rules) {
  return rules.map((r) => {
    const { assignments } = maxWeightMatching(snapshots, r.rule_type)
    const total = assignments.reduce((s, a) => s + a.score, 0)
    return {
      rule: r,
      pairs: assignments.length,
      averageScore: assignments.length ? total / assignments.length : 0,
    }
  })
}

/**
 * 教師の手動変更を、計算済みの割当へ決定論的に適用する。
 * イベントログ（append-only）に残った変更を順に再生するだけなので、
 * 同じログからは常に同じ組み分けが再現される（DLE-FR-023）。
 * 変更は「2組の相手を入れ替える」形に限定し、余りが出ないようにする。
 */
export function applyManualChanges(assignments, manualPairs) {
  const list = assignments.map((a) => ({ ...a, match_reasons: [...a.match_reasons] }))
  const changes = Object.values(manualPairs || {}).sort((x, y) => (x.at < y.at ? -1 : 1))
  for (const c of changes) {
    const i = list.findIndex((a) => a.id === c.pair_id)
    const j = list.findIndex((a) => a.id === c.swap_with_pair_id)
    if (i === -1 || j === -1 || i === j) continue
    const bi = list[i].alias_b
    list[i].alias_b = list[j].alias_b
    list[j].alias_b = bi
    for (const k of [i, j]) {
      list[k].teacher_modified = true
      list[k].score = null
      list[k].match_reasons = ['教師が手動で組み替えた']
    }
  }
  return list
}

/** 割当に含まれない（＝相手がいない）生徒の alias を返す。 */
export function unassignedAliases(aliases, assignments) {
  const used = new Set()
  for (const a of assignments) {
    ;[a.alias_a, a.alias_b, a.alias_c].forEach((x) => x && used.add(x))
  }
  return aliases.filter((x) => !used.has(x))
}

/** 自分が入っている組を探す。selfAlias を添えて返す。 */
export function findPairFor(assignments, alias) {
  const found = assignments.find((a) => a.alias_a === alias || a.alias_b === alias || a.alias_c === alias)
  return found ? { ...found, selfAlias: alias } : null
}
