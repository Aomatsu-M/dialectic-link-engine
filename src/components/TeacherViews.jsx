import { useMemo, useState } from 'react'
import { CheckCheck, Shuffle } from 'lucide-react'
import { Head, Metric, BarChart, Notice, Status, Empty, Field } from './Ui.jsx'
import {
  claimCodeDistribution,
  inferenceDistribution,
  evidenceUsage,
  changeSummary,
  confirmationSummary,
  confirmationRateByChangeType,
  confidenceShift,

  suppress,
  MIN_CELL,
} from '../lib/aggregate.js'
import { ruleDistribution, scorePair } from '../lib/pairing.js'

/* ------------------------------------------------------------------ */
/* 教師1. 論証マップ（DLE-FR-020 / §12 匿名化）                        */
/* ------------------------------------------------------------------ */
export function TeacherDashboard({
  task,
  session,
  students,
  snapshots,
  claimCodes,
  inferenceTypes,
  rules,
  sources,
  assignments,
  queue,
}) {
  const firsts = snapshots.filter((s) => s.version === 1)
  const claims = claimCodeDistribution(snapshots, claimCodes).map((c) => ({ ...c, count: suppress(c.count) }))
  const inferences = inferenceDistribution(snapshots, inferenceTypes).map((t) => ({
    ...t,
    count: suppress(t.count),
  }))
  const usage = evidenceUsage(snapshots, sources, task.id)
  const dist = useMemo(() => ruleDistribution(firsts, rules), [snapshots, rules]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <Head
        e={`${session.class_id} 組 · ${task.id}`}
        t="意見ではなく、推論の接点をつくる。"
        p="賛否や得意不得意で固定せず、今日その場で書かれた論証構造だけから相補的な対話を組みます。"
      />
      <div className="grid">
        <Metric n={`${firsts.length}`} l="論証提出" d={`${students.length} 名中 · ${Math.round((firsts.length / students.length) * 100)}%`} />
        <Metric n={`${assignments.length}`} l="接続候補" d="すべて理由つき" />
        <Metric n={`${usage.rows.filter((r) => r.count > 0).length}`} l="使用された根拠" d={`資料は ${usage.rows.length} 件`} />
        <Metric n={`${queue.length}`} l="要確認" d={queue.length ? queue[0].kind + ' ほか' : '滞りなし'} />

        <div className="card span7">
          <div className="card-head">
            <h2>接続規則ごとの成立本数と適合度</h2>
            <span className="pill">この授業回のみ</span>
          </div>
          <BarChart
            caption="接続規則ごとの成立本数と適合度の平均"
            altIndex={dist.findIndex((d) => d.rule.id === session.pairing_rule_id)}
            rows={dist.map((d) => ({
              label: d.rule.label_ja,
              value: Number(d.averageScore.toFixed(2)),
              display: `${d.pairs}組・適合度平均 ${d.averageScore.toFixed(1)}`,
            }))}
          />
          <p className="muted">
            採用中の規則：{rules.find((r) => r.id === session.pairing_rule_id)?.label_ja || '—'}
          </p>
        </div>

        <div className="card span5">
          <div className="card-head">
            <h2>根拠の利用</h2>
            <Status tone="neutral">{usage.submitted} 名分</Status>
          </div>
          <BarChart
            caption="根拠IDごとの利用人数"
            rows={usage.rows.map((r) => ({ label: r.code, value: r.count, display: `${r.count}人` }))}
          />
          <p className="muted">
            最多 {usage.max} 人 ／ 未使用の資料{' '}
            {usage.rows.filter((r) => r.count === 0).map((r) => r.code).join(' ') || 'なし'}
          </p>
        </div>

        <div className="card span6">
          <div className="card-head">
            <h2>結論コードの分布</h2>
            <span className="pill">{MIN_CELL}人未満は非表示</span>
          </div>
          <div className="table-scroll">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">結論コード</th>
                  <th scope="col">人数</th>
                </tr>
              </thead>
              <tbody>
                {claims.map((c) => (
                  <tr key={c.id}>
                    <th scope="row">{c.label}</th>
                    <td>{c.count === null ? `${MIN_CELL}人未満のため非表示` : `${c.count} 人`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Notice>
            結論コードは今日の課題のためだけの分類です。生徒に固定の立場ラベルを付けません。
          </Notice>
        </div>

        <div className="card span6">
          <div className="card-head">
            <h2>推論の型の分布</h2>
            <span className="pill">{MIN_CELL}人未満は非表示</span>
          </div>
          <div className="table-scroll">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">推論の型</th>
                  <th scope="col">人数</th>
                </tr>
              </thead>
              <tbody>
                {inferences.map((t) => (
                  <tr key={t.id}>
                    <th scope="row">{t.label}</th>
                    <td>{t.count === null ? `${MIN_CELL}人未満のため非表示` : `${t.count} 人`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </>
  )
}

/* ------------------------------------------------------------------ */
/* 教師2. 接続プレビューと手動変更（DLE-FR-021 / 023 / 024）           */
/* ------------------------------------------------------------------ */
export function TeacherPairs({
  assignments,
  rules,
  ruleId,
  onRuleChange,
  snapshotByAlias,
  onSwap,
  onConfirm,
  confirmedAt,
  unassigned,
}) {
  const [selected, setSelected] = useState('')
  const rule = rules.find((r) => r.id === ruleId)

  return (
    <>
      <Head
        e={`PAIRING PREVIEW · ${assignments.length} 組`}
        t="違いが、対話の理由になる。"
        p="すべての組に決定論的な接続理由があります。理由は構造の違いを述べたもので、優劣の評価ではありません。"
      />
      <div className="grid">
        <div className="card span5">
          <Field label="接続規則" hint="規則を変えると、同じ提出データから別の組み分けが決定論的に作られます。">
            {({ id, describedBy }) => (
              <select id={id} aria-describedby={describedBy} value={ruleId} onChange={(e) => onRuleChange(e.target.value)}>
                {rules.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label_ja}
                  </option>
                ))}
              </select>
            )}
          </Field>
          {rule && <p className="muted">{rule.description_ja}</p>}
          <Notice>
            生徒には「{rule ? rule.neutral_reason_ja : '構造が違います'}」のように、違いだけを伝えます。
          </Notice>
          {unassigned.length > 0 ? (
            <p className="field-error" role="status">
              未割当：{unassigned.join(' / ')}（未提出のため組めていません）
            </p>
          ) : (
            <p className="muted">未割当はありません。</p>
          )}
          <button type="button" className="primary" onClick={onConfirm} disabled={Boolean(confirmedAt)}>
            <CheckCheck size={16} aria-hidden="true" />
            {confirmedAt ? `確定済み ${new Date(confirmedAt).toLocaleTimeString('ja-JP')}` : 'この組み分けを確定して生徒へ公開'}
          </button>
        </div>

        <div className="card span7">
          <div className="card-head">
            <h2>組み分け</h2>
            <span className="pill">同じ提出データからは常に同じ結果</span>
          </div>
          <Field label="入れ替え先の組" hint="選んだ組と、下の「入れ替え」を押した組とで、相手side（B）を交換します。">
            {({ id }) => (
              <select id={id} value={selected} onChange={(e) => setSelected(e.target.value)}>
                <option value="">選んでください</option>
                {assignments.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.id}：{a.alias_a} ↔ {a.alias_b}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <div className="list">
            {assignments.map((a) => {
              const sa = snapshotByAlias[a.alias_a]
              const sb = snapshotByAlias[a.alias_b]
              const live = sa && sb && rule ? scorePair(sa, sb, rule.rule_type) : null
              return (
                <div className="row" key={a.id}>
                  <div>
                    <div className="row-title">
                      {a.alias_a} ↔ {a.alias_b}
                      {a.alias_c ? ` ↔ ${a.alias_c}` : ''}
                      {a.group_type === 'trio' && <span className="pill"> 3人組</span>}
                    </div>
                    <div className="row-sub">
                      {(a.match_reasons || []).join(' ／ ')}
                      {live && ` ／ 適合度 ${live.score} / 10`}
                    </div>
                  </div>
                  <Status tone="neutral">{a.teacher_modified ? '教師が変更' : '規則どおり'}</Status>
                  <button
                    type="button"
                    className="ghost"
                    disabled={!selected || selected === a.id}
                    onClick={() => onSwap(a.id, selected)}
                  >
                    <Shuffle size={15} aria-hidden="true" /> 入れ替え
                  </button>
                </div>
              )
            })}
          </div>
          {assignments.length === 0 && <Empty>まだ提出がありません。</Empty>}
        </div>
      </div>
    </>
  )
}

/* ------------------------------------------------------------------ */
/* 教師3. 議論前後（DLE-FR-040 / 041）                                 */
/* ------------------------------------------------------------------ */
export function TeacherChange({ revisions, changeTypes, reconstructions, snapshots }) {
  const summary = changeSummary(revisions, changeTypes)
  const confirm = confirmationSummary(reconstructions)
  const rate = confirmationRateByChangeType(revisions, reconstructions, changeTypes)
  const shift = confidenceShift(snapshots)

  return (
    <>
      <Head
        e="BEFORE / AFTER"
        t="変わったのは、結論だけではない。"
        p="結論が変わらなかった人も、根拠を足したり推論の型を変えたりしています。それも変化として数えます。"
      />
      <div className="grid">
        {summary.rows.map((r) => (
          <Metric key={r.id} n={`${r.count}`} l={r.label} d={`構造の変化 ${r.structuralCount} 件`} />
        ))}

        <div className="card span12">
          <div className="card-head">
            <h2>変化種別ごとの内訳</h2>
            <span className="pill">n = {summary.total}</span>
          </div>
          <div className="table-scroll">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">変化</th>
                  <th scope="col">人数</th>
                  <th scope="col">よく変わった要素</th>
                  <th scope="col">構造の変化あり</th>
                  <th scope="col">本人確認</th>
                </tr>
              </thead>
              <tbody>
                {summary.rows.map((r) => {
                  const c = rate.get(r.id) || { total: 0, confirmed: 0 }
                  return (
                    <tr key={r.id}>
                      <th scope="row">{r.label}</th>
                      <td>{r.count}</td>
                      <td>{r.topElement}</td>
                      <td>{r.structuralCount}</td>
                      <td>
                        {c.total === 0 ? '—' : `${c.confirmed} / ${c.total}`}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <Notice>
            結論を維持した {summary.rows.find((r) => r.id === 'CT-maintain')?.count ?? 0} 名のうち、
            {summary.rows.find((r) => r.id === 'CT-maintain')?.structuralCount ?? 0} 名は根拠や推論を変えています。
            「変わらなかった」ではありません。
          </Notice>
        </div>

        <div className="card span7">
          <div className="card-head">
            <h2>どの要素が変わったか</h2>
            <span className="pill">結論不変でも数える</span>
          </div>
          <BarChart
            caption="変化した論証の要素"
            rows={[
              { label: '根拠の追加', value: summary.elements.evidence_added },
              { label: '根拠の削除', value: summary.elements.evidence_removed },
              { label: '推論の型', value: summary.elements.inference_changed },
              { label: '反証条件', value: summary.elements.falsifier_clarified },
              { label: '結論コード', value: summary.elements.claim_code_changed },
            ].map((r) => ({ ...r, display: `${r.value}人` }))}
          />
          <p className="muted">
            結論コードは変わらなかったが構造は変わった：{summary.claimUnchangedButStructural} 名
          </p>
        </div>

        <div className="card span5">
          <div className="card-head">
            <h2>相手要約への本人確認</h2>
            <span className="pill">DLE-FR-032</span>
          </div>
          <div className="table-scroll">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">確認</th>
                  <th scope="col">件数</th>
                </tr>
              </thead>
              <tbody>
                {confirm.map((c) => (
                  <tr key={c.id}>
                    <th scope="row">{c.label}</th>
                    <td>
                      {suppress(c.count) === null
                        ? `${MIN_CELL}人未満のため非表示`
                        : `${c.count} / ${c.total}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Notice>「再説明」は失敗ではありません。説明のやり直しが要る箇所が見えたということです。</Notice>
          <h3 className="sub-h">確信度の動き</h3>
          <p className="muted">
            上がった {shift.up} 名 ／ 下がった {shift.down} 名 ／ 変わらない {shift.same} 名（n = {shift.n}）。
            確信度が下がったこと自体は問題ではありません。
          </p>
        </div>
      </div>
    </>
  )
}

/* ------------------------------------------------------------------ */
/* 教師4. 要確認キュー（AIは使わず決定論的な条件だけ）                 */
/* ------------------------------------------------------------------ */
export function TeacherQueue({ queue, reviewed, onCheck }) {
  return (
    <>
      <Head
        e="REVIEW QUEUE"
        t="機械が判定しない代わりに、見る順番だけを決める。"
        p="未提出・再説明・未割当・警告つき提出の順で並べています。優劣の順位ではありません。"
      />
      <div className="card">
        {queue.length === 0 ? (
          <Empty>いま確認が必要な生徒はいません。</Empty>
        ) : (
          <div className="list">
            {queue.map((q, i) => {
              const done = reviewed.includes(q.alias_id + q.kind)
              return (
                <div className="row" key={`${q.alias_id}-${q.kind}-${i}`}>
                  <div>
                    <div className="row-title">
                      {q.alias_id}：{q.kind}
                    </div>
                    <div className="row-sub">{q.detail}</div>
                  </div>
                  <Status tone={done ? 'ok' : 'warn'}>{done ? '確認済み' : '未確認'}</Status>
                  <button type="button" className="ghost" disabled={done} onClick={() => onCheck(q.alias_id + q.kind)}>
                    確認した
                  </button>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </>
  )
}
