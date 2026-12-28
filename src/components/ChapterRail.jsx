import { memo, useEffect, useRef } from 'react'
import { useNavScroll } from '../hooks/useMotion'
import { ThemeToggle } from './ThemeToggle'
import { version } from '../../package.json'

function DesktopMenu() {
  const panel = useRef(null)
  const open = () => panel.current?.showModal()
  const run = (action) => {
    panel.current?.close()
    if (action === 'export') {
      document.querySelector('#data [data-export-backup]')?.click()
      return
    }
    const section = document.getElementById(action === 'import' ? 'data' : action)
    section?.scrollIntoView({ behavior: 'instant' })
    if (action === 'import') section?.querySelector('input[type=file]')?.click()
  }

  useEffect(() => {
    const onKey = (event) => {
      if (event.altKey || event.shiftKey || event.repeat || document.querySelector('dialog[open]')) return
      const actions = { s: 'export', o: 'import', '1': 'planner', '2': 'wardrobe', '3': 'studio' }
      const action = event.ctrlKey && actions[event.key.toLowerCase()]
      if (event.key === 'F1') {
        event.preventDefault()
        open()
      } else if (action) {
        event.preventDefault()
        run(action)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <>
      <button className="logo desktop-logo" type="button" onClick={open} aria-haspopup="dialog"
        title="桌面菜单与快捷键 (F1)" aria-label="打开型格桌面菜单">型格 <span className="en">STYLE LAB</span>⌄</button>
      <dialog className="desktop-menu" ref={panel} aria-labelledby="desktop-title"
        onClick={(event) => { if (event.target === event.currentTarget) panel.current.close() }}>
        <div>
          <div className="desktop-titlebar">
            <h2 id="desktop-title">型格桌面版 <small>v{version}</small></h2>
            <button type="button" onClick={() => panel.current.close()} aria-label="关闭桌面菜单">×</button>
          </div>
          {[
            ['个人方案', 'planner', 'Ctrl + 1'], ['我的衣橱', 'wardrobe', 'Ctrl + 2'],
            ['3D 试衣间', 'studio', 'Ctrl + 3'], ['导入备份…', 'import', 'Ctrl + O'],
            ['导出备份…', 'export', 'Ctrl + S'],
          ].map(([label, action, shortcut]) => (
            <button type="button" key={action} data-action={action} onClick={() => run(action)}>
              {label}<kbd>{shortcut}</kbd>
            </button>
          ))}
          <p>从网页版迁入时，请先在原页面的「数据管理」导出 JSON，再在这里选择「导入备份」。安装版和免安装版共用当前 Windows 用户的数据。</p>
          <small>按 F1 打开此菜单，按 Esc 关闭。</small>
        </div>
      </dialog>
    </>
  )
}

export const SiteNavigation = memo(function SiteNavigation({ items, mode, setMode }) {
  const navRef = useRef(null)
  const linksRef = useRef(null)
  const active = useNavScroll(navRef, items)

  useEffect(() => {
    const links = linksRef.current
    const updateFade = () => {
      const overflow = links.scrollWidth - links.clientWidth
      links.classList.toggle('nav-can-left', links.scrollLeft > 1)
      links.classList.toggle('nav-can-right', links.scrollLeft < overflow - 1)
    }
    const resize = new ResizeObserver(updateFade)
    resize.observe(links)
    links.addEventListener('scroll', updateFade, { passive: true })
    return () => {
      links.removeEventListener('scroll', updateFade)
      resize.disconnect()
    }
  }, [])

  // 仅在章节变化时把当前项移回可见范围，手动横滑时不抢焦点或纵向滚动。
  useEffect(() => {
    const links = linksRef.current
    const link = links.querySelector('[aria-current]')
    if (!link || links.scrollWidth <= links.clientWidth) return
    const area = links.getBoundingClientRect()
    const rect = link.getBoundingClientRect()
    if (rect.left < area.left + 16) links.scrollLeft += rect.left - area.left - 16
    else if (rect.right > area.right - 16) links.scrollLeft += rect.right - area.right + 16
  }, [active])

  return (
    <>
      <nav className="nav" aria-label="主导航" ref={navRef}>
        <div className="nav-inner">
          {window.location.origin === 'https://stylelab.localhost'
            ? <DesktopMenu />
            : <div className="logo">型格 <span className="en">STYLE LAB</span></div>}
          <div className="nav-links" ref={linksRef}>
            {items.map(({ id, label }) => (
              <a key={id} href={'#' + id} aria-current={active === id ? 'true' : undefined}>{label}</a>
            ))}
          </div>
          <ThemeToggle mode={mode} setMode={setMode} />
        </div>
      </nav>
      <ChapterRail items={items} active={active} />
    </>
  )
})

function ChapterRail({ items, active }) {
  return (
    <nav className="chapter-rail" aria-label="章节进度">
      {items.map((item) => (
        <a
          key={item.id}
          href={`#${item.id}`}
          aria-current={active === item.id ? 'true' : undefined}
          aria-label={`第 ${item.no} 节：${item.label}`}
        >
          <span className="rail-no">{item.no}</span>
          <span className="rail-name">{item.label}</span>
        </a>
      ))}
    </nav>
  )
}
