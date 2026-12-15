import { useEffect, useState } from 'react'

/**
 * C11: 開始時刻からの経過で残り時間を算出する。
 * setInterval の回数を数えないので、タブが背面に回って描画が止まっても
 * 戻ったときの表示が正しい値に復帰する。
 */
export function useCountdown(startedAtIso, totalSeconds, running = true) {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!running || !startedAtIso) return undefined
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [running, startedAtIso])

  if (!startedAtIso) {
    return { remaining: totalSeconds, elapsed: 0, text: formatMMSS(totalSeconds), expired: false }
  }
  const started = new Date(startedAtIso).getTime()
  const elapsed = Math.max(0, Math.floor((now - started) / 1000))
  const remaining = Math.max(0, totalSeconds - elapsed)
  return { remaining, elapsed, text: formatMMSS(remaining), expired: remaining === 0 }
}

export function formatMMSS(seconds) {
  const s = Math.max(0, Math.floor(seconds))
  const m = Math.floor(s / 60)
  return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

/** 対話プロトコル（DLE-FR-030）の順番。合計11分＝660秒。 */
export const DIALOGUE_STEPS = [
  { id: 'a-explain', label: '1. Aが自分の論証を説明', seconds: 150, role: 'A' },
  { id: 'b-summarise', label: '2. Bが要約して言い直す', seconds: 90, role: 'B' },
  { id: 'a-confirm', label: '3. Aが正確さを確認', seconds: 60, role: 'A' },
  { id: 'b-question', label: '4. Bが根拠のつながりを質問', seconds: 90, role: 'B' },
  { id: 'swap', label: '5. 役割を交代して繰り返す', seconds: 270, role: 'A/B' },
]

export const DIALOGUE_TOTAL = DIALOGUE_STEPS.reduce((s, x) => s + x.seconds, 0)

/** 経過秒から現在のステップ index を返す（描画停止の影響を受けない）。 */
export function currentStepIndex(elapsedSeconds) {
  let acc = 0
  for (let i = 0; i < DIALOGUE_STEPS.length; i += 1) {
    acc += DIALOGUE_STEPS[i].seconds
    if (elapsedSeconds < acc) return i
  }
  return DIALOGUE_STEPS.length - 1
}
