import { Suspense, lazy, useEffect, useRef, useState } from 'react'

const ColorLab = lazy(() => import('./ColorLab.jsx').then((module) => ({ default: module.ColorLab })))

// 与 LazyStudio 同款：进入视口才挂载（rootMargin 280px 预热）。
// 色彩实验室在第 7 章，首屏访客不该为它下载组件与色彩算法（约 9KB gzip）。
// Suspense fallback 复用同一个占位元素：chunk 拉取期间区域高度不塌、滚动不跳。
// eager 路径：无 IntersectionObserver 时直接挂载，功能不受影响。
export function LazyColorLab(props) {
  const host = useRef(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    if (ready) return undefined
    if (!('IntersectionObserver' in window)) {
      setReady(true)
      return undefined
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setReady(true)
        observer.disconnect()
      }
    }, { rootMargin: '280px' })
    if (host.current) observer.observe(host.current)
    return () => observer.disconnect()
  }, [ready])

  const placeholder = <div className="colorlab-placeholder" aria-hidden="true" />

  return (
    <div ref={host}>
      <Suspense fallback={placeholder}>
        {ready ? <ColorLab {...props} /> : placeholder}
      </Suspense>
    </div>
  )
}
