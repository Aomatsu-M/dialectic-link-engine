// C5: append-only なイベントログを localStorage に持つ。
// レコードは決して書き換えず、常に末尾へ追加する（DLE-FR-012 / §8.2 版管理）。

const KEY = 'dle.eventlog.v1'

function safeRead() {
  try {
    const raw = window.localStorage.getItem(KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function safeWrite(events) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(events))
  } catch {
    /* 保存できない環境でも授業は続行できる（§11 オフライン方針） */
  }
}

export function loadEvents() {
  return safeRead()
}

/** イベントを1件 append する。既存レコードは書き換えない。 */
export function appendEvent(type, payload) {
  const events = safeRead()
  const event = {
    seq: events.length + 1,
    type,
    at: new Date().toISOString(),
    payload,
  }
  events.push(event)
  safeWrite(events)
  return event
}

export function clearEvents() {
  try {
    window.localStorage.removeItem(KEY)
  } catch {
    /* noop */
  }
}

/**
 * イベントログから現在の状態を組み立てる純関数。
 * snapshots は version 昇順の配列で、上書きは行わない。
 */
export function deriveState(events) {
  const state = {
    snapshots: [],
    reconstruction: null,
    confirmationReceived: null,
    revision: null,
    transfer: null,
    pairingConfirmedAt: null,
    manualPairs: {},
    reviewedAliases: [],
    dialogueStartedAt: null,
    dialogueFinishedAt: null,
    paperDoneAt: null,
  }
  for (const e of events) {
    const p = e.payload || {}
    switch (e.type) {
      case 'paper_done':
        state.paperDoneAt = e.at
        break
      case 'snapshot_locked':
        state.snapshots = [...state.snapshots, { ...p, locked_at: e.at }]
        break
      case 'dialogue_started':
        state.dialogueStartedAt = e.at
        break
      case 'dialogue_finished':
        state.dialogueFinishedAt = e.at
        break
      case 'reconstruction_submitted':
        state.reconstruction = { ...p, submitted_at: e.at }
        break
      case 'confirmation_received':
        state.confirmationReceived = { ...p, at: e.at }
        break
      case 'revision_submitted':
        state.revision = { ...p, submitted_at: e.at }
        break
      case 'transfer_submitted':
        state.transfer = { ...p, submitted_at: e.at }
        break
      case 'pairing_confirmed':
        state.pairingConfirmedAt = e.at
        break
      case 'pair_manually_changed':
        state.manualPairs = { ...state.manualPairs, [p.pair_id]: p }
        break
      case 'review_checked':
        state.reviewedAliases = [...state.reviewedAliases, p.alias_id]
        break
      default:
        break
    }
  }
  return state
}

/** 初答（version 1）。ロック済みなら非 null。 */
export function initialSnapshot(state) {
  return state.snapshots.find((s) => s.version === 1) || null
}

/** 最新版のスナップショット。 */
export function latestSnapshot(state) {
  return state.snapshots.length ? state.snapshots[state.snapshots.length - 1] : null
}
