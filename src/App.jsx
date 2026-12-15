import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  GitBranch,
  LayoutDashboard,
  Link2,
  MessageCircle,
  BarChart3,
  Settings,
  FilePenLine,
  RefreshCcw,
  CalendarClock,
  ListChecks,
  Lock,
  Users,
} from 'lucide-react'

import sessionsData from '@data/sessions.json'
import tasksData from '@data/discussion_tasks.json'
import sourceItemsData from '@data/source_items.json'
import claimCodesData from '@data/claim_codes.json'
import inferenceTypesData from '@data/inference_types.json'
import pairingRulesData from '@data/pairing_rules.json'
import changeTypesData from '@data/change_types.json'
import evidenceForChangeData from '@data/evidence_for_change.json'
import phraseBankData from '@data/phrase_bank.json'
import transferTasksData from '@data/transfer_tasks.json'
import studentsData from '@data/students.mock.json'
import snapshotsData from '@data/argument_snapshots.mock.json'
import reconstructionsData from '@data/peer_reconstructions.mock.json'
import revisionsData from '@data/revision_records.mock.json'

import {
  appendEvent,
  clearEvents,
  deriveState,
  initialSnapshot,
  loadEvents,
} from './lib/storage.js'
import { maxWeightMatching, applyManualChanges, unassignedAliases, findPairFor } from './lib/pairing.js'
import { reviewQueue } from './lib/aggregate.js'
import { BottomTabs, Notice, Field } from './components/Ui.jsx'
import {
  PaperView,
  StructureView,
  PairView,
  DialogueView,
  ReconstructionView,
  ReviseView,
  TransferView,
} from './components/StudentViews.jsx'
import { TeacherDashboard, TeacherPairs, TeacherChange, TeacherQueue } from './components/TeacherViews.jsx'

/* ------------------------------------------------------------------ */
/* データは @data/ の正本だけを読む（C6）。src/ にデータは置かない。   */
/* ------------------------------------------------------------------ */
const SESSION = sessionsData[0]
const TASK = tasksData.find((t) => t.id === SESSION.task_id) || tasksData[0]
const SOURCES = sourceItemsData.filter((s) => s.task_id === TASK.id)
const TRANSFER_TASK = transferTasksData.find((t) => t.source_task_id === TASK.id) || transferTasksData[0]

/** 操作しているのは、モックに提出記録のない生徒。ここに実データが入る。 */
const SELF_ALIAS = 'S-27'
const SELF_STUDENT = studentsData.find((s) => s.alias_id === SELF_ALIAS) || studentsData[0]

const DAY_MS = 24 * 60 * 60 * 1000

export default function App() {
  const [role, setRole] = useState('student')
  const [view, setView] = useState('paper')
  const [events, setEvents] = useState(() => loadEvents())
  const [toast, setToast] = useState('')
  const [ruleId, setRuleId] = useState(SESSION.pairing_rule_id)
  const [dayOffset, setDayOffset] = useState(0)

  const state = useMemo(() => deriveState(events), [events])

  const push = useCallback((type, payload) => {
    appendEvent(type, payload)
    setEvents(loadEvents())
  }, [])

  const say = useCallback((t) => {
    setToast(t)
    window.setTimeout(() => setToast(''), 2400)
  }, [])

  /* --------------- C7: 同梱モック38人分＋本人の実データを合わせて集計 --------------- */
  const selfSnapshots = useMemo(
    () =>
      state.snapshots.map((s, i) => ({
        ...s,
        id: `DLE-AS-SELF-${i + 1}`,
        session_id: SESSION.id,
        alias_id: SELF_ALIAS,
        source: 'self',
      })),
    [state.snapshots],
  )

  const allSnapshots = useMemo(() => [...snapshotsData, ...selfSnapshots], [selfSnapshots])
  const firstSnapshots = useMemo(() => allSnapshots.filter((s) => s.version === 1), [allSnapshots])
  const myInitial = initialSnapshot(state)

  /* --------------- DLE-FR-021: 提出データから毎回その場で組み分けを計算 --------------- */
  const rule = pairingRulesData.find((r) => r.id === ruleId) || pairingRulesData[0]

  const computed = useMemo(
    () => maxWeightMatching(firstSnapshots, rule.rule_type),
    [firstSnapshots, rule.rule_type],
  )

  const assignments = useMemo(
    () =>
      applyManualChanges(computed.assignments, state.manualPairs).map((a) => ({
        ...a,
        session_id: SESSION.id,
        rule_id: rule.id,
      })),
    [computed.assignments, state.manualPairs, rule.id],
  )

  const unassigned = useMemo(
    () => unassignedAliases(studentsData.map((s) => s.alias_id), assignments),
    [assignments],
  )

  const snapshotByAlias = useMemo(
    () => Object.fromEntries(firstSnapshots.map((s) => [s.alias_id, s])),
    [firstSnapshots],
  )

  // 教師が確定するまで、生徒には相手を出さない（DLE-FR-023）。
  const myPair = useMemo(
    () => (state.pairingConfirmedAt ? findPairFor(assignments, SELF_ALIAS) : null),
    [assignments, state.pairingConfirmedAt],
  )
  const partnerAlias = myPair
    ? myPair.alias_a === SELF_ALIAS
      ? myPair.alias_b
      : myPair.alias_a
    : null
  const partnerSnapshot = partnerAlias ? snapshotByAlias[partnerAlias] || null : null

  /* 相手役が書いた「あなたの論証の要約」。同梱モックであることは画面に明示される。 */
  const incoming = useMemo(() => {
    if (!partnerAlias) return null
    const found = reconstructionsData.find((r) => r.author_alias === partnerAlias)
    return found ? { ...found, target_alias: SELF_ALIAS } : null
  }, [partnerAlias])

  const allReconstructions = useMemo(() => {
    const extra = []
    if (state.reconstruction) {
      extra.push({
        id: 'DLE-PR-SELF-OUT',
        pair_id: myPair ? myPair.id : null,
        author_alias: SELF_ALIAS,
        target_alias: state.reconstruction.target_alias,
        reconstructed_claim: state.reconstruction.reconstructed_claim,
        evidence_ids: state.reconstruction.evidence_ids,
        inference_type: state.reconstruction.inference_type,
        target_confirmation: null,
        correction_note: '',
        mode: 'live',
        submitted_at: state.reconstruction.submitted_at,
      })
    }
    if (incoming && state.confirmationReceived) {
      extra.push({
        id: 'DLE-PR-SELF-IN',
        pair_id: myPair ? myPair.id : null,
        author_alias: partnerAlias,
        target_alias: SELF_ALIAS,
        reconstructed_claim: incoming.reconstructed_claim,
        evidence_ids: incoming.evidence_ids,
        inference_type: incoming.inference_type,
        target_confirmation: state.confirmationReceived.verdict,
        correction_note: state.confirmationReceived.correction_note,
        mode: 'live',
        submitted_at: state.confirmationReceived.at,
      })
    }
    return [...reconstructionsData, ...extra]
  }, [state.reconstruction, state.confirmationReceived, incoming, partnerAlias, myPair])

  const allRevisions = useMemo(() => {
    if (!state.revision) return revisionsData
    return [
      ...revisionsData,
      {
        id: 'DLE-RR-SELF',
        session_id: SESSION.id,
        alias_id: SELF_ALIAS,
        before_snapshot_id: 'DLE-AS-SELF-1',
        after_snapshot_id: 'DLE-AS-SELF-2',
        change_type: state.revision.change_type,
        evidence_for_change: state.revision.evidence_for_change,
        structural_changes: state.revision.structural_changes,
        paper_attestation: state.revision.paper_attestation,
        submitted_at: state.revision.submitted_at,
      },
    ]
  }, [state.revision])

  const queue = useMemo(
    () =>
      reviewQueue({
        students: studentsData,
        snapshots: allSnapshots,
        reconstructions: allReconstructions,
        assignments,
      }),
    [allSnapshots, allReconstructions, assignments],
  )

  /* ---------------------------- C3: フェーズゲート ---------------------------- */
  const studentStep = !state.paperDoneAt
    ? 0
    : !myInitial
      ? 1
      : !state.dialogueStartedAt
        ? 2
        : !state.dialogueFinishedAt
          ? 3
          : !(state.reconstruction && state.confirmationReceived)
            ? 4
            : !state.revision
              ? 5
              : 6

  const studentNav = [
    { id: 'paper', label: '紙で論証', Icon: FilePenLine, need: 0 },
    {
      id: 'structure',
      label: '構造化入力',
      Icon: GitBranch,
      need: 1,
      reason: '紙で5つの要素を書き終えてから開きます。',
    },
    {
      id: 'pair',
      label: '接続相手',
      Icon: Link2,
      need: 2,
      reason: '初版を固定すると、接続相手と接続理由が出ます。',
    },
    {
      id: 'dialogue',
      label: '対話ガイド',
      Icon: MessageCircle,
      need: 3,
      reason: '接続画面から対話を開始すると、時間の進行が始まります。',
    },
    {
      id: 'reconstruct',
      label: '相手の要約',
      Icon: Users,
      need: 4,
      reason: '対話を終えると、相手の論証を言い直す画面が開きます。',
    },
    {
      id: 'revise',
      label: '再構成',
      Icon: RefreshCcw,
      need: 5,
      reason: '要約の提出と、届いた要約への確認の両方が済むと開きます。',
    },
    {
      id: 'transfer',
      label: '遅延課題',
      Icon: CalendarClock,
      need: 6,
      reason: '再構成を第2版として記録すると、後日の課題が予約されます。',
    },
  ].map((n) => ({ ...n, disabled: studentStep < n.need }))

  const teacherNav = [
    { id: 'dash', label: '論証マップ', Icon: LayoutDashboard, disabled: false },
    { id: 'pairs', label: '接続プレビュー', Icon: Link2, disabled: false },
    { id: 'change', label: '議論前後', Icon: BarChart3, disabled: false },
    { id: 'queue', label: '要確認', Icon: ListChecks, disabled: false },
  ]

  const nav = role === 'teacher' ? teacherNav : studentNav

  // サイドナビ／ボトムタブからロック済みの画面へ飛び越えられないようにする（C3）
  useEffect(() => {
    const current = nav.find((n) => n.id === view)
    if (!current) {
      setView(role === 'teacher' ? 'dash' : 'paper')
    } else if (current.disabled) {
      const fallback = [...nav].reverse().find((n) => !n.disabled)
      setView(fallback ? fallback.id : 'paper')
    }
  }, [view, role, studentStep]) // eslint-disable-line react-hooks/exhaustive-deps

  const today = useMemo(() => new Date(Date.now() + dayOffset * DAY_MS), [dayOffset])

  return (
    <div className="app" style={{ '--accent': '#d05b54', '--accent2': '#3b6f8d' }}>
      <a className="skip-link" href="#main">
        本文へ移動
      </a>
      <header className="topbar">
        <div className="brand">
          <div className="logo" aria-hidden="true">
            <GitBranch size={19} />
          </div>
          <span>Dialectic Link Engine</span>
        </div>
        <div className="top-actions">
          <div className="role" role="group" aria-label="役割の切り替え">
            <button
              type="button"
              className={role === 'teacher' ? 'active' : ''}
              aria-pressed={role === 'teacher'}
              onClick={() => {
                setRole('teacher')
                setView('dash')
              }}
            >
              教員
            </button>
            <button
              type="button"
              className={role === 'student' ? 'active' : ''}
              aria-pressed={role === 'student'}
              onClick={() => {
                setRole('student')
                setView(studentNav.filter((n) => !n.disabled).slice(-1)[0].id)
              }}
            >
              生徒
            </button>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="この端末の記録を消す（デモ用）"
            title="この端末の記録を消す（デモ用）"
            onClick={() => {
              clearEvents()
              setEvents([])
              setView(role === 'teacher' ? 'dash' : 'paper')
              say('この端末の記録を消しました')
            }}
          >
            <Settings size={17} aria-hidden="true" />
          </button>
        </div>
      </header>

      <div className="shell">
        <aside>
          <p className="nav-label">Argument links</p>
          <nav className="nav" aria-label="画面切り替え">
            {nav.map(({ id, label, Icon, disabled }) => (
              <button
                key={id}
                type="button"
                className={view === id ? 'active' : ''}
                aria-current={view === id ? 'page' : undefined}
                disabled={disabled}
                aria-describedby={disabled ? `why-${id}` : undefined}
                onClick={() => setView(id)}
              >
                <Icon size={16} aria-hidden="true" />
                {label}
                {disabled && <Lock size={13} aria-hidden="true" className="nav-lock" />}
              </button>
            ))}
          </nav>
          {nav
            .filter((n) => n.disabled)
            .map((n) => (
              <p className="nav-why" id={`why-${n.id}`} key={n.id}>
                <b>{n.label}</b>：{n.reason}
              </p>
            ))}
          <div className="side-note">
            <strong>立場ではなく、構造でつなぐ。</strong>
            <p>
              その授業回の論証だけを使い、固定のラベルを作りません。
              {role === 'student' && ` あなたの表示名は ${SELF_STUDENT.alias_id}（毎回変わります）。`}
            </p>
          </div>
        </aside>

        <main id="main">
          {role === 'teacher' ? (
            <>
              {view === 'dash' && (
                <TeacherDashboard
                  task={TASK}
                  session={SESSION}
                  students={studentsData}
                  snapshots={allSnapshots}
                  claimCodes={claimCodesData}
                  inferenceTypes={inferenceTypesData}
                  rules={pairingRulesData}
                  sources={sourceItemsData}
                  assignments={assignments}
                  queue={queue}
                />
              )}
              {view === 'pairs' && (
                <TeacherPairs
                  assignments={assignments}
                  rules={pairingRulesData}
                  ruleId={ruleId}
                  onRuleChange={setRuleId}
                  snapshotByAlias={snapshotByAlias}
                  unassigned={unassigned}
                  confirmedAt={state.pairingConfirmedAt}
                  onSwap={(pairId, swapWith) => {
                    push('pair_manually_changed', {
                      pair_id: pairId,
                      swap_with_pair_id: swapWith,
                      at: new Date().toISOString(),
                    })
                    say('組み分けを手動で変更しました（変更は記録されます）')
                  }}
                  onConfirm={() => {
                    push('pairing_confirmed', { rule_id: ruleId, pairs: assignments.length })
                    say('組み分けを確定し、生徒の画面に接続相手を出しました')
                  }}
                />
              )}
              {view === 'change' && (
                <TeacherChange
                  revisions={allRevisions}
                  changeTypes={changeTypesData}
                  reconstructions={allReconstructions}
                  snapshots={allSnapshots}
                />
              )}
              {view === 'queue' && (
                <TeacherQueue
                  queue={queue}
                  reviewed={state.reviewedAliases}
                  onCheck={(key) => {
                    push('review_checked', { alias_id: key })
                    say('確認済みにしました')
                  }}
                />
              )}
            </>
          ) : (
            <>
              {view === 'paper' && (
                <PaperView
                  task={TASK}
                  sources={SOURCES}
                  phrases={phraseBankData}
                  done={Boolean(state.paperDoneAt)}
                  onDone={() => {
                    push('paper_done', { task_id: TASK.id })
                    setView('structure')
                    say('紙の論証を記録しました。次は5つの要素を入力します')
                  }}
                />
              )}
              {view === 'structure' && (
                <StructureView
                  task={TASK}
                  sources={SOURCES}
                  claimCodes={claimCodesData}
                  inferenceTypes={inferenceTypesData}
                  session={SESSION}
                  locked={myInitial}
                  say={say}
                  onLock={(payload) => {
                    push('snapshot_locked', payload)
                    setView('pair')
                    say('初版を固定しました。上書きはできません')
                  }}
                />
              )}
              {view === 'pair' && (
                <PairView
                  pair={myPair}
                  partnerSnapshot={partnerSnapshot}
                  rule={rule}
                  claimCodes={claimCodesData}
                  inferenceTypes={inferenceTypesData}
                  started={Boolean(state.dialogueStartedAt)}
                  onStart={() => {
                    push('dialogue_started', { pair_id: myPair ? myPair.id : null })
                    setView('dialogue')
                  }}
                />
              )}
              {view === 'dialogue' && (
                <DialogueView
                  startedAt={state.dialogueStartedAt}
                  onFinish={() => {
                    push('dialogue_finished', { pair_id: myPair ? myPair.id : null })
                    setView('reconstruct')
                  }}
                />
              )}
              {view === 'reconstruct' && (
                <ReconstructionView
                  partnerAlias={partnerAlias}
                  sources={SOURCES}
                  inferenceTypes={inferenceTypesData}
                  reconstruction={state.reconstruction}
                  incoming={incoming}
                  confirmation={state.confirmationReceived}
                  onSubmit={(payload) => {
                    push('reconstruction_submitted', { ...payload, pair_id: myPair ? myPair.id : null })
                    say('要約を相手に送りました。合っているかを決めるのは相手です')
                  }}
                  onConfirm={(payload) => {
                    push('confirmation_received', payload)
                    say('確認を記録しました')
                  }}
                  onNext={() => setView('revise')}
                />
              )}
              {view === 'revise' && (
                <ReviseView
                  initial={myInitial}
                  sources={SOURCES}
                  inferenceTypes={inferenceTypesData}
                  changeTypes={changeTypesData}
                  evidenceForChange={evidenceForChangeData}
                  claimCodes={claimCodesData}
                  revision={state.revision}
                  onSubmit={({ next_snapshot, ...record }) => {
                    push('revision_submitted', record)
                    push('snapshot_locked', { ...next_snapshot, session_id: SESSION.id })
                    say('第2版として記録しました。初版はそのまま残ります')
                  }}
                />
              )}
              {view === 'transfer' && (
                <>
                  <div className="card span12 demo-clock">
                    <Field
                      label={`デモ用の日付送り：+${dayOffset} 日（表示上の今日 ${today.toLocaleDateString('ja-JP')}）`}
                      hint="実運用では実際の日付を使います。開封日の挙動を確認するための操作です。"
                    >
                      {({ id, describedBy }) => (
                        <input
                          id={id}
                          aria-describedby={describedBy}
                          type="range"
                          min="0"
                          max="40"
                          step="1"
                          value={dayOffset}
                          aria-valuetext={`${dayOffset} 日後`}
                          onChange={(e) => setDayOffset(Number(e.target.value))}
                        />
                      )}
                    </Field>
                    <Notice>
                      遅延課題は予定日まで開きません。前回の言い回しを写せない状態で解くためです。
                    </Notice>
                  </div>
                  <TransferView
                    task={TRANSFER_TASK}
                    today={today}
                    transfer={state.transfer}
                    inferenceTypes={inferenceTypesData}
                    claimCodes={claimCodesData}
                    onSubmit={(payload) => {
                      push('transfer_submitted', payload)
                      say('遅延課題を提出しました。採点は教師が匿名で行います')
                    }}
                  />
                </>
              )}
            </>
          )}
        </main>

        {toast && (
          <div className="toast" role="status">
            {toast}
          </div>
        )}
      </div>

      <BottomTabs items={nav} view={view} setView={setView} />
    </div>
  )
}
