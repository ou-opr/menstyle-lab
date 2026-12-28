// 今日条件 store（PHASE2-CONTRACT §2）。
//
// 分工：所有校验/归一/网络解析都在 src/data/daily.js（纯函数，可 Node 单测）；
// 本文件只负责三件事——读一次、写回、把联网失败变成看得见的中文提示。
//
// 为什么 updatedAt 只在用户改动时打戳：备份 v2 的 daily 合并取「updatedAt 新者」。
// 如果挂载后立刻重写一遍并打新戳，那么一个只是把页面开着没动的旧设备，
// 也会在备份合并时压掉真正更新的那台机器。所以首次挂载与重读均不落盘。

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocalStore } from './useLocalStore.js'
import {
  DAILY_KEY,
  buildForecastUrl,
  buildGeocodingUrl,
  createDaily,
  decodeDaily,
  describeDaily,
  mergeWeatherIntoDaily,
  normalizeDaily,
  parseForecastResponse,
  parseGeocodingResponse,
  readDaily,
  seasonFromTemp,
  touchDaily,
  warmthTarget,
  writeDaily,
} from '../data/daily.js'

const WEATHER_TIMEOUT_MS = 8000

/** 带超时的 JSON 请求；任何失败都抛出可读中文错误，交给调用方转成提示。 */
async function fetchJson(url, { timeoutMs = WEATHER_TIMEOUT_MS, signal } = {}) {
  if (typeof fetch !== 'function') throw new Error('当前环境不支持联网请求')
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const relay = () => controller.abort()
  if (signal) signal.addEventListener('abort', relay)
  try {
    const response = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } })
    if (!response.ok) throw new Error(`网络返回 ${response.status}`)
    return await response.json()
  } catch (error) {
    if (error && error.name === 'AbortError') throw new Error('联网超时，请检查网络后重试（也可以直接手填）')
    throw error instanceof Error ? error : new Error(String(error))
  } finally {
    clearTimeout(timer)
    if (signal) signal.removeEventListener('abort', relay)
  }
}

/**
 * @param {{storage?:object}} [options] 测试场景注入替代存储
 */
export function useDaily(options = {}) {
  const opts = options && typeof options === 'object' ? options : {}
  const { state, stateRef, commit, reload: readStorage, warnings, setWarnings, saveError, storageAvailable } =
    useLocalStore(readDaily, writeDaily, opts.storage)

  const [weatherInfo, setWeatherInfo] = useState({ status: 'idle', message: '', city: '' })
  const request = useRef(0)
  const cancelWeather = useCallback(() => {
    request.current++
    setWeatherInfo({ status: 'idle', message: '', city: '' })
  }, [])
  useEffect(() => () => { request.current++ }, [])
  const reload = useCallback(() => {
    cancelWeather()
    readStorage()
  }, [cancelWeather, readStorage])

  const note = useCallback((messages) => {
    const list = (messages || []).filter(Boolean)
    if (!list.length) return
    console.warn('[useDaily]', list.join(' / '))
    setWarnings((prev) => [...list, ...prev].slice(0, 8))
  }, [setWarnings])

  /** 改字段：归一化 → 打时间戳 → 落盘。校验失败时保留可用的部分并给出提示。 */
  const update = useCallback((patch) => {
    const source = patch && typeof patch === 'object' ? patch : {}
    const { state: normalized, warnings: notes, ok } = normalizeDaily({ ...stateRef.current, ...source })
    if (!ok) notes.unshift('今日条件不是有效对象，已回退为默认值')
    note(notes)
    // 手填天气优先。若只改了通勤或场合，查询仍可完成并合入新条件。
    if (['city', 'temp', 'condition', 'wind'].some((key) => normalized[key] !== stateRef.current[key])) cancelWeather()
    const next = touchDaily(normalized)
    commit(next)
    return next
  }, [cancelWeather, commit, stateRef, note])

  const reset = useCallback(() => {
    cancelWeather()
    commit(touchDaily(createDaily()))
    setWarnings([])
  }, [cancelWeather, commit, setWarnings])

  const replaceAll = useCallback((raw) => {
    cancelWeather()
    const { state: clean, warnings: notes } = decodeDaily(raw)
    commit(clean)
    setWarnings(notes)
  }, [cancelWeather, commit, setWarnings])

  const dismissWarnings = useCallback(() => setWarnings([]), [setWarnings])

  /** 手填天气（不联网）：写入 city/temp/condition/wind。 */
  const setWeather = useCallback((patch) => update(patch), [update])

  /**
   * 联网查询：先 geocoding 再 forecast，成功后只覆盖城市与天气三项。
   * 失败返回 { ok:false, message }，绝不改动已有手填值。
   */
  const lookupCity = useCallback(async (cityName, { signal } = {}) => {
    const name = typeof cityName === 'string' ? cityName.trim() : ''
    if (!name) {
      const message = '请先填写城市名，再点联网查询'
      setWeatherInfo({ status: 'error', message, city: '' })
      return { ok: false, message }
    }
    const token = ++request.current
    setWeatherInfo({ status: 'loading', message: '正在查询城市…', city: name })
    try {
      const geoJson = await fetchJson(buildGeocodingUrl(name), { signal })
      const geo = parseGeocodingResponse(geoJson)
      if (!geo.ok) throw new Error(geo.error || '没有找到这个城市')
      if (token !== request.current) return { ok: false }
      const forecastJson = await fetchJson(buildForecastUrl(geo.latitude, geo.longitude), { signal })
      if (token !== request.current) return { ok: false }
      const forecast = parseForecastResponse(forecastJson)
      if (!forecast.ok) throw new Error(forecast.error || '天气查询失败')
      const merged = mergeWeatherIntoDaily(stateRef.current, forecast, geo.city || name)
      const next = touchDaily(merged)
      commit(next)
      const message = `已更新：${describeDaily(next)}`
      setWeatherInfo({ status: 'done', message, city: geo.city || name })
      return { ok: true, message, city: geo.city || name }
    } catch (error) {
      if (token !== request.current) return { ok: false }
      const message = `联网查询失败：${error.message}。已保留你手填的天气。`
      setWeatherInfo({ status: 'error', message, city: name })
      return { ok: false, message }
    }
  }, [commit, stateRef])

  /** 浏览器定位（只有用户点按钮才会走到这里）。 */
  const lookupLocation = useCallback(async ({ signal } = {}) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      const message = '这个浏览器不支持定位，请手动填写城市'
      setWeatherInfo({ status: 'error', message, city: '' })
      return { ok: false, message }
    }
    const token = ++request.current
    setWeatherInfo({ status: 'loading', message: '正在获取定位…', city: '' })
    try {
      const position = await new Promise((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: WEATHER_TIMEOUT_MS, maximumAge: 600000 })
      })
      const { latitude, longitude } = position.coords
      if (token !== request.current) return { ok: false }
      const forecastJson = await fetchJson(buildForecastUrl(latitude, longitude), { signal })
      if (token !== request.current) return { ok: false }
      const forecast = parseForecastResponse(forecastJson)
      if (!forecast.ok) throw new Error(forecast.error || '天气查询失败')
      const next = touchDaily(mergeWeatherIntoDaily(stateRef.current, forecast, stateRef.current.city))
      commit(next)
      const message = `已按定位更新：${describeDaily(next)}`
      setWeatherInfo({ status: 'done', message, city: next.city })
      return { ok: true, message }
    } catch (error) {
      if (token !== request.current) return { ok: false }
      const message = error && error.code === 1
        ? '定位被拒绝，请手动填写城市（不会自动再次请求）'
        : `定位查询失败：${error.message || error}。已保留你手填的天气。`
      setWeatherInfo({ status: 'error', message, city: '' })
      return { ok: false, message }
    }
  }, [commit, stateRef])

  const clearWeatherMessage = useCallback(() => setWeatherInfo({ status: 'idle', message: '', city: '' }), [])

  const season = useMemo(() => seasonFromTemp(state.temp), [state.temp])
  const targetWarmth = useMemo(() => warmthTarget(state.temp), [state.temp])
  const description = useMemo(() => describeDaily(state), [state])

  const persistence = useMemo(() => ({
    available: storageAvailable,
    degraded: !storageAvailable || !!saveError,
    message: !storageAvailable
      ? '本地存储不可用（隐私模式或浏览器限制）：今天的条件只保留在当前页面，刷新后会丢失。'
      : saveError ? `保存到本地失败：${saveError}。今天的条件只保留在当前页面。` : '',
  }), [saveError, storageAvailable])

  return {
    state, conditions: state, warnings, persistence,
    season, targetWarmth, description, weather: weatherInfo,
    update, setWeather, reset, replaceAll, reload, dismissWarnings, clearWeatherMessage,
    lookupCity, lookupLocation,
    storageKey: DAILY_KEY,
    empty: createDaily,
  }
}
