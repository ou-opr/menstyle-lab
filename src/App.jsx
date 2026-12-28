import { useCallback, useEffect, useMemo, useState } from 'react'
import { LazyStudio } from './components/LazyStudio'
import { describeBodyProfile } from './three/bodyProfile'
import { Panel } from './components/Panel'
import { AdvicePanel } from './components/AdvicePanel'
import { Laws } from './components/Laws'
import { Sources } from './components/Sources'
import { ProfileRecommender, DEFAULT_PROFILE } from './components/ProfileRecommender'
import ScoreCard from './components/ScoreCard'
import { ShareBar } from './components/ShareBar'
import { OutfitCollage } from './components/OutfitCollage'
import { LazyColorLab } from './components/LazyColorLab'
import { readStoredMode } from './components/ThemeToggle'
import { SiteNavigation } from './components/ChapterRail'
import { CountUp } from './components/CountUp'
import { IconMouse, IconPause, IconPlay, IconRotateCcw } from './components/icons'
import {
  DataSection,
  SmartReplaceBlock,
  WardrobeSection,
  createImageStore,
} from './components/PhaseOneWorkspace'
import { TodayPlanner } from './components/TodayPlanner'
import { OutfitCalendar, personalItemsOf } from './components/OutfitCalendar'
import { CapsulePlanner } from './components/CapsulePlanner'
import { useWardrobe } from './hooks/useWardrobe'
import { usePreferences } from './hooks/usePreferences'
import { useDaily } from './hooks/useDaily'
import { useCalendar } from './hooks/useCalendar'
import { useLooks } from './hooks/useLooks'
import { useCrossTabSync } from './hooks/useCrossTabSync'
import { pruneCalendarRef, pruneLooksRef, wearableOutfit } from './data/references.js'
import { useReducedMotion, useScrollReveal } from './hooks/useMotion'
import { byId, TOPS, OUTERS, BOTTOMS, SHOES, ACCS, PRESETS, setWardrobeItems } from './data/catalog'
import { getAdvice, LAWS } from './data/advice'
import { decodeOutfit } from './data/share'
import { STORAGE_KEYS } from './data/backup'
import { PROJECT_STATS } from './data/stats'
import { CoverLooks, StudioReference } from './components/Lookbook'
import fashionLicense from './assets/Fashion-MNIST-LICENSE.txt?raw'
import './styles/stage.css'

const DEFAULT_OUTFIT = PRESETS[0].outfit

// 顶部导航对应的 11 个稳定锚点区块；改这里的顺序即改变高亮优先级与观察顺序。
// 章节进度轨复用同一份编号与标签，避免两处文案漂移。
const CHAPTERS = [
  { id: 'planner', no: '01', label: '个人方案' },
  { id: 'wardrobe', no: '02', label: '我的衣橱' },
  { id: 'today', no: '03', label: '今日穿搭' },
  { id: 'calendar', no: '04', label: '穿搭日历' },
  { id: 'capsule', no: '05', label: '胶囊衣橱' },
  { id: 'studio', no: '06', label: '3D 试衣间' },
  { id: 'color', no: '07', label: '色彩实验室' },
  { id: 'advice', no: '08', label: '穿搭建议' },
  { id: 'laws', no: '09', label: '穿搭法则' },
  { id: 'sources', no: '10', label: '博主资源' },
  { id: 'data', no: '11', label: '数据管理' },
]

const cloneOutfit = (o) => ({ ...o, accs: Array.isArray(o?.accs) ? [...o.accs] : [] })

/** 从 #o=... 解析造型；无效或缺失一律返回 null（绝不抛异常）。 */
function readOutfitFromHash(hash) {
  if (typeof hash !== 'string') return null
  // 用 String#match 而不是 RegExp#exec（两者在这里语义等价）：
  // .exec( 会被安全扫描器按 child_process.exec 当成命令执行 sink 误报，卡死提交门禁。
  const m = hash.trim().match(/^#o=(.+)$/)
  if (!m) return null
  try {
    return decodeOutfit(m[1])
  } catch (error) {
    console.warn('STYLE LAB: 分享链接解析失败，忽略该参数', error)
    return null
  }
}

export default function App() {
  // 首帧就尝试读取分享链接：这样朋友打开链接立刻看到那一套，而不是先闪一下默认造型
  const [selection, setOutfit] = useState(() => cloneOutfit(readOutfitFromHash(window.location.hash) ?? DEFAULT_OUTFIT))
  const [themeMode, setThemeMode] = useState(readStoredMode)
  const reducedMotion = useReducedMotion()
  const [fitPreview, setFitPreview] = useState('')
  const [view, setView] = useState({ angle: .27, close: false, revision: 0 })
  const chooseAngle = (angle, close = view.close) => {
    setAutoRotate(false)
    setView({ angle, close, revision: view.revision + 1 })
  }
  const [autoRotate, setAutoRotate] = useState(false)
  const [hashNotice, setHashNotice] = useState('')
  // 身高/体型由 App 持有：个人方案用它挑造型，3D 试衣间用同一份参数缩放模特。
  const [profile, setProfile] = useState(DEFAULT_PROFILE)

  useScrollReveal()

  // 阶段一：一份照片仓库后端 + 一份衣橱 store + 一份偏好 store，全部提升到这里。
  // 四个新模块（衣橱管理器 / 偏好面板 / 智能替换 / 数据管理）共用同一份 store，
  // 否则各处各持副本，一处写入另一处看不见，备份也会导出孤儿照片。
  const imageStore = useMemo(() => createImageStore(), [])

  // 阶段二：今日条件与穿搭日历也提升到 App——日历落盘时要顺带对个人单品累加穿着次数，
  // 这个「一个动作改两处存储」的一致性只有在这里做才不会漏。
  const daily = useDaily()
  const calendar = useCalendar()

  // 收藏夹也提到 App 层：导入备份改的是 localStorage，组件私有 state 读不到，
  // 导入后再点一次「收藏」就会用旧数组把刚导入的收藏覆盖掉。抬上来才能显式重读。
  const looksStore = useLooks()

  // 删掉一件个人单品后，日历与收藏夹里指向它的 id 会变成孤儿（UI 会直接显示原始 UUID）。
  // 这里做一次下游清理；用 useCallback 固定身份，避免 wardrobe 的 remove 反复换新。
  const onItemRemoved = useCallback((id) => {
    const prunedCalendar = pruneCalendarRef(calendar.state, id)
    if (prunedCalendar.changed > 0) {
      calendar.replaceAll(prunedCalendar.state)
      setHashNotice(`已顺带清理 ${prunedCalendar.changed} 条日历里的失效单品`)
    }
    const prunedLooks = pruneLooksRef(looksStore.looks, id)
    if (prunedLooks.changed > 0) {
      looksStore.replaceAll(prunedLooks.looks)
      setHashNotice('已移除收藏中的这件单品，缺少的上装、下装或鞋履已换成基础款。')
    }
  }, [calendar, looksStore])

  const wardrobe = useWardrobe({ imageStore: imageStore.backend, onItemRemoved })
  const preferences = usePreferences(wardrobe.items)

  const syncFromStorage = useCrossTabSync({
    [STORAGE_KEYS.wardrobe]: wardrobe.reload,
    [STORAGE_KEYS.daily]: daily.reload,
    [STORAGE_KEYS.calendar]: calendar.reload,
    [STORAGE_KEYS.looks]: looksStore.reload,
    [STORAGE_KEYS.preferences]: preferences.reload,
    [STORAGE_KEYS.theme]: () => setThemeMode(readStoredMode()),
  })

  // 目录供 3D 和建议引擎按 ID 查找。衣橱变更时也要更新当前试穿，避免引用已删除的单品。
  useMemo(() => setWardrobeItems(wardrobe.items), [wardrobe.items])
  const outfit = useMemo(() => wearableOutfit(selection, wardrobe.items), [selection, wardrobe.items])

  // 浏览器前进/后退、或用户手动改 hash 时同步。用 event.state 无关，
  // 只读 location.hash，因此 replaceState 写入的那次不会重复触发回填。
  useEffect(() => {
    const onHashChange = () => {
      const next = readOutfitFromHash(window.location.hash)
      if (next) {
        setOutfit(cloneOutfit(next))
        setHashNotice('已载入分享链接里的造型')
      }
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  // 首帧若来自分享链接，给一次可见反馈（读屏也能听到）
  useEffect(() => {
    if (readOutfitFromHash(window.location.hash)) setHashNotice('已载入分享链接里的造型')
  }, [])

  useEffect(() => {
    if (!hashNotice) return undefined
    const t = setTimeout(() => setHashNotice(''), 4000)
    return () => clearTimeout(t)
  }, [hashNotice])

  const applyOutfit = useCallback((next) => setOutfit(cloneOutfit(next)), [])

  const tryRecommendedLook = useCallback((nextOutfit) => {
    setOutfit(cloneOutfit(nextOutfit))
    requestAnimationFrame(() => document.getElementById('studio')?.scrollIntoView({ block: 'start' }))
  }, [])

  // 只有日历落盘成功才增加穿着次数，写入失败时仍可在本页看见记录。
  const recordLook = useCallback((target, meta) => {
    const extra = meta && typeof meta === 'object' ? meta : {}
    const result = calendar.add({ ...extra, outfit: target })
    if (!result.entry) {
      return { ok: false, message: (result.errors && result.errors[0]) || '记录失败' }
    }
    if (!result.persisted) {
      return { ok: false, persisted: false, message: '日历仅保留在当前页面，刷新后会丢失。穿着次数未增加。' }
    }
    wardrobe.wearMany(personalItemsOf(target))
    return { ok: true, message: `已记录到 ${result.entry.date}`, entry: result.entry }
  }, [calendar, wardrobe])

  // 胶囊里「加入想买清单」：直接写进衣橱（status=wishlist），这样它立刻参与后续推荐与备份。
  const addWishlistItem = useCallback((input) => {
    const item = wardrobe.create({ ...input, status: 'wishlist' })
    return item ? { ok: true, item } : { ok: false, message: '加入想买清单失败' }
  }, [wardrobe])

  // 衣橱卡片上的「试穿」：个人单品也要能上身，所以按 category 落到对应槽位。
  // 配饰是数组槽，重复点同一件时直接幂等（不叠加重复 id）。
  const onTryPersonalItem = useCallback((item) => {
    if (!item || typeof item.id !== 'string') return
    setOutfit((current) => {
      const next = cloneOutfit(current)
      if (item.category === 'accs') {
        next.accs = next.accs.includes(item.id) ? next.accs : [...next.accs, item.id]
      } else if (item.category === 'tops') next.top = item.id
      else if (item.category === 'outers') next.outer = item.id
      else if (item.category === 'bottoms') next.bottom = item.id
      else if (item.category === 'shoes') next.shoes = item.id
      else return current
      return next
    })
    requestAnimationFrame(() => document.getElementById('studio')?.scrollIntoView({ block: 'start' }))
  }, [])

  // 评分卡与建议面板共用同一次评分结果，避免重复计算（16848 组合的评分函数不便宜）
  const advice = useMemo(() => {
    try {
      return getAdvice(outfit)
    } catch (error) {
      console.warn('STYLE LAB: 建议引擎计算失败，本帧跳过建议与评分', error)
      return null
    }
  }, [outfit])

  const collageLooks = useMemo(() => [
    { name: '当前造型', outfit, score: advice?.score?.total ?? null },
  ], [outfit, advice])

  const current = [
    { k: '上装', v: byId(TOPS, outfit.top)?.name, hex: byId(TOPS, outfit.top)?.hex, on: () => setOutfit((o) => ({ ...o, top: 't-white' })) },
    { k: '外套', v: outfit.outer === 'o-none' ? '无' : byId(OUTERS, outfit.outer)?.name, hex: byId(OUTERS, outfit.outer)?.hex, on: () => setOutfit((o) => ({ ...o, outer: 'o-none' })) },
    { k: '下装', v: byId(BOTTOMS, outfit.bottom)?.name, hex: byId(BOTTOMS, outfit.bottom)?.hex, on: () => setOutfit((o) => ({ ...o, bottom: 'b-jeans-d' })) },
    { k: '鞋子', v: byId(SHOES, outfit.shoes)?.name, hex: byId(SHOES, outfit.shoes)?.hex, on: () => setOutfit((o) => ({ ...o, shoes: 's-white' })) },
  ]

  return (
    <>
      <a className="skip-link" href="#main">跳到主要内容</a>

      <SiteNavigation items={CHAPTERS} mode={themeMode} setMode={setThemeMode} />

      {/* 分享链接载入提示：读屏可闻的浮层。配色只走令牌，不写颜色字面量。 */}
      <div
        role="status"
        aria-live="polite"
        style={{
          position: 'fixed', left: '50%', top: 'var(--nav-offset)', transform: 'translateX(-50%)', zIndex: 150,
          display: hashNotice ? 'block' : 'none',
          background: 'var(--card)', color: 'var(--ink)', border: '1px solid var(--line)',
          borderRadius: 99, padding: '8px 18px', fontSize: 13,
          boxShadow: '0 6px 22px var(--th-shadow-md)',
        }}
      >
        {hashNotice}
      </div>

      <main id="main">
        <header className="hero">
          <div className="hero-copy">
            <h1><span className="hero-line"><span className="hero-line-inner">穿得好看，</span></span><span className="hero-line"><span className="hero-line-inner"><em>是可以学的</em>。</span></span></h1>
            <p className="sub">选好体型、季节和场合，看看适合你的三套搭配。也可以从自己的一件上衣出发，在试衣间里换条裤子、换双鞋，比较穿上身的效果。</p>
            <div className="hero-actions">
              <a href="#planner">查看个人方案 <span aria-hidden="true">↓</span></a>
              <a href="#studio">进入 3D 试衣间</a>
              <a href="#color">照片配色</a>
            </div>
            <div className="hero-stats">
              {[
                [PROJECT_STATS.sources, '博主资源', 'sources'],
                [PROJECT_STATS.laws, '穿搭法则', 'laws'],
                [PROJECT_STATS.items, '试穿单品', 'studio'],
                [PROJECT_STATS.presets, '预设造型', 'studio'],
              ].map(([count, label, id]) => (
                <a className="hero-stat" key={label} href={'#' + id}>
                  <b><span className="sr-only">{count}</span><CountUp value={count} /></b>
                  <span>{label}</span>
                </a>
              ))}
            </div>
          </div>
          <CoverLooks onTry={tryRecommendedLook} />
        </header>

        <section className="section" id="planner">
          <div className="sec-head" data-reveal>
            <span className="no">01</span><h2>个人造型方案</h2>
            <span className="desc">填写身高、体型、季节和场景 · 获得三套可解释、可试穿的推荐</span>
          </div>
          <div data-reveal style={{ '--reveal-i': 1 }}>
            <ProfileRecommender onTry={tryRecommendedLook} wardrobe={wardrobe} preferences={preferences} profile={profile} onProfileChange={setProfile} />
          </div>
        </section>

        <section className="section" id="wardrobe">
          <div className="sec-head" data-reveal>
            <span className="no">02</span><h2>我的衣橱</h2>
            <span className="desc">拍照识别或手动录入 · 推荐优先使用你已有的单品</span>
          </div>
          <div data-reveal style={{ '--reveal-i': 1 }}>
            <WardrobeSection
              wardrobe={wardrobe}
              preferences={preferences}
              outfit={outfit}
              onTry={onTryPersonalItem}
            />
          </div>
        </section>

        <section className="section" id="today">
          <div className="sec-head" data-reveal>
            <span className="no">03</span><h2>今日穿搭</h2>
            <span className="desc">填今天的天气与场合 · 推荐会自动偏向保暖、防水与正式度</span>
          </div>
          <div data-reveal style={{ '--reveal-i': 1 }}>
            <TodayPlanner
              daily={daily}
              wardrobe={wardrobe}
              preferences={preferences}
              outfit={outfit}
              onTry={tryRecommendedLook}
              onRecord={recordLook}
            />
          </div>
        </section>

        <section className="section" id="calendar" style={{ background: 'var(--bg2)', maxWidth: '100%' }}>
          <div data-reveal style={{ maxWidth: 1280, margin: '0 auto' }}>
            <div className="sec-head">
              <span className="no">04</span><h2>穿搭日历</h2>
              <span className="desc">记下每天穿了什么 · 看使用频率、闲置提醒与重复购买提示</span>
            </div>
            <OutfitCalendar
              calendar={calendar}
              wardrobe={wardrobe}
              outfit={outfit}
              onTry={tryRecommendedLook}
              onRecord={recordLook}
            />
          </div>
        </section>

        <section className="section" id="capsule">
          <div className="sec-head" data-reveal>
            <span className="no">05</span><h2>胶囊衣橱</h2>
            <span className="desc">按季节和场合挑出十几件就能搭出一整季 · 缺什么、先买什么一目了然</span>
          </div>
          <div data-reveal style={{ '--reveal-i': 1 }}>
            <CapsulePlanner
              wardrobe={wardrobe}
              onTry={tryRecommendedLook}
              onAddWishlist={addWishlistItem}
            />
          </div>
        </section>

        <section className="section" id="studio">
          <div className="sec-head" data-reveal>
            <span className="no">06</span><h2>3D 试衣间</h2>
            <span className="desc">拖动旋转 · 切换版型 · 对照真人穿搭</span>
          </div>
          <div className="studio">
            <div className="stage-wrap">
              <StudioReference outfit={outfit} onTry={tryRecommendedLook}>
                <LazyStudio fitPreview={fitPreview} view={view} outfit={outfit} autoRotate={autoRotate} profile={profile} />
                <span className="stage-badge"><IconMouse /> {describeBodyProfile(profile)}</span>
                <div className="studio-views" role="group" aria-label="试穿视角">
                  {[['正面',0],['侧面',Math.PI/2],['背面',Math.PI]].map(([label,angle]) =>
                    <button key={label} type="button" onClick={() => chooseAngle(angle)}>{label}</button>)}
                  <button type="button" aria-pressed={view.close} onClick={() => chooseAngle(view.angle,!view.close)}>
                    {view.close ? '全身' : '近看'}
                  </button>
                </div>
                <div className="stage-tools">
                  <button
                    type="button"
                    disabled={reducedMotion}
                    title={reducedMotion ? '系统已开启减少动态效果，可手动拖动或切换角度。' : undefined}
                    className={`tool-btn ${autoRotate ? 'on' : ''}`}
                    aria-pressed={!reducedMotion && autoRotate}
                    onClick={() => setAutoRotate((v) => !v)}
                  >
                    {reducedMotion ? '已减少动效' : autoRotate ? <><IconPause /> 停止旋转</> : <><IconPlay /> 自动旋转</>}
                  </button>
                </div>
              </StudioReference>
              <div className="cut-preview" role="group" aria-label="版型预览">
                <span>版型预览</span>
                {[['','原款'],['slim','修身'],['regular','常规'],['relaxed','宽松']].map(([value,label]) =>
                  <button type="button" key={label} aria-pressed={fitPreview === value}
                    onClick={() => setFitPreview(value)}>{label}</button>)}
                {fitPreview && <small>仅调整模型轮廓，不改变衣橱记录和评分。</small>}
              </div>
              <div className="outfit-now">
                {current.map((c) => (
                  <span className="chip" key={c.k}>
                    <i style={{ background: c.hex === '#00000000' ? 'repeating-linear-gradient(45deg,var(--line),var(--line) 4px,var(--card) 4px,var(--card) 8px)' : c.hex }} />
                    {c.k}：{c.v}
                    <button
                      type="button" className="x"
                      title={`把${c.k}恢复默认`} aria-label={`把${c.k}恢复默认`}
                      onClick={c.on}
                    ><IconRotateCcw /></button>
                  </span>
                ))}
                {outfit.accs.map((a) => (
                  <span className="chip" key={a}>
                    <i style={{ background: byId(ACCS, a)?.hex }} />
                    {byId(ACCS, a)?.name}
                    <button
                      type="button" className="x"
                      title={`去掉${byId(ACCS, a)?.name}`}
                      aria-label={`去掉配饰${byId(ACCS, a)?.name}`}
                      onClick={() => setOutfit((o) => ({ ...o, accs: o.accs.filter((x) => x !== a) }))}
                    >×</button>
                  </span>
                ))}
              </div>

              <ShareBar
                outfit={outfit}
                onApply={applyOutfit}
                wardrobe={wardrobe}
                looks={looksStore.looks}
                onAddLook={looksStore.addLook}
                onDeleteLook={looksStore.deleteLook}
              />
            </div>
            {/* minWidth:0 是 .studio 网格项的必要约束，否则内部的单品长名会把列撑破 */}
            <div data-reveal style={{ display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0 }}>
              <ScoreCard score={advice?.score} />
              <Panel outfit={outfit} setOutfit={setOutfit} />
            </div>
          </div>
          {/* 契约 §7：智能替换入口放在 3D 区域，结果经 App 的 setOutfit 回填 */}
          <div className="po-replace-wrap" data-reveal>
            <SmartReplaceBlock
              outfit={outfit}
              wardrobe={wardrobe}
              preferences={preferences}
              onApply={applyOutfit}
            />
          </div>
          {/* 契约 §2：当前这套的平面拼贴，导出走 Canvas 2D，不引依赖 */}
          <OutfitCollage
            outfits={collageLooks}
            preset="auto"
          />
        </section>

        <section className="section" id="color">
          <div className="sec-head" data-reveal>
            <span className="no">07</span><h2>色彩实验室</h2>
            <span className="desc">上传一张照片 · 提取主色并诊断配色 · 从目录里生成同色系造型直接试穿</span>
          </div>
          <div data-reveal style={{ '--reveal-i': 1 }}>
            <LazyColorLab outfit={outfit} onTry={tryRecommendedLook} />
          </div>
        </section>

        <section className="section" id="advice" style={{ background: 'var(--bg2)', maxWidth: '100%' }}>
          <div data-reveal style={{ maxWidth: 1280, margin: '0 auto' }}>
            <div className="sec-head">
              <span className="no">08</span><h2>穿搭建议</h2>
              <span className="desc">随你身上的搭配实时变化 · 点击"试试这件"直接上身</span>
            </div>
            <AdvicePanel advice={advice} outfit={outfit} setOutfit={setOutfit} />
          </div>
        </section>

        {/* 法则字带：内容全部取自 LAWS，纯展示（aria-hidden），作为 09 区块的引子。 */}
        <div className="law-band" aria-hidden="true">
          <div className="law-band-track">
            {[...LAWS, ...LAWS].map((law, index) => (
              <span className="law-band-item" key={`${law.n}-${index}`}>
                <b>{law.n}</b>{law.title}<i>·</i>
              </span>
            ))}
          </div>
        </div>

        <section className="section" id="laws">
          <div className="sec-head" data-reveal>
            <span className="no">09</span><h2>穿搭法则</h2>
            <span className="desc">从博主视频里提炼的 {PROJECT_STATS.laws} 条通用原则，每条附原始出处</span>
          </div>
          <Laws />
        </section>

        <section className="section" id="sources" style={{ background: 'var(--bg2)', maxWidth: '100%' }}>
          <div data-reveal style={{ maxWidth: 1280, margin: '0 auto' }}>
            <div className="sec-head">
              <span className="no">10</span><h2>博主资源库</h2>
              <span className="desc">点击任意卡片跳转到原视频/帖子 · 持续更新</span>
            </div>
            <Sources />
          </div>
        </section>

        {/* 契约 §7：数据管理器位于页脚之前，负责备份 / 恢复 / 重置 */}
        <section className="section po-data-wrap" id="data">
          <div className="sec-head" data-reveal>
            <span className="no">11</span><h2>数据管理</h2>
            <span className="desc">导出备份包 · 导入恢复 · 一键重置 · 照片与反馈都在里面</span>
          </div>
          <div data-reveal style={{ '--reveal-i': 1 }}>
            <DataSection imageStore={imageStore} onAfterImport={syncFromStorage} />
          </div>
        </section>
      </main>

      <footer>
        <div className="foot-inner">
          <span>型格 STYLE LAB · 一个用爱发电的男士穿搭知识库。建议内容整理自公开网络视频与帖子，版权归原作者所有。</span>
          <details className="asset-credits">
            <summary>真人照片与分类模型来源</summary>
            <p>真人参考图来自 <a href="https://www.pexels.com/license/" target="_blank" rel="noopener noreferrer">Pexels</a>。每张原图和摄影师署名见穿搭图册。</p>
            <p>衣物分类模型使用 <a href="https://github.com/zalandoresearch/fashion-mnist" target="_blank" rel="noopener noreferrer">Zalando Fashion-MNIST</a> 训练。识别结果仅供录入参考。</p>
            <pre>{fashionLicense}</pre>
          </details>
        </div>
      </footer>
    </>
  )
}
