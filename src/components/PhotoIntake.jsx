import { useEffect, useRef, useState } from 'react'
import { IconImage } from './icons'

// Recognition edits only the draft. The parent saves the chosen file on form submission.
export function PhotoIntake({ editing, onDraft, onFile, onBusy, selected }) {
  const input = useRef(null)
  const camera = useRef(null)
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState('')
  const [result, setResult] = useState(null)
  const [message, setMessage] = useState('')
  const [keep, setKeep] = useState(true)
  const [choice, setChoice] = useState(null)
  const [color, setColor] = useState(null)
  const [drag, setDrag] = useState(false)
  const restore = useRef(null)

  function selectPhoto(event) {
    const next = event.target.files?.[0]
    event.target.value = ''
    if (next) pick(next)
  }

  function pick(next) {
    if (!next && !file && !message) return
    if (restore.current) restore.current()
    restore.current = null
    setResult(null)
    setColor(null)
    setChoice(null)
    setKeep(true)
    setMessage('')
    onFile(null)
    onBusy(false)
    if (next && (!/^image\/(png|jpeg|webp|avif|bmp)$/i.test(next.type) || next.size > 20 * 1024 * 1024)) {
      setFile(null)
      setMessage('请选择 20 MB 内的 JPG、PNG、WebP、AVIF 或 BMP 图片。')
      return
    }
    setFile(next || null)
    if (next) {
      onBusy(true)
      setMessage('正在本机分析衣物…')
    }
  }

  useEffect(() => {
    if (!file) return undefined
    let cancelled = false
    const url = URL.createObjectURL(file)
    setPreview(url)
    import('./recognizeFile.js')
      .then((mod) => mod.recognizeFile(url))
      .then((info) => {
        if (cancelled) return
        setResult(info)
        onFile(file)
        const hex = info.palette[0]
        setColor(hex)
        if (!info.options.length) {
          setMessage('没有找到清晰的单品轮廓。可手填信息，或换一张背景对比更明显的照片。')
        } else if (editing) {
          setMessage('原有信息已保留。点选下方款式或颜色，可更新草稿。')
        } else if (info.uncertain && info.category) {
          restore.current = onDraft(info.categoryDraft(info.category, hex))
          setMessage('已填写大类和主色。请核对下方款式，浅色和阴影可能影响取色。')
        } else if (info.uncertain) {
          restore.current = onDraft(info.colorFields(hex))
          setMessage('已提取颜色。款式不够确定，请选择候选款式或手动填写。')
        } else {
          const first = info.options[0]
          setChoice(first.mesh)
          restore.current = onDraft(info.draftFromPhoto(first, hex))
          setMessage('已填写识别结果，保存前可调整款式、颜色和保暖度。')
        }
      })
      .catch((error) => {
        if (cancelled) return
        console.warn('衣物识别失败', error)
        setMessage('无法识别这张照片，请更换图片或手动录入。')
      })
      .finally(() => {
        if (!cancelled) onBusy(false)
      })
    return () => {
      cancelled = true
      URL.revokeObjectURL(url)
    }
  }, [file, editing, onDraft, onBusy, onFile])

  function change(option, hex) {
    const same = result.options.find((o) => o.mesh === choice && o.mesh === selected.mesh)
    const values = option ? result.draftFromPhoto(option, hex) : result.colorFields(hex)
    if (!option && same) values.name = result.draftFromPhoto(same, hex).name
    else if (!option && !choice && !editing && result.category === selected.category)
      values.name = result.categoryDraft(result.category, hex).name
    const undo = onDraft(values)
    if (!restore.current) restore.current = undo
    setColor(hex)
    if (option) {
      setChoice(option.mesh)
      setMessage('已应用所选款式。保存前可继续修改。')
    }
  }

  return (
    <div
      className={'wd-intake' + (drag ? ' is-drag' : '')}
      onDragOver={(e) => {
        e.preventDefault()
        setDrag(true)
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDrag(false)
        pick(e.dataTransfer.files[0])
      }}
    >
      <div className="wd-pick">
        {file && preview && result ? <img src={preview} alt="待录入衣物预览" /> : <IconImage />}
        <div>
          <b>拍照识别单品</b>
          <p>平铺一件衣物，选对比明显的纯色背景。可直接拖入照片，仅在本机识别。</p>
        </div>
        <input
          hidden
          ref={input}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/avif,image/bmp"
          aria-label="选择衣物照片"
          onChange={selectPhoto}
        />
        <input
          hidden
          ref={camera}
          type="file"
          accept="image/*"
          capture="environment"
          aria-label="拍摄衣物照片"
          onChange={selectPhoto}
        />
        <div className="wd-pick-actions">
          <button className="wd-btn wd-camera" type="button" onClick={() => camera.current.click()}>
            拍照
          </button>
          <button className="wd-btn wd-btn-primary" type="button" onClick={() => input.current.click()}>
            {file ? '换一张' : '选择照片'}
          </button>
        </div>
      </div>
      {message && <p role="status">{message}</p>}
      {result && (
        <>
          {!!result.options.length && (
            <div className="wd-options" role="group" aria-label="候选款式">
              {result.options.map((option) => (
                <button
                  key={option.mesh}
                  type="button"
                  className="wd-btn"
                  aria-pressed={selected.mesh === option.mesh && choice === option.mesh}
                  onClick={() => change(option, color)}
                >
                  {option.label}
                </button>
              ))}
            </div>
          )}
          {!!result.palette.length && (
            <div className="wd-options" role="group" aria-label="衣物取色">
              {result.palette.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  className="wd-btn"
                  aria-pressed={selected.hex === hex}
                  onClick={() => change(null, hex)}
                >
                  <i className="wd-swatch" style={{ background: hex }} />
                  {hex}
                </button>
              ))}
            </div>
          )}
          <label className="wd-retain">
            <input
              type="checkbox"
              checked={keep}
              onChange={(e) => {
                setKeep(e.target.checked)
                onFile(e.target.checked ? file : null)
              }}
            />
            保存时将这张照片存入本机衣橱
          </label>
        </>
      )}
      {file && (
        <button className="wd-link" type="button" onClick={() => pick(null)}>
          取消选图
        </button>
      )}
    </div>
  )
}
