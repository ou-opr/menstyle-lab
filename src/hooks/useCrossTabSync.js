// 跨标签页 storage 事件和本页导入、重置共用同一套只读处理器。
// 每次读取最新存储值，避免排队中的旧事件覆盖较新的改动。
import { useCallback, useEffect, useRef } from 'react'

export function useCrossTabSync(handlers) {
  const handlersRef = useRef(handlers)
  handlersRef.current = handlers

  const reload = useCallback((key = null) => {
    const map = handlersRef.current || {}
    const keys = key === null ? Object.keys(map) : [key]
    for (const name of keys) {
      if (!Object.hasOwn(map, name) || typeof map[name] !== 'function') continue
      try {
        map[name]()
      } catch (error) {
        console.warn('[crossTab] 同步失败', name, error)
      }
    }
  }, [])

  useEffect(() => {
    const onStorage = (event) => {
      if (event.storageArea === window.localStorage) reload(event.key)
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [reload])

  return reload
}
