// C7: 同梱モック＋本人の実データ集計。
// DLE-FR-041: 結論が変わらなくても、根拠追加・推論変更・反証条件明確化を「変化」として数える。
// §12: 5人未満のセルは秘匿する。

export const MIN_CELL = 5

/** 5人未満のセルは数値を返さず null にする。表示側で「5人未満のため非表示」と書く。 */
export function suppress(count) {
  return count > 0 && count < MIN_CELL ? null : count
}

export function countBy(rows, keyFn) {
  const map = new Map()
  for (const r of rows) {
    const k = keyFn(r)
    if (k === undefined || k === null) continue
    map.set(k, (map.get(k) || 0) + 1)
  }
  return map
}

/** 結論コードの分布。version 1 のスナップショットだけを使う。 */
export function claimCodeDistribution(snapshots, claimCodes) {
  const firsts = snapshots.filter((s) => s.version === 1)
  const counts = countBy(firsts, (s) => s.claim_code)
  return claimCodes.map((c) => ({
    id: c.id,
    label: c.label_ja,
    count: counts.get(c.id) || 0,
    total: firsts.length,
  }))
}

/** 推論型の分布（version 1）。 */
export function inferenceDistribution(snapshots, inferenceTypes) {
  const firsts = snapshots.filter((s) => s.version === 1)
  const counts = countBy(firsts, (s) => s.inference_type)
  return inferenceTypes.map((t) => ({
    id: t.id,
    label: t.label_ja,
    count: counts.get(t.id) || 0,
    total: firsts.length,
  }))
}

/** 根拠IDの利用回数。資料は課題ごとに6件。 */
export function evidenceUsage(snapshots, sourceItems, taskId) {
  const firsts = snapshots.filter((s) => s.version === 1)
  const codes = sourceItems.filter((s) => s.task_id === taskId).map((s) => s.source_code)
  const counts = new Map(codes.map((c) => [c, 0]))
  for (const s of firsts) {
    for (const e of s.evidence_ids || []) {
      if (counts.has(e)) counts.set(e, counts.get(e) + 1)
    }
  }
  const rows = codes.map((c) => ({ code: c, count: counts.get(c) || 0 }))
  const max = rows.reduce((m, r) => Math.max(m, r.count), 0)
  return { rows, max, submitted: firsts.length }
}

/**
 * DLE-FR-041 の変化集計。
 * change_type（生徒の自己申告）とは別に、structural_changes を根拠に
 * 「結論は変わらなかったが構造は変わった」件数を出す。
 */
export function changeSummary(revisions, changeTypes) {
  const byType = countBy(revisions, (r) => r.change_type)
  const rows = changeTypes.map((t) => {
    const group = revisions.filter((r) => r.change_type === t.id)
    const structural = group.filter((r) => hasStructuralChange(r))
    return {
      id: t.id,
      label: t.label_ja,
      count: byType.get(t.id) || 0,
      structuralCount: structural.length,
      topElement: dominantElement(group),
    }
  })

  const claimUnchangedButStructural = revisions.filter(
    (r) => !r.structural_changes?.claim_code_changed && hasStructuralChange(r),
  ).length

  return {
    rows,
    total: revisions.length,
    claimUnchangedButStructural,
    elements: {
      evidence_added: revisions.filter((r) => (r.structural_changes?.evidence_added || []).length > 0).length,
      evidence_removed: revisions.filter((r) => (r.structural_changes?.evidence_removed || []).length > 0)
        .length,
      inference_changed: revisions.filter((r) => r.structural_changes?.inference_changed).length,
      falsifier_clarified: revisions.filter((r) => r.structural_changes?.falsifier_clarified).length,
      claim_code_changed: revisions.filter((r) => r.structural_changes?.claim_code_changed).length,
    },
  }
}

export function hasStructuralChange(r) {
  const c = r.structural_changes || {}
  return Boolean(
    c.claim_code_changed ||
      (c.evidence_added || []).length ||
      (c.evidence_removed || []).length ||
      c.inference_changed ||
      c.falsifier_clarified,
  )
}

function dominantElement(group) {
  const tally = {
    根拠の追加: 0,
    根拠の削除: 0,
    推論の型: 0,
    反証条件: 0,
    結論コード: 0,
  }
  for (const r of group) {
    const c = r.structural_changes || {}
    if ((c.evidence_added || []).length) tally['根拠の追加'] += 1
    if ((c.evidence_removed || []).length) tally['根拠の削除'] += 1
    if (c.inference_changed) tally['推論の型'] += 1
    if (c.falsifier_clarified) tally['反証条件'] += 1
    if (c.claim_code_changed) tally['結論コード'] += 1
  }
  const best = Object.entries(tally).sort((a, b) => b[1] - a[1])[0]
  return best && best[1] > 0 ? best[0] : '—'
}

/** 相手要約の本人確認の内訳（DLE-FR-032）。正誤判定ではないので、順位付けはしない。 */
export function confirmationSummary(reconstructions) {
  const labels = {
    accurate: '正確',
    partially_corrected: '一部修正',
    needs_reexplanation: '再説明',
  }
  const counts = countBy(reconstructions, (r) => r.target_confirmation)
  return Object.entries(labels).map(([id, label]) => ({
    id,
    label,
    count: counts.get(id) || 0,
    total: reconstructions.length,
  }))
}

/**
 * 教師の要確認キュー。AIを使わず、決定論的な条件だけで並べる。
 * 未提出 → 再説明要求 → 未割当 → 警告つき提出、の順。
 */
export function reviewQueue({ students, snapshots, reconstructions, assignments }) {
  const submitted = new Set(snapshots.filter((s) => s.version === 1).map((s) => s.alias_id))
  const paired = new Set()
  for (const a of assignments) {
    ;[a.alias_a, a.alias_b, a.alias_c].forEach((x) => x && paired.add(x))
  }
  const queue = []
  for (const st of students) {
    if (!submitted.has(st.alias_id)) {
      queue.push({
        alias_id: st.alias_id,
        kind: '未提出',
        detail: '構造化入力が届いていません。紙の論証は進んでいる可能性があります',
        priority: 1,
      })
    }
  }
  for (const r of reconstructions) {
    if (r.target_confirmation === 'needs_reexplanation') {
      queue.push({
        alias_id: r.target_alias,
        kind: '再説明が必要',
        detail: `${r.author_alias} の要約に対し「再説明」を選択`,
        priority: 2,
      })
    }
  }
  for (const st of students) {
    if (submitted.has(st.alias_id) && !paired.has(st.alias_id)) {
      queue.push({
        alias_id: st.alias_id,
        kind: '未割当',
        detail: '提出済みだが接続先がありません。3人組への合流を検討',
        priority: 3,
      })
    }
  }
  for (const s of snapshots) {
    if (s.version === 1 && (s.warnings || []).length) {
      queue.push({
        alias_id: s.alias_id,
        kind: '警告つき提出',
        detail: s.warnings.join(' / '),
        priority: 4,
      })
    }
  }
  return queue.sort((a, b) => a.priority - b.priority || (a.alias_id < b.alias_id ? -1 : 1))
}

/**
 * 変化種別ごとの「本人確認が取れている人数」。
 * 相手要約に対して本人が確認（正確／一部修正／再説明）を返しているかで数える。
 * 正誤判定ではないため、確認の内訳で優劣はつけない（DLE-FR-032）。
 */
export function confirmationRateByChangeType(revisions, reconstructions, changeTypes) {
  const confirmed = new Set(
    reconstructions.filter((r) => r.target_confirmation).map((r) => r.target_alias),
  )
  const map = new Map()
  for (const t of changeTypes) map.set(t.id, { total: 0, confirmed: 0 })
  for (const r of revisions) {
    const cell = map.get(r.change_type)
    if (!cell) continue
    cell.total += 1
    if (confirmed.has(r.alias_id)) cell.confirmed += 1
  }
  return map
}

/** 議論前後で確信度がどれだけ動いたか。順位付けはせず、分布だけを返す。 */
export function confidenceShift(snapshots) {
  const byAlias = new Map()
  for (const s of snapshots) {
    const cur = byAlias.get(s.alias_id) || {}
    if (s.version === 1) cur.before = s.confidence
    if (s.version >= 2) cur.after = s.confidence
    byAlias.set(s.alias_id, cur)
  }
  const pairs = [...byAlias.values()].filter((v) => v.before != null && v.after != null)
  const up = pairs.filter((v) => v.after > v.before).length
  const down = pairs.filter((v) => v.after < v.before).length
  const same = pairs.length - up - down
  return { up, down, same, n: pairs.length }
}
