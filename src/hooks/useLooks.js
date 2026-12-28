// 收藏夹（造型夹）的持久化 hook。
//
// 为什么放在 App 层而不是 ShareBar 组件里：
//   备份导入/重置改的是 localStorage，而组件私有 state 读不到这次变化。
//   导入之后只要再点一次「收藏这套」，就会用导入前的旧数组写回，
//   把刚导入的收藏整套覆盖掉（实测可复现）。抬到 App 层后，
//   syncFromStorage 能拿到 reload() 显式重读，ShareBar 只负责渲染与交互。

import { useCallback, useRef, useState } from 'react'
import { LOOKS_KEY, appendLook, isValidLookList, isOutfit, removeLook } from '../data/looks.js'

function readLooks() {
  try {
    if (typeof window === 'undefined') return []
    const raw = window.localStorage.getItem(LOOKS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    // 旧版删除单品可能留下空槽。单条无效时仍保留其它可用的收藏。
    if (!isValidLookList(parsed)) {
      console.warn('[useLooks] 已跳过无效的收藏，原数据保留在 localStorage')
      return Array.isArray(parsed) ? parsed.filter((look) => isOutfit(look?.outfit)) : []
    }
    return parsed
  } catch (error) {
    console.warn('[useLooks] 读取收藏失败，回退为空列表：', error)
    return []
  }
}

function writeLooks(list) {
  try {
    if (typeof window === 'undefined') return
    window.localStorage.setItem(LOOKS_KEY, JSON.stringify(list))
  } catch (error) {
    // 超配额 / 隐私模式：降级为「本次会话内存态」，不影响页面使用。
    console.warn('[useLooks] 写入收藏失败，本次仅在内存中保留：', error)
  }
}

export function useLooks() {
  const [looks, setLooks] = useState(readLooks)
  const looksRef = useRef(looks)
  const replaceAll = useCallback((next) => {
    const list = Array.isArray(next) ? next : []
    looksRef.current = list
    setLooks(list)
    writeLooks(list)
  }, [])

  const addLook = useCallback((outfit) => {
    const next = appendLook(looksRef.current, outfit)
    replaceAll(next)
    return next[0] || null
  }, [replaceAll])

  const deleteLook = useCallback((id) => {
    replaceAll(removeLook(looksRef.current, id))
  }, [replaceAll])

  // 不在 effect 中写盘。StrictMode 重挂载、导入和跨页重读都不应改动原值。
  const reload = useCallback(() => {
    const next = readLooks()
    looksRef.current = next
    setLooks(next)
  }, [])

  return { looks, addLook, deleteLook, reload, replaceAll, storageKey: LOOKS_KEY }
}
