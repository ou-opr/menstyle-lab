import { useMemo, useRef, useState } from 'react'
import { PRESETS, findItem } from '../data/catalog'
import { LOOK_PHOTOS, matchPhoto } from '../data/lookPhotos'
import '../styles/lookbook.css'

const assets = import.meta.glob('../assets/looks/*.webp', { eager: true, import: 'default' })
const source = (id) => assets['../assets/looks/' + id + '.webp']
const look = (id) => PRESETS.find((p) => p.id === id)
const featured = ['p-safe', 'p-layer', 'p-gallery']

export function CoverLooks({ onTry }) {
  return (
    <div className="covers">
      <div className="cover-strip">
        {featured.map((id, i) => (
          <button
            type="button"
            className={i === 0 ? 'cover-photo hero-look' : 'cover-photo'}
            key={id}
            aria-label={'试穿' + LOOK_PHOTOS[id].title}
            onClick={() => onTry(look(id).outfit)}
          >
            <img src={source(id)} alt={LOOK_PHOTOS[id].alt} width="540" height="810" />
            <span>
              <b>0{i + 1}</b>
              {['白 T 牛仔', '暖棕叠穿', '长款大衣'][i]}
            </span>
          </button>
        ))}
      </div>
      <div className="cover-note">
        <span>真人穿搭参考</span>
        <span>点选照片试穿相近搭配 ↗</span>
      </div>
    </div>
  )
}

function Credit({ photo }) {
  return (
    <a className="lb-credit" href={photo.source} target="_blank" rel="noopener noreferrer">
      {photo.author} · Pexels ↗
    </a>
  )
}

export function PhotoGuide({ id, onTry, outfit, compact = false }) {
  const dialog = useRef(null)
  const [index, setIndex] = useState(null)
  const preset = PRESETS[index]
  const photo = LOOK_PHOTOS[id]
  if (!photo) return null
  const current = preset && LOOK_PHOTOS[preset.id]
  const step = (offset) => setIndex((i) => (i + offset + PRESETS.length) % PRESETS.length)
  const display = () => {
    setIndex(PRESETS.findIndex((p) => p.id === id))
    dialog.current.showModal()
    dialog.current.scrollTop = 0
  }
  return (
    <>
      <button
        type="button"
        className={compact ? 'lb-mini' : 'lb-photo'}
        onClick={display}
        aria-label={'查看真人穿搭参考 · ' + photo.title}
      >
        {!compact && <img loading="lazy" decoding="async" src={source(id)} alt={photo.alt} width="540" height="810" />}
        <span>{compact ? '查看真人参考' : '真人参考'} ↗</span>
      </button>
      <dialog
        ref={dialog}
        className="lb-dialog"
        aria-label="真人穿搭图册"
        onClose={() => setIndex(null)}
        onClick={(event) => {
          if (event.target === event.currentTarget) dialog.current.close()
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowLeft') step(-1)
          if (event.key === 'ArrowRight') step(1)
        }}
      >
        {current && (
          <div className="lb-content">
            <img className="lb-full" src={source(preset.id)} alt={current.alt} />
            <div className="lb-info">
              <div className="lb-pager">
                <button type="button" onClick={() => step(-1)} aria-label="上一张参考图">
                  ←
                </button>
                <span>
                  {index + 1} / {PRESETS.length}
                </span>
                <button type="button" onClick={() => step(1)} aria-label="下一张参考图">
                  →
                </button>
                <button type="button" onClick={() => dialog.current.close()} aria-label="关闭参考图册">
                  ×
                </button>
              </div>
              <div aria-live="polite">
                <h3>{current.title}</h3>
                <p>{current.note}</p>
                <Credit photo={current} />
                <hr />
                <b>试衣间搭配 · {preset.name}</b>
                <p>{preset.desc}</p>
              </div>
              <button
                type="button"
                className="lb-try"
                onClick={() => {
                  dialog.current.close()
                  onTry(preset.id === id && outfit ? outfit : preset.outfit)
                }}
              >
                {preset.id === id && outfit ? '试穿这套推荐' : '试穿对应预设'} ↗
              </button>
            </div>
          </div>
        )}
      </dialog>
    </>
  )
}

export function StudioReference({ outfit, onTry, children }) {
  const [comparing, setComparing] = useState(false)
  const nearest = useMemo(() => matchPhoto(outfit, PRESETS, findItem), [outfit])
  const photo = LOOK_PHOTOS[nearest.id]
  const identical = ['top', 'outer', 'bottom', 'shoes'].every((slot) => outfit[slot] === nearest.outfit[slot])
  return (
    <>
      <div className={comparing ? 'stage is-comparing' : 'stage'}>
        {comparing && (
          <div className="lb-compare">
            <img src={source(nearest.id)} alt={photo.alt} />
          </div>
        )}
        {children}
      </div>
      <div className="lb-reference-copy">
        {!comparing && <img src={source(nearest.id)} loading="lazy" alt={photo.alt} />}
        <div>
          <b>
            {identical ? '真人参考' : '相近风格'} · {photo.title}
          </b>
          <p>
            {identical ? photo.note : '按款式和颜色匹配的相近预设为「' + nearest.name + '」。照片仅供比较比例和配色。'}
          </p>
          <PhotoGuide id={nearest.id} compact onTry={onTry} />
          {comparing && <Credit photo={photo} />}
        </div>
        <button type="button" className="lb-mode" aria-pressed={comparing} onClick={() => setComparing(!comparing)}>
          {comparing ? '收起对照' : '并排对照'}
        </button>
      </div>
    </>
  )
}
