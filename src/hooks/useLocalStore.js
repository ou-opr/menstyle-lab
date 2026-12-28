import { useCallback, useRef, useState } from 'react'
import { isStorageAvailable } from '../data/wardrobe.js'

// 首次加载、导入和跨页重读都只读。只有页面内的编辑走 commit，
// 避免把损坏数据的回退值或其它标签页刚刚删除的 key 写回去。
export function useLocalStore(read, write, storage) {
  const [snapshot, setSnapshot] = useState(() => read(storage))
  const [saveError, setSaveError] = useState(null)
  const stateRef = useRef(snapshot.state)
  const storageAvailable = storage === undefined ? isStorageAvailable() : !!storage

  const reload = useCallback(() => {
    const next = read(storage)
    stateRef.current = next.state
    setSnapshot(next)
    setSaveError(null)
  }, [read, storage])

  const commit = useCallback((state) => {
    stateRef.current = state
    setSnapshot((prev) => ({ ...prev, state }))
    const result = write(storage, state)
    setSaveError(result.ok ? null : result.error?.message || '浏览器不允许本地存储')
    return result.ok
  }, [write, storage])

  const setWarnings = useCallback((next) => {
    setSnapshot((prev) => ({
      ...prev,
      warnings: typeof next === 'function' ? next(prev.warnings) : next,
    }))
  }, [])

  return { state: snapshot.state, stateRef, warnings: snapshot.warnings, setWarnings, commit, reload, saveError, storageAvailable }
}
