// 穿搭日历 store（PHASE2-CONTRACT §3）。
//
// 与 useWardrobe 同策略：读一次、写回、把纯函数返回的 errors/warnings
// 都变成可见提示，绝不让「这条没记上」静默消失。
//
// 日历不是幂等数据（记录发生过的历史），所以任何写失败都必须让用户看得见——
// 用户以为记上了、其实没落盘，是这个功能最坏的失败方式。

import { useCallback, useMemo } from 'react'
import { useLocalStore } from './useLocalStore.js'
import {
  CALENDAR_KEY,
  addEntry,
  allEntries,
  createCalendar,
  decodeCalendar,
  localDateKey,
  markedDates,
  readCalendar,
  removeEntry,
  updateEntry,
  writeCalendar,
} from '../data/calendar.js'

/**
 * @param {{storage?:object}} [options] 测试场景注入替代存储
 */
export function useCalendar(options = {}) {
  const opts = options && typeof options === 'object' ? options : {}
  const { state, stateRef, commit, reload, warnings, setWarnings, saveError, storageAvailable } =
    useLocalStore(readCalendar, writeCalendar, opts.storage)

  const note = useCallback((messages) => {
    const list = (messages || []).filter(Boolean)
    if (!list.length) return
    console.warn('[useCalendar]', list.join(' / '))
    setWarnings((prev) => [...list, ...prev].slice(0, 8))
  }, [setWarnings])

  /** 新增一条记录。返回原始结果，调用方据 entry 是否存在决定是否记穿着次数。 */
  const add = useCallback((input) => {
    const result = addEntry(stateRef.current, input)
    note([...(result.errors || []), ...(result.warnings || [])])
    if (!result.entry) return result
    return { ...result, persisted: commit(result.state) }
  }, [commit, stateRef, note])

  const update = useCallback((id, patch) => {
    const result = updateEntry(stateRef.current, id, patch)
    note([...(result.errors || []), ...(result.warnings || [])])
    if (!result.entry) return result
    return { ...result, persisted: commit(result.state) }
  }, [commit, stateRef, note])

  const remove = useCallback((id) => {
    const result = removeEntry(stateRef.current, id)
    if (!result.removed) note([`找不到这条记录：${id}`])
    else commit(result.state)
    return result.removed
  }, [commit, stateRef, note])

  const clear = useCallback(() => {
    commit(createCalendar())
    setWarnings([])
  }, [commit, setWarnings])

  const replaceAll = useCallback((raw) => {
    const { state: clean, warnings: notes } = decodeCalendar(raw)
    commit(clean)
    setWarnings(notes)
  }, [commit, setWarnings])

  const dismissWarnings = useCallback(() => setWarnings([]), [setWarnings])

  const entries = state.entries
  const marked = useMemo(() => markedDates(state), [state])
  const today = localDateKey()
  const all = useMemo(() => allEntries(state), [state])

  const persistence = useMemo(() => ({
    available: storageAvailable,
    degraded: !storageAvailable || !!saveError,
    message: !storageAvailable
      ? '本地存储不可用（隐私模式或浏览器限制）：这次记录只保留在当前页面，刷新后会丢失。'
      : saveError ? `写入本地失败：${saveError}。这次记录只保留在当前页面，刷新后会丢失。` : '',
  }), [saveError, storageAvailable])

  return {
    state, entries, all, marked, today, warnings, persistence,
    add, update, remove, clear, replaceAll, reload, dismissWarnings,
    storageKey: CALENDAR_KEY,
    empty: createCalendar,
  }
}
