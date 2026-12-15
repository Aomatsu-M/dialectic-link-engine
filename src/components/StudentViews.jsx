import { useMemo, useState } from 'react'
import { ArrowRight, LockKeyhole, Scale, ShieldCheck, Users, RefreshCcw, CalendarClock } from 'lucide-react'
import { Head, Field, Notice, Status, Empty } from './Ui.jsx'
import { useCountdown, DIALOGUE_STEPS, DIALOGUE_TOTAL, currentStepIndex, formatMMSS } from '../lib/useCountdown.js'

/* ------------------------------------------------------------------ */
/* 1. 紙で論証（0〜12分）                                              */
/* DLE-FR-004 / 受入基準1: 他者回答・模範論証・検索導線を出さない。    */
/* ------------------------------------------------------------------ */
export function PaperView({ task, sources, phrases, onDone, done }) {
  const [showPhrases, setShowPhrases] = useState(false)
  return (
    <>
      <Head
        e={`PAPER FIRST · ${task.paper_minutes}:00`}
        t="誰の意見も見る前に、紙に描く。"
        p="この画面には問い・資料・語彙支援しかありません。他の人の回答、模範論証、検索は表示しません。"
      />
      <div className="grid">
        <div className="card span7">
          <div className="card-head">
            <h2>今日の問い</h2>
            <span className="pill">{task.id}</span>
          </div>
          <p className="prompt-en" lang="en">
            {task.prompt}
          </p>
          <p className="muted">{task.prompt_ja}</p>
          <h3 className="sub-h">紙に書く5つ</h3>
          <ol className="numbered">
            <li>主張（1文）</li>
            <li>使う根拠の記号（最大3件）</li>
            <li>根拠と主張のつなぎ方</li>
            <li>その主張が成り立たなくなる条件</li>
            <li>いまの確信の度合い</li>
          </ol>
          <Notice>
            <ShieldCheck size={15} aria-hidden="true" /> 端末で入力するのは、この5つを短く言い換えたものだけです。全文の清書はしません。
          </Notice>
        </div>

        <div className="card span5">
          <div className="card-head">
            <h2>語彙支援</h2>
            <span className="pill">主張の候補は出しません</span>
          </div>
          <ul className="chiplist">
            {task.vocabulary_support.map((w) => (
              <li key={w} lang="en">
                {w}
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="ghost"
            aria-expanded={showPhrases}
            onClick={() => setShowPhrases((v) => !v)}
          >
            表現の枠を{showPhrases ? '閉じる' : '見る'}（空欄は自分で埋めます）
          </button>
          {showPhrases && (
            <ul className="phrase-list">
              {phrases.map((p) => (
                <li key={p.id}>
                  <span className="phrase-fn">{p.function_ja}</span>
                  <span lang="en">{p.phrase_en}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="card span12">
          <div className="card-head">
            <h2>共通資料（この6件だけを根拠にします）</h2>
            <span className="pill">E1–E6</span>
          </div>
          <div className="source-grid">
            {sources.map((s) => (
              <article className="source" key={s.id}>
                <h3>
                  <span className="code">{s.source_code}</span> <span className="muted">{s.word_count} words</span>
                </h3>
                <p lang="en">{s.content}</p>
                <p className="cite">{s.citation}</p>
              </article>
            ))}
          </div>
        </div>

        <div className="card span12">
          <div className="paper-box">
            <div className="paper-icon">
              <Scale aria-hidden="true" />
            </div>
            <h2>紙の論証ができたら、次へ</h2>
            <p className="muted">まだ端末に入力しません。紙が終わってから押してください。</p>
            <button type="button" className="primary" onClick={onDone} disabled={done}>
              {done ? '紙の論証：完了済み' : '紙の論証ができた'}
            </button>
          </div>
        </div>
      </div>
    </>
  )
}

/* ------------------------------------------------------------------ */
/* 2. 構造化入力とロック（12〜16分）                                    */
/* C1: 主張・反証条件・推論・根拠のいずれもプリセットしない。          */
/* ------------------------------------------------------------------ */
export function StructureView({ task, sources, claimCodes, inferenceTypes, session, locked, onLock, say }) {
  const [claim, setClaim] = useState('')
  const [claimCode, setClaimCode] = useState('')
  const [evidence, setEvidence] = useState([])
  const [inference, setInference] = useState('')
  const [note, setNote] = useState('')
  const [confidence, setConfidence] = useState(50)
  const [falsifier, setFalsifier] = useState('')
  const [warned, setWarned] = useState(false)

  const codes = sources.map((s) => s.source_code)

  const toggleEvidence = (code) => {
    setEvidence((prev) => {
      if (prev.includes(code)) return prev.filter((c) => c !== code)
      if (prev.length >= 3) {
        say('根拠は最大3件までです')
        return prev
      }
      return [...prev, code]
    })
  }

  // DLE-FR-013: 警告は出すが、教師設定により提出は許可できる。
  const warnings = useMemo(() => {
    const w = []
    if (evidence.length === 0) w.push('根拠が選ばれていません')
    if (falsifier.trim().length === 0) w.push('反証条件が空です')
    if (claim.trim() && falsifier.trim() && claim.trim() === falsifier.trim())
      w.push('主張と反証条件が同じ文です')
    return w
  }, [evidence, falsifier, claim])

  const hardErrors = []
  if (claim.trim().length === 0) hardErrors.push('主張')
  if (!claimCode) hardErrors.push('結論コード')
  if (!inference) hardErrors.push('推論の接続')
  if (claim.length > 300) hardErrors.push('主張が300字を超えています')
  if (falsifier.length > 300) hardErrors.push('反証条件が300字を超えています')

  const canSubmit = hardErrors.length === 0 && (warnings.length === 0 || session.allow_submit_with_warning)

  if (locked) {
    return (
      <>
        <Head e="LOCKED" t="初版は固定されています。" p="上書きはできません。訂正するときは新しい版として追加されます（DLE-FR-012）。" />
        <div className="card">
          <SnapshotCard snapshot={locked} claimCodes={claimCodes} inferenceTypes={inferenceTypes} />
        </div>
      </>
    )
  }

  const submit = () => {
    if (warnings.length && !warned) {
      setWarned(true)
      say('警告があります。内容を確かめてから、もう一度押してください')
      return
    }
    onLock({
      session_id: session.id,
      version: 1,
      claim: claim.trim(),
      claim_code: claimCode,
      evidence_ids: evidence,
      inference_type: inference,
      inference_note: note.trim(),
      confidence: Number(confidence),
      falsifier: falsifier.trim(),
      warnings,
    })
  }

  return (
    <>
      <Head
        e="STRUCTURE, NOT ESSAY"
        t="全文ではなく、5つの要素へ。"
        p="紙に書いた自由な論証を、接続に必要な構造だけに変換します。中身はすべてあなたが埋めます。"
      />
      <div className="grid">
        <div className="card span7">
          <Field label="主張（1〜300字）" hint="紙に書いた結論を、そのまま1文で写します。">
            {({ id, describedBy }) => (
              <textarea
                id={id}
                aria-describedby={describedBy}
                rows={2}
                value={claim}
                maxLength={300}
                onChange={(e) => setClaim(e.target.value)}
                placeholder="紙に書いた主張を1文で"
              />
            )}
          </Field>

          <Field label="結論コード" hint="この授業回だけの分類です。あなたの立場のラベルではありません。">
            {({ id, describedBy }) => (
              <select id={id} aria-describedby={describedBy} value={claimCode} onChange={(e) => setClaimCode(e.target.value)}>
                <option value="">選んでください</option>
                {claimCodes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label_ja}
                  </option>
                ))}
              </select>
            )}
          </Field>

          <fieldset className="field">
            <legend>根拠ID（最大3件）</legend>
            <p className="field-hint">紙で実際に使った資料だけを選びます。選択済み {evidence.length} / 3</p>
            <div className="tabs" role="group" aria-label="根拠IDの選択">
              {codes.map((c) => {
                const on = evidence.includes(c)
                return (
                  <button
                    type="button"
                    key={c}
                    aria-pressed={on}
                    className={on ? 'active' : ''}
                    onClick={() => toggleEvidence(c)}
                  >
                    {on ? '✓ ' : ''}
                    {c}
                  </button>
                )
              })}
            </div>
          </fieldset>

          <Field label="推論の接続" hint="根拠から主張へ、どうつないだかの「型」を選びます。内容ではありません。">
            {({ id, describedBy }) => (
              <select id={id} aria-describedby={describedBy} value={inference} onChange={(e) => setInference(e.target.value)}>
                <option value="">選んでください</option>
                {inferenceTypes.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label_ja}（{t.description_ja}）
                  </option>
                ))}
              </select>
            )}
          </Field>

          {inference && (
            <Notice tone="ask">
              確かめる問い：{inferenceTypes.find((t) => t.id === inference)?.check_question_ja}
            </Notice>
          )}

          <Field label="推論の説明（任意・0〜300字）">
            {({ id }) => (
              <textarea
                id={id}
                rows={2}
                maxLength={300}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="型を選んだ理由を自分の言葉で（空欄でも提出できます）"
              />
            )}
          </Field>

          <Field label="反証条件（1〜300字）" hint="「どんなことが分かったら、この主張は成り立たなくなるか」を書きます。">
            {({ id, describedBy }) => (
              <textarea
                id={id}
                aria-describedby={describedBy}
                rows={2}
                maxLength={300}
                value={falsifier}
                onChange={(e) => setFalsifier(e.target.value)}
                placeholder="紙に書いた反証条件をそのまま"
              />
            )}
          </Field>

          <Field label={`確信度 ${confidence} / 100`}>
            {({ id }) => (
              <input
                id={id}
                type="range"
                min="0"
                max="100"
                step="1"
                value={confidence}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={confidence}
                aria-valuetext={`${confidence} パーセント`}
                onChange={(e) => setConfidence(e.target.value)}
              />
            )}
          </Field>
        </div>

        <div className="card span5">
          <div className="card-head">
            <h2>提出前の確認</h2>
            <span className="pill">DLE-FR-013</span>
          </div>
          {hardErrors.length > 0 && (
            <p className="field-error" role="status">
              未入力：{hardErrors.join(' / ')}
            </p>
          )}
          {warnings.length > 0 ? (
            <ul className="warnlist" aria-live="polite">
              {warnings.map((w) => (
                <li key={w}>
                  <Status tone="warn">警告</Status> {w}
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">警告はありません。</p>
          )}
          {warnings.length > 0 && session.allow_submit_with_warning && (
            <Notice tone="warn">
              教師の設定により、警告があっても提出できます。警告の内容は記録されます。
            </Notice>
          )}
          <Notice>
            <LockKeyhole size={15} aria-hidden="true" /> 提出すると初版が時刻付きで固定され、あとから書き換えられません。
          </Notice>
          <button type="button" className="primary" disabled={!canSubmit} onClick={submit}>
            {warned && warnings.length ? '警告を承知で初版を固定' : '初版を固定する'} <ArrowRight size={16} aria-hidden="true" />
          </button>
          {!canSubmit && hardErrors.length === 0 && (
            <p className="muted">警告が解消されるまで提出できない設定です。</p>
          )}
        </div>
      </div>
    </>
  )
}

export function SnapshotCard({ snapshot, claimCodes, inferenceTypes, title }) {
  const cc = claimCodes.find((c) => c.id === snapshot.claim_code)
  const it = inferenceTypes.find((t) => t.id === snapshot.inference_type)
  return (
    <div className="snapshot">
      <div className="card-head">
        <h2>{title || `あなたの論証（第 ${snapshot.version} 版）`}</h2>
        <span className="pill">固定 {new Date(snapshot.locked_at).toLocaleTimeString('ja-JP')}</span>
      </div>
      <dl className="deflist">
        <dt>主張</dt>
        <dd>{snapshot.claim}</dd>
        <dt>結論コード</dt>
        <dd>{cc ? cc.label_ja : '—'}</dd>
        <dt>根拠ID</dt>
        <dd>{snapshot.evidence_ids.length ? snapshot.evidence_ids.join(' / ') : '（なし）'}</dd>
        <dt>推論の接続</dt>
        <dd>
          {it ? it.label_ja : '—'}
          {snapshot.inference_note ? `：${snapshot.inference_note}` : ''}
        </dd>
        <dt>反証条件</dt>
        <dd>{snapshot.falsifier || '（なし）'}</dd>
        <dt>確信度</dt>
        <dd>{snapshot.confidence} / 100</dd>
      </dl>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* 3. 接続相手（16〜18分）DLE-FR-024 非評価的な接続理由              */
/* ------------------------------------------------------------------ */
export function PairView({ pair, partnerSnapshot, rule, claimCodes, inferenceTypes, onStart, started }) {
  if (!pair) {
    return (
      <>
        <Head e="LINK" t="まだ接続されていません。" p="教師がペアを確定すると、ここに相手と接続理由が出ます。" />
        <div className="card">
          <Empty>接続待ちです。紙の記録を見直しておきましょう。</Empty>
        </div>
      </>
    )
  }
  const partner = pair.alias_a === pair.selfAlias ? pair.alias_b : pair.alias_a
  return (
    <>
      <Head
        e={`LINK · ${pair.group_type === 'trio' ? '3人組' : 'PAIR'}`}
        t={rule ? rule.neutral_reason_ja : 'あなたたちは論証の構造が違います。'}
        p="勝ち負けはありません。相手の論証を正確に理解し、自分の条件を確かめるための接続です。"
      />
      <div className="grid">
        <div className="card span5">
          <div className="card-head">
            <h2>相手</h2>
            <Status tone="ok">接続済み</Status>
          </div>
          <p className="big-number">{partner}</p>
          {pair.alias_c && <p className="muted">3人組：{pair.alias_c} が聞き手・記録役に入ります</p>}
          <h3 className="sub-h">この接続の理由</h3>
          <ul className="reasonlist">
            {pair.match_reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
          <Notice>
            接続理由は構造の違いを述べたものです。どちらが優れているかを示すものではありません。
          </Notice>
        </div>
        <div className="card span7">
          {partnerSnapshot ? (
            <SnapshotCard
              snapshot={partnerSnapshot}
              claimCodes={claimCodes}
              inferenceTypes={inferenceTypes}
              title={`${partner} の論証（第1版）`}
            />
          ) : (
            <Empty>相手の論証はまだ届いていません。</Empty>
          )}
          <button type="button" className="primary" onClick={onStart} disabled={started}>
            {started ? '対話は開始済みです' : '対話をはじめる（タイマーが動きます）'} <ArrowRight size={16} aria-hidden="true" />
          </button>
        </div>
      </div>
    </>
  )
}

/* ------------------------------------------------------------------ */
/* 4. 対話プロトコル（18〜29分）DLE-FR-030 タイマー表示               */
/* ------------------------------------------------------------------ */
export function DialogueView({ startedAt, onFinish }) {
  const { elapsed, text, expired } = useCountdown(startedAt, DIALOGUE_TOTAL, Boolean(startedAt))
  const idx = startedAt ? currentStepIndex(elapsed) : -1
  return (
    <>
      <Head e="DIALOGUE PROTOCOL" t="順番を守ると、反論が早すぎなくなる。" p="要約が先、質問はそのあと。人格評価・勝敗・順位はどこにもありません。" />
      <div className="grid">
        <div className="card span4">
          <div className="card-head">
            <h2>残り時間</h2>
            <span className="pill">全体 {formatMMSS(DIALOGUE_TOTAL)}</span>
          </div>
          <p className="big-number" role="timer" aria-live="off">
            {startedAt ? text : '--:--'}
          </p>
          <p className="muted">
            {startedAt
              ? expired
                ? '時間になりました。紙の記録をまとめて次へ進みます。'
                : `いま：${DIALOGUE_STEPS[idx].label}`
              : '接続画面から対話を開始してください。'}
          </p>
        </div>
        <div className="card span8">
          <div className="card-head">
            <h2>手順</h2>
            <span className="pill">記録は紙に</span>
          </div>
          <ol className="protocol" aria-label="対話の順番">
            {DIALOGUE_STEPS.map((s, i) => (
              <li key={s.id} className={i === idx ? 'now' : i < idx ? 'done' : ''}>
                <span className="protocol-mark" aria-hidden="true">
                  {i < idx ? '✓' : i === idx ? '▶' : '·'}
                </span>
                <span className="protocol-label">{s.label}</span>
                <span className="protocol-time">{formatMMSS(s.seconds)}</span>
                {i === idx && <span className="visually-hidden">（現在のステップ）</span>}
              </li>
            ))}
          </ol>
          <Notice>相手の言い分をまず言い直します。反例を出すのは、要約が「正確」と確認されてからです。</Notice>
          <button type="button" className="primary" onClick={onFinish} disabled={!startedAt}>
            対話を終え、相手の論証を要約する <ArrowRight size={16} aria-hidden="true" />
          </button>
        </div>
      </div>
    </>
  )
}

/* ------------------------------------------------------------------ */
/* 5. 相手要約と本人確認（29〜33分）DLE-FR-031 / 032                  */
/*    授業フローで丸ごと空白だった箇所。                               */
/* ------------------------------------------------------------------ */
export function ReconstructionView({
  partnerAlias,
  sources,
  inferenceTypes,
  reconstruction,
  onSubmit,
  incoming,
  confirmation,
  onConfirm,
  onNext,
}) {
  const [claim, setClaim] = useState('')
  const [evidence, setEvidence] = useState([])
  const [inference, setInference] = useState('')
  const [verdict, setVerdict] = useState('')
  const [correction, setCorrection] = useState('')

  const codes = sources.map((s) => s.source_code)
  const toggle = (c) =>
    setEvidence((prev) => (prev.includes(c) ? prev.filter((x) => x !== c) : prev.length >= 3 ? prev : [...prev, c]))

  const verdicts = [
    { id: 'accurate', label: '正確', hint: '言い直しは合っています' },
    { id: 'partially_corrected', label: '一部修正', hint: '一部だけ直せば合います' },
    { id: 'needs_reexplanation', label: '再説明', hint: 'もう一度説明が必要です' },
  ]

  const canSubmit = claim.trim().length > 0 && inference !== ''
  const canConfirm = verdict !== '' && (verdict === 'accurate' || correction.trim().length > 0)

  return (
    <>
      <Head
        e="RECONSTRUCT · 29–33 MIN"
        t="反論の前に、相手の主張を言い直す。"
        p="相手の論証を3項目で要約して提出します。合っているかどうかを決めるのは、AIでも先生でもなく本人です。"
      />
      <div className="grid">
        <div className="card span6">
          <div className="card-head">
            <h2>{partnerAlias || '相手'} の論証を要約する</h2>
            <span className="pill">DLE-FR-031</span>
          </div>
          {reconstruction ? (
            <>
              <dl className="deflist">
                <dt>主張</dt>
                <dd>{reconstruction.reconstructed_claim}</dd>
                <dt>根拠ID</dt>
                <dd>{reconstruction.evidence_ids.length ? reconstruction.evidence_ids.join(' / ') : '（なし）'}</dd>
                <dt>推論の接続</dt>
                <dd>{inferenceTypes.find((t) => t.id === reconstruction.inference_type)?.label_ja || '—'}</dd>
              </dl>
              <Status tone="ok">提出済み。相手の確認を待っています</Status>
            </>
          ) : (
            <>
              <Field label="相手の主張（あなたの言葉で言い直す）">
                {({ id }) => (
                  <textarea
                    id={id}
                    rows={2}
                    maxLength={300}
                    value={claim}
                    onChange={(e) => setClaim(e.target.value)}
                    placeholder="相手が言っていた結論を1文で"
                  />
                )}
              </Field>
              <fieldset className="field">
                <legend>相手が使っていた根拠ID</legend>
                <div className="tabs" role="group" aria-label="相手の根拠ID">
                  {codes.map((c) => {
                    const on = evidence.includes(c)
                    return (
                      <button type="button" key={c} aria-pressed={on} className={on ? 'active' : ''} onClick={() => toggle(c)}>
                        {on ? '✓ ' : ''}
                        {c}
                      </button>
                    )
                  })}
                </div>
              </fieldset>
              <Field label="相手のつなぎ方（推論の型）">
                {({ id }) => (
                  <select id={id} value={inference} onChange={(e) => setInference(e.target.value)}>
                    <option value="">選んでください</option>
                    {inferenceTypes.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label_ja}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
              <button
                type="button"
                className="primary"
                disabled={!canSubmit}
                onClick={() =>
                  onSubmit({
                    author_alias: 'self',
                    target_alias: partnerAlias,
                    reconstructed_claim: claim.trim(),
                    evidence_ids: evidence,
                    inference_type: inference,
                  })
                }
              >
                要約を相手に送る
              </button>
            </>
          )}
        </div>

        <div className="card span6">
          <div className="card-head">
            <h2>あなたの論証の要約が届きました</h2>
            <span className="pill">DLE-FR-032</span>
          </div>
          {incoming ? (
            <>
              <blockquote className="quote" lang="en">
                {incoming.reconstructed_claim}
              </blockquote>
              <p className="muted">
                根拠 {incoming.evidence_ids.join(' / ') || '（なし）'} ／ 推論{' '}
                {inferenceTypes.find((t) => t.id === incoming.inference_type)?.label_ja || '—'}
                <br />
                <span className="cite">（同梱モック：相手役が書いた要約）</span>
              </p>
              {confirmation ? (
                <>
                  <Status tone="ok">確認を記録しました：{verdicts.find((v) => v.id === confirmation.verdict)?.label}</Status>
                  {confirmation.correction_note && <p className="muted">修正メモ：{confirmation.correction_note}</p>}
                </>
              ) : (
                <>
                  <fieldset className="field">
                    <legend>この言い直しは合っていますか</legend>
                    <div className="option-grid three">
                      {verdicts.map((v) => (
                        <button
                          type="button"
                          key={v.id}
                          className={'option ' + (verdict === v.id ? 'selected' : '')}
                          aria-pressed={verdict === v.id}
                          onClick={() => setVerdict(v.id)}
                        >
                          <b>{v.label}</b>
                          <span className="muted">{v.hint}</span>
                        </button>
                      ))}
                    </div>
                  </fieldset>
                  {verdict && verdict !== 'accurate' && (
                    <Field label="どこを直せばよいか">
                      {({ id }) => (
                        <textarea
                          id={id}
                          rows={2}
                          maxLength={300}
                          value={correction}
                          onChange={(e) => setCorrection(e.target.value)}
                          placeholder="違っていた点だけを短く"
                        />
                      )}
                    </Field>
                  )}
                  <Notice>正しいかどうかを決めるのはあなたです。システムは判定しません。</Notice>
                  <button
                    type="button"
                    className="primary"
                    disabled={!canConfirm}
                    onClick={() => onConfirm({ verdict, correction_note: correction.trim() })}
                  >
                    確認を記録する
                  </button>
                </>
              )}
            </>
          ) : (
            <Empty>相手の要約が届くのを待っています。</Empty>
          )}

          {reconstruction && confirmation && (
            <button type="button" className="primary" onClick={onNext}>
              紙で再構成へ <ArrowRight size={16} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </>
  )
}

/* ------------------------------------------------------------------ */
/* 6. 再構成（33〜44分）DLE-FR-040 / 041                              */
/* ------------------------------------------------------------------ */
export function ReviseView({ initial, sources, inferenceTypes, changeTypes, evidenceForChange, revision, onSubmit, claimCodes }) {
  const [changeType, setChangeType] = useState('')
  const [evidenceCode, setEvidenceCode] = useState('')
  const [evidence, setEvidence] = useState(initial ? initial.evidence_ids : [])
  const [inference, setInference] = useState(initial ? initial.inference_type : '')
  const [falsifier, setFalsifier] = useState(initial ? initial.falsifier : '')
  const [confidence, setConfidence] = useState(initial ? initial.confidence : 50)
  const [paper, setPaper] = useState(false)

  if (revision) {
    return (
      <>
        <Head e="RE-INTEGRATED" t="再構成は記録済みです。" p="初版は残したまま、第2版として追加されています。" />
        <div className="card">
          <dl className="deflist">
            <dt>変化種別</dt>
            <dd>{changeTypes.find((c) => c.id === revision.change_type)?.label_ja}</dd>
            <dt>変化を促したもの</dt>
            <dd>{evidenceForChange.find((e) => e.id === revision.evidence_for_change)?.label_ja}</dd>
            <dt>構造の変化</dt>
            <dd>{describeStructural(revision.structural_changes)}</dd>
          </dl>
        </div>
      </>
    )
  }

  const codes = sources.map((s) => s.source_code)
  const toggle = (c) =>
    setEvidence((prev) => (prev.includes(c) ? prev.filter((x) => x !== c) : prev.length >= 3 ? prev : [...prev, c]))

  const structural = initial
    ? {
        claim_code_changed: false,
        evidence_added: evidence.filter((c) => !initial.evidence_ids.includes(c)),
        evidence_removed: initial.evidence_ids.filter((c) => !evidence.includes(c)),
        inference_changed: inference !== initial.inference_type,
        falsifier_clarified: falsifier.trim() !== (initial.falsifier || '').trim(),
      }
    : null

  const canSubmit = changeType && evidenceCode && paper

  return (
    <>
      <Head
        e="RE-INTEGRATE · 33–44 MIN"
        t="変化を、自分へ戻す。"
        p="先に紙で主張を書き直します。端末に入れるのは、変化の種別と、何がそれを促したかだけです。"
      />
      <div className="grid">
        <div className="card span5">
          <div className="paper-box">
            <div className="paper-icon">
              <RefreshCcw aria-hidden="true" />
            </div>
            <h2>まず紙で書き直す</h2>
            <p className="muted">初版は消さず、色を変えて書き足します。採らなかった相手の指摘も欄外に残します。</p>
          </div>
          <label className="check">
            <input type="checkbox" checked={paper} onChange={(e) => setPaper(e.target.checked)} />
            紙での再構成が終わりました
          </label>
          {initial && (
            <SnapshotCard snapshot={initial} claimCodes={claimCodes} inferenceTypes={inferenceTypes} title="初版（変更されません）" />
          )}
        </div>

        <div className="card span7">
          <fieldset className="field">
            <legend>議論のあと、主張はどうなりましたか</legend>
            <div className="option-grid four">
              {changeTypes.map((c) => (
                <button
                  type="button"
                  key={c.id}
                  className={'option ' + (changeType === c.id ? 'selected' : '')}
                  aria-pressed={changeType === c.id}
                  onClick={() => setChangeType(c.id)}
                >
                  <b>{c.label_ja}</b>
                  <span className="muted">{c.description_ja}</span>
                </button>
              ))}
            </div>
            {changeType === 'CT-maintain' && (
              <Notice>維持は「変化なし」ではありません。何を足したかを下で記録します。</Notice>
            )}
          </fieldset>

          <Field label="変化を促したもの">
            {({ id }) => (
              <select id={id} value={evidenceCode} onChange={(e) => setEvidenceCode(e.target.value)}>
                <option value="">選んでください</option>
                {evidenceForChange.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.label_ja}
                  </option>
                ))}
              </select>
            )}
          </Field>

          <fieldset className="field">
            <legend>いま使っている根拠ID（初版から変えたなら選び直す）</legend>
            <div className="tabs" role="group" aria-label="再構成後の根拠ID">
              {codes.map((c) => {
                const on = evidence.includes(c)
                return (
                  <button type="button" key={c} aria-pressed={on} className={on ? 'active' : ''} onClick={() => toggle(c)}>
                    {on ? '✓ ' : ''}
                    {c}
                  </button>
                )
              })}
            </div>
          </fieldset>

          <Field label="推論の接続">
            {({ id }) => (
              <select id={id} value={inference} onChange={(e) => setInference(e.target.value)}>
                {inferenceTypes.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label_ja}
                  </option>
                ))}
              </select>
            )}
          </Field>

          <Field label="反証条件（書き直したなら上書きせず第2版として残ります）">
            {({ id }) => (
              <textarea id={id} rows={2} maxLength={300} value={falsifier} onChange={(e) => setFalsifier(e.target.value)} />
            )}
          </Field>

          <Field label={`確信度 ${confidence} / 100`}>
            {({ id }) => (
              <input
                id={id}
                type="range"
                min="0"
                max="100"
                value={confidence}
                aria-valuetext={`${confidence} パーセント`}
                onChange={(e) => setConfidence(e.target.value)}
              />
            )}
          </Field>

          {structural && (
            <p className="muted" aria-live="polite">
              記録される構造の変化：{describeStructural(structural)}
            </p>
          )}

          <Notice>多数派が正解ではありません。変えなかった理由も、変えた理由と同じように記録します。</Notice>
          <button
            type="button"
            className="primary"
            disabled={!canSubmit}
            onClick={() =>
              onSubmit({
                change_type: changeType,
                evidence_for_change: evidenceCode,
                structural_changes: structural,
                paper_attestation: paper,
                next_snapshot: {
                  version: 2,
                  claim: initial?.claim,
                  claim_code: initial?.claim_code,
                  evidence_ids: evidence,
                  inference_type: inference,
                  inference_note: initial?.inference_note || '',
                  confidence: Number(confidence),
                  falsifier: falsifier.trim(),
                  warnings: [],
                },
              })
            }
          >
            第2版として記録する
          </button>
        </div>
      </div>
    </>
  )
}

function describeStructural(c) {
  if (!c) return '—'
  const parts = []
  if (c.claim_code_changed) parts.push('結論コード変更')
  if ((c.evidence_added || []).length) parts.push(`根拠追加 ${c.evidence_added.join('/')}`)
  if ((c.evidence_removed || []).length) parts.push(`根拠削除 ${c.evidence_removed.join('/')}`)
  if (c.inference_changed) parts.push('推論の型を変更')
  if (c.falsifier_clarified) parts.push('反証条件を書き直し')
  return parts.length ? parts.join('、') : '構造の変化なし'
}

/* ------------------------------------------------------------------ */
/* 7. 遅延転移（DLE-FR-043 / §15）                                     */
/* ------------------------------------------------------------------ */
export function TransferView({ task, today, transfer, onSubmit, inferenceTypes, claimCodes }) {
  const due = new Date(task.scheduled_at)
  const open = today >= due
  const [paper, setPaper] = useState(false)
  const [claim, setClaim] = useState('')
  const [claimCode, setClaimCode] = useState('')
  const [evidence, setEvidence] = useState([])
  const [inference, setInference] = useState('')
  const [falsifier, setFalsifier] = useState('')
  const [confidence, setConfidence] = useState(50)

  const codes = task.source_items.map((s) => s.source_code)
  const toggle = (c) =>
    setEvidence((prev) => (prev.includes(c) ? prev.filter((x) => x !== c) : prev.length >= 3 ? prev : [...prev, c]))

  if (!open) {
    return (
      <>
        <Head e="DELAYED TRANSFER" t="この課題はまだ開きません。" p="支援なしで解くための課題です。開封は予定日からです。" />
        <div className="card">
          <div className="paper-box">
            <div className="paper-icon">
              <CalendarClock aria-hidden="true" />
            </div>
            <h2>{due.toLocaleDateString('ja-JP')} に開きます</h2>
            <p className="muted">
              元の授業から {task.scheduled_days_after} 日後 ／ 資料領域も表面語彙も別のものになります
            </p>
          </div>
        </div>
      </>
    )
  }

  if (transfer) {
    return (
      <>
        <Head e="DELAYED TRANSFER" t="提出済みです。" p="採点は教師が匿名で行います。AIは採点しません。" />
        <div className="card">
          <dl className="deflist">
            <dt>主張</dt>
            <dd>{transfer.claim}</dd>
            <dt>根拠</dt>
            <dd>{transfer.evidence_ids.join(' / ') || '（なし）'}</dd>
            <dt>反証条件</dt>
            <dd>{transfer.falsifier || '（なし）'}</dd>
          </dl>
        </div>
      </>
    )
  }

  return (
    <>
      <Head
        e={`DELAYED TRANSFER · +${task.scheduled_days_after}日`}
        t="別のテーマで、もう一度自力で。"
        p="前回の言い回しを写すのではなく、初めて見る資料から構造を作れるかを見ます。文章のテンプレートは出しません。"
      />
      <div className="grid">
        <div className="card span7">
          <p className="prompt-en" lang="en">
            {task.prompt}
          </p>
          <p className="muted">{task.prompt_ja}</p>
          <div className="source-grid">
            {task.source_items.map((s) => (
              <article className="source" key={s.id}>
                <h3>
                  <span className="code">{s.source_code}</span> <span className="muted">{s.word_count} words</span>
                </h3>
                <p lang="en">{s.content}</p>
                <p className="cite">{s.citation}</p>
              </article>
            ))}
          </div>
        </div>
        <div className="card span5">
          <label className="check">
            <input type="checkbox" checked={paper} onChange={(e) => setPaper(e.target.checked)} />
            紙で論証を作り終えました（検索・AI・他者の回答は使っていません）
          </label>
          <Field label="主張">
            {({ id }) => (
              <textarea id={id} rows={2} maxLength={300} value={claim} onChange={(e) => setClaim(e.target.value)} placeholder="紙の主張を1文で" />
            )}
          </Field>
          <Field label="結論コード">
            {({ id }) => (
              <select id={id} value={claimCode} onChange={(e) => setClaimCode(e.target.value)}>
                <option value="">選んでください</option>
                {claimCodes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label_ja}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <fieldset className="field">
            <legend>根拠ID（最大3件）</legend>
            <div className="tabs" role="group" aria-label="根拠IDの選択">
              {codes.map((c) => {
                const on = evidence.includes(c)
                return (
                  <button type="button" key={c} aria-pressed={on} className={on ? 'active' : ''} onClick={() => toggle(c)}>
                    {on ? '✓ ' : ''}
                    {c}
                  </button>
                )
              })}
            </div>
          </fieldset>
          <Field label="推論の接続">
            {({ id }) => (
              <select id={id} value={inference} onChange={(e) => setInference(e.target.value)}>
                <option value="">選んでください</option>
                {inferenceTypes.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label_ja}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="反証条件">
            {({ id }) => (
              <textarea id={id} rows={2} maxLength={300} value={falsifier} onChange={(e) => setFalsifier(e.target.value)} placeholder="成り立たなくなる条件" />
            )}
          </Field>
          <Field label={`確信度 ${confidence} / 100`}>
            {({ id }) => (
              <input id={id} type="range" min="0" max="100" value={confidence} aria-valuetext={`${confidence} パーセント`} onChange={(e) => setConfidence(e.target.value)} />
            )}
          </Field>
          <button
            type="button"
            className="primary"
            disabled={!paper || !claim.trim() || !claimCode || !inference}
            onClick={() =>
              onSubmit({
                transfer_task_id: task.id,
                paper_attestation: paper,
                claim: claim.trim(),
                claim_code: claimCode,
                evidence_ids: evidence,
                inference_type: inference,
                falsifier: falsifier.trim(),
                confidence: Number(confidence),
              })
            }
          >
            <Users size={16} aria-hidden="true" /> 遅延課題を提出
          </button>
        </div>
      </div>
    </>
  )
}
