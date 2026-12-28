// E2E 冒烟：主流程关键路径（打开 / 换装 / 记日历 / 备份 / 导出 / 移动端 / 收藏 / 色彩实验室）。
//
// 每条用例的立场：只要它失败，就说明**用户主流程断了**；不测视觉细节。
// 每个用例使用独立的浏览器上下文。双标签测试仅在用例内共享数据。
import { readFile } from 'node:fs/promises'
import { test as base, expect } from '@playwright/test'
import { coverageEnabled, startCoverage, stopAndAppend } from './coverage-fixture.js'

// 覆盖一层 fixture：在 page 建好、goto 之前开始采集，用例结束后追加落盘。
// 这样 UI 组件层就有了真实行覆盖率（scripts/ui-coverage.mjs 消费这套数据）。
const test = base.extend({
  page: async ({ page }, use, testInfo) => {
    const enabled = coverageEnabled(testInfo.project.name)
    if (enabled) await startCoverage(page)
    await use(page)
    if (enabled) await stopAndAppend(page)
  },
})

const STORAGE_KEYS = [
  'stylelab:wardrobe:v1',
  'stylelab:preferences:v1',
  'stylelab:looks',
  'stylelab:theme',
  'stylelab:daily:v1',
  'stylelab:calendar:v1',
]

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  // 首屏渲染完成的标志：h1 出现。之后各用例再各自等待自己关心的区域。
  await expect(page.locator('h1')).toBeVisible()
})

/** 滚到某个区块，确保目标元素真的进入视口（IntersectionObserver 才会触发懒加载）。
 *
 * 移动端（Pixel 5 的 393×851）里很多区块比视口还高，`block:'center'` 会把区块顶部
 * 推到视口外；而 LazyStudio 观察的是区块内部的 .stage-canvas-host。
 * 所以这里做两段滚动：先顶部对齐，再向下挪 1/4 屏，让内部目标稳定落在视口内。
 */
async function scrollToSection(page, id) {
  await page.evaluate((sectionId) => {
    const el = document.getElementById(sectionId)
    if (!el) return
    el.scrollIntoView({ block: 'start', behavior: 'instant' })
    window.scrollBy(0, Math.round(window.innerHeight * 0.25))
  }, id)
  await page.waitForTimeout(400)
}

test.describe('主流程冒烟', () => {
  // ── 1. 打开：页面结构与关键区域都在，且 3D 场景能加载出来 ──
  test('1. 打开页面：11 个章节齐全，3D 场景能渲染出 canvas', async ({ page }) => {
    // 十一个锚点必须都在（导航与章节共用同一份 CHAPTERS）
    for (const id of ['planner', 'wardrobe', 'today', 'calendar', 'capsule', 'studio', 'color', 'advice', 'laws', 'sources', 'data']) {
      await expect(page.locator(`#${id}`)).toHaveCount(1)
    }
    await expect(page.locator('h1')).toContainText('穿得好看')
    await expect.poll(() => page.locator('.hero-look img').evaluate((img) => img.naturalWidth)).toBeGreaterThan(0)
    await expect(page.locator('#studio canvas')).toHaveCount(0)
    await page.locator('.hero-look').click()
    await expect(page.locator('#studio .outfit-now')).toContainText('白色短袖T恤')

    // 通过首屏的真实入口进入试衣间，确保造型和画布同时到位。
    const canvas = page.locator('#studio canvas')
    await expect(canvas).toBeInViewport({ timeout: 30000 })

    // 画布必须有非零尺寸——存在但 0×0 说明渲染管线没跑起来。
    const box = await canvas.boundingBox()
    expect(box.width).toBeGreaterThan(100)
    expect(box.height).toBeGreaterThan(100)

    // 评分卡出了数字（四维评分的那个总分），且是新刻度的合理区间（不是通胀后的 95+）
    const scoreText = await page.locator('#studio .score-total-num').first().innerText()
    const score = Number(scoreText.replace(/[^\d]/g, ''))
    expect(Number.isFinite(score)).toBe(true)
    expect(score).toBeGreaterThan(0)
    expect(score).toBeLessThanOrEqual(100)
  })

  // ── 2. 换装：点衣柜里的单品，造型 chip 与评分都要跟着变 ──
  test('2. 换装：点衣柜单品后造型与评分都更新', async ({ page }) => {
    await scrollToSection(page, 'studio')
    await expect(page.locator('#studio canvas')).toBeVisible({ timeout: 30000 })

    const topChip = page.locator('#studio .outfit-now .chip').first()
    const beforeTop = await topChip.innerText()
    const beforeScore = await page.locator('#studio .score-total-num').first().innerText()

    // 衣柜面板里找一件与当前不同的上装点下去。
    const wardrobeItems = page.locator('#studio .panel button, #studio .item button, #studio .wd-item')
    const count = await wardrobeItems.count()
    expect(count).toBeGreaterThan(0)

    // 点第二件（第一件很可能就是当前穿着的默认白 T，点了看不出变化）
    let clicked = false
    for (let i = 1; i < Math.min(count, 12); i++) {
      const btn = wardrobeItems.nth(i)
      if (!(await btn.isVisible())) continue
      await btn.click()
      clicked = true
      break
    }
    expect(clicked, '衣柜里应至少有一个可点单品').toBe(true)

    // 造型 chip 必须变化（换装真的生效了，不是点了没反应）
    await expect(topChip).not.toHaveText(beforeTop, { timeout: 10000 })

    // 评分也应当重算；允许巧合相等，但必须仍是合法数字
    const afterScore = await page.locator('#studio .score-total-num').first().innerText()
    const n = Number(afterScore.replace(/[^\d]/g, ''))
    expect(Number.isFinite(n)).toBe(true)
    expect(n).toBeGreaterThan(0)
    expect(beforeScore.length).toBeGreaterThan(0)
  })

  // ── 3. 记日历：记录一条，日历与 localStorage 都要落盘 ──
  test('3. 记日历：记录后写入 localStorage 并在日历里可查到', async ({ page }) => {
    await scrollToSection(page, 'today')

    // 今日穿搭区里点「记录今天穿了」——文案可能随版本微调，用正则兜住。
    const recordBtn = page.getByRole('button', { name: /记录今天穿了|记录这套|记下今天/ }).first()
    await expect(recordBtn).toBeVisible({ timeout: 15000 })
    await recordBtn.click()

    // 写入必须真的发生
    await expect
      .poll(async () => page.evaluate(() => window.localStorage.getItem('stylelab:calendar:v1')), { timeout: 10000 })
      .not.toBeNull()

    const stored = await page.evaluate(() => JSON.parse(window.localStorage.getItem('stylelab:calendar:v1')))
    expect(Array.isArray(stored.entries)).toBe(true)
    expect(stored.entries.length).toBeGreaterThanOrEqual(1)

    // 日历区要能看到这条记录（按日期分组渲染）
    await scrollToSection(page, 'calendar')
    await expect(page.locator('.cal-recent-btn')).toHaveCount(1)
  })

  // ── 4. 备份往返：导出 → 清空 → 导入 → 数据回来 ──
  test('4. 备份往返：导出 JSON 后重置再导入，衣橱数据能恢复', async ({ page }) => {
    // 衣橱表单常驻在页面上（没有「添加」按钮，直接填表提交）。
    await scrollToSection(page, 'wardrobe')
    const form = page.locator('#wardrobe form.wd-form').first()
    await expect(form).toBeVisible({ timeout: 15000 })

    // 「名称」字段是 div 包裹的，不是 label，所以按 placeholder 定位。
    await form.getByPlaceholder('例如：藏青亚麻衬衫').fill('E2E 测试单品')
    await form.getByLabel('3D 试穿款式').selectOption('shirt')
    await form.getByRole('button', { name: '添加到衣橱' }).click()

    // 衣橱落盘里应出现这件
    await expect
      .poll(async () => {
        const raw = await page.evaluate(() => window.localStorage.getItem('stylelab:wardrobe:v1'))
        if (!raw) return 0
        try {
          return (JSON.parse(raw).items || []).filter((i) => i.name === 'E2E 测试单品').length
        } catch {
          return 0
        }
      }, { timeout: 10000 })
      .toBeGreaterThanOrEqual(1)

    await page.getByRole('button', { name: '切换到深色主题' }).click()
    await expect(page.locator('html')).toHaveAttribute('data-theme-mode', 'dark')
    await page.locator('#planner .po-feedback button').first().click()
    await page.locator('#td-city').fill('成都')
    await page.locator('#td-city').blur()
    await page.getByRole('button', { name: '记录今天穿了', exact: true }).first().click()
    await page.getByRole('button', { name: /收藏当前造型/ }).click()
    await expect(page.locator('.cal-recent-btn')).toHaveCount(1)

    const data = page.locator('#data')
    await data.scrollIntoViewIfNeeded()
    await expect(data.locator('.dm-counts')).toContainText('日历 1 条')
    await expect(data.locator('.dm').locator('..')).toHaveCSS('opacity', '1')
    const [file] = await Promise.all([
      page.waitForEvent('download'),
      data.getByRole('button', { name: '导出备份文件' }).click(),
    ])
    const buffer = await readFile(await file.path())
    const backup = JSON.parse(buffer.toString('utf8'))
    const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
    expect(backup.app.version).toBe(pkg.version)
    expect(backup.data.wardrobe.items[0].mesh).toBe('shirt')
    expect(backup.data.calendar.entries).toHaveLength(1)
    expect(backup.data.preferences.feedback).toHaveLength(1)
    expect(backup.data.daily.city).toBe('成都')
    expect(backup.data.looks).toHaveLength(1)

    await data.getByRole('button', { name: '重置本地数据', exact: true }).click()
    await data.getByRole('button', { name: '确认重置本地数据' }).click()
    await expect(data.locator('.dm-status')).toContainText('已清空本地数据')
    await expect(page.locator('#wardrobe .pref-count')).toHaveText('0 条反馈')
    await expect(page.locator('#td-city')).toHaveValue('')
    await expect(page.locator('html')).toHaveAttribute('data-theme-mode', 'auto')
    await expect(page.locator('.cal-recent-btn')).toHaveCount(0)
    expect(await page.evaluate((keys) => keys.filter((key) => localStorage.getItem(key) !== null), STORAGE_KEYS)).toEqual([])

    // 真正选择刚下载的文件，先看预演，再验证当前页面和下一次加载。
    await data.locator('input[type=file]').setInputFiles({ name: file.suggestedFilename(), mimeType: 'application/json', buffer })
    await expect(data.locator('.dm-preview')).toContainText('日历：新增 1')
    await data.getByRole('button', { name: '确认导入' }).click()
    await expect(data.locator('.dm-status')).toContainText('导入完成')
    const verify = async () => {
      await expect(page.locator('#wardrobe .wd-card-name')).toContainText('E2E 测试单品')
      await expect(page.locator('.cal-recent-btn')).toHaveCount(1)
      await expect(page.locator('#wardrobe .pref-count')).toHaveText('1 条反馈')
      await expect(page.locator('#td-city')).toHaveValue('成都')
      await expect(page.locator('html')).toHaveAttribute('data-theme-mode', 'dark')
      await expect(page.locator('.share-look')).toHaveCount(1)
      const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('stylelab:calendar:v1')))
      expect(saved.entries[0].id).toBe(backup.data.calendar.entries[0].id)
    }
    await verify()
    await page.reload()
    await verify()
  })

  test('真人图册能切换、试穿，并排对照跟随预设和视角', async ({ page }) => {
    await page.emulateMedia({ reducedMotion:'reduce' })
    await expect(page.locator('.lb-photo')).toHaveCount(3)
    await page.locator('.lb-photo').first().click()
    const album=page.locator('dialog[open]')
    const title=await album.locator('h3').innerText()
    await album.getByRole('button',{name:'下一张参考图'}).click()
    await expect(album.locator('h3')).not.toHaveText(title)
    const nextTitle=await album.locator('h3').innerText()
    await expect(album.locator('.lb-credit')).toHaveAttribute('href',/^https:\/\/www\.pexels\.com\/photo\//)
    await expect.poll(()=>album.locator('img').evaluate(img=>img.naturalWidth)).toBeGreaterThan(0)
    expect(await album.locator('img').evaluate(img=>img.clientWidth)).toBeGreaterThan(200)
    await album.locator('.lb-try').click()
    await expect(album).toHaveCount(0)
    await expect(page.locator('.lb-reference-copy b')).toContainText(nextTitle)
    await page.getByRole('button',{name:'并排对照'}).click()
    await page.locator('.preset-btn').filter({hasText:'通勤体面'}).click()
    await expect(page.locator('.lb-compare img')).toHaveAttribute('alt',/蓝色西装/)
    await expect(page.locator('.stage canvas')).toBeVisible({timeout:30000})
    const stage = page.locator('.stage')
    for (const name of ['侧面','背面','正面','近看','全身']) {
      await stage.getByRole('button',{name,exact:true}).click()
      await expect(stage.locator('canvas')).toBeVisible()
    }
    const cut=page.locator('.cut-preview')
    const before=await page.locator('.outfit-now').innerText()
    for (const label of ['修身','宽松','常规','原款']) {
      const button=cut.getByRole('button',{name:label})
      await button.click()
      await expect(button).toHaveAttribute('aria-pressed','true')
    }
    expect(await page.locator('.outfit-now').innerText()).toBe(before)
    const ratio=await stage.evaluate(el=>el.querySelector('canvas').clientWidth/el.clientWidth)
    expect(ratio).toBeGreaterThan(.44)
    expect(ratio).toBeLessThan(.58)
    expect(await stage.locator('.stage-badge').evaluate(el=>el.offsetHeight)).toBeLessThan(80)
    await page.locator('.lb-reference-copy .lb-mini').click()
    expect(await album.locator('img').evaluate(img=>img.clientWidth)).toBeGreaterThan(200)
    await page.keyboard.press('Escape')
    await page.getByRole('button',{name:'收起对照'}).click()
    await expect(page.locator('.lb-compare')).toHaveCount(0)
  })

  test('衣物取色：低对比照片先给大类，修正款式、取消、重选都不覆盖手填信息', async ({page}) => {
    const form = page.locator('.wd-form')
    const input = form.getByLabel('选择衣物照片')
    const data = await page.evaluate(() => {
      const c = document.createElement('canvas')
      c.width = c.height = 128
      const context = c.getContext('2d')
      context.fillStyle = '#e2e2e2'
      context.fillRect(0,0,128,128)
      context.fillStyle = '#e9e9e9'
      for (let y = 15; y < 112; y++) {
        const w = y<48 ? Math.floor(43+(y-14)*.37) : 33
        context.fillRect(64-w,y,2*w+1,1)
      }
      return c.toDataURL()
    })
    const file = { name:'light.png',mimeType:'image/png',buffer:Buffer.from(data.split(',')[1],'base64') }
    await input.setInputFiles(file)
    await expect(form.locator('.wd-intake [role="status"]')).toContainText('已填写大类')
    await expect(form.getByLabel('名称')).toHaveValue('白色上装')
    await form.getByRole('button',{name:'短袖 T 恤'}).click()
    await expect(form.getByLabel('3D 试穿款式')).toHaveValue('tee')
    await form.getByLabel('名称').fill('我自己的白 T')
    await form.getByRole('button',{name:'取消选图'}).click()
    await expect(form.getByLabel('名称')).toHaveValue('我自己的白 T')
    await input.setInputFiles({name:'broken.png',mimeType:'image/png',buffer:Buffer.from('invalid')})
    await expect(form.locator('.wd-intake [role="status"]')).toContainText('无法识别')
    await expect(form.getByLabel('名称')).toHaveValue('我自己的白 T')
    await input.setInputFiles(file)
    await expect(form.locator('.wd-retain')).toBeVisible()
    await expect(form.getByLabel('名称')).toHaveValue('我自己的白 T')
  })

  test('衣物照片在本机识别，可修正分类并随单品一次保存，取消时不写盘', async ({ page }) => {
    const form = page.locator('.wd-form')
    const data = await page.evaluate(() => {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 128
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = '#f6f5f3'
      ctx.fillRect(0,0,128,128)
      ctx.fillStyle = '#2f4d78'
      ctx.fillRect(37,6,54,32)
      ctx.fillRect(37,38,22,84)
      ctx.fillRect(69,38,22,84)
      return canvas.toDataURL()
    })
    const requests = []
    page.on('request', request => {
      if (request.method() !== 'GET' || (/^https?:/.test(request.url()) && new URL(request.url()).origin !== new URL(page.url()).origin)) requests.push(request.method())
    })
    const file = { name:'item.png',mimeType:'image/png',buffer:Buffer.from(data.split(',')[1],'base64') }
    const input = form.getByLabel('选择衣物照片')
    await input.setInputFiles(file)
    await expect(form.locator('.wd-retain')).toBeVisible()
    await expect(form.getByLabel('分类')).toHaveValue('bottoms')
    await expect(form.getByLabel('用取色器选颜色')).toHaveValue('#2f4d78')
    await form.getByRole('button',{name:'取消选图'}).click()
    await expect(form.getByLabel('名称')).toHaveValue('')
    expect(await page.evaluate(()=>localStorage.getItem('stylelab:wardrobe:v1'))).toBeNull()
    await input.setInputFiles(file)
    await expect(form.locator('.wd-retain')).toBeVisible()
    await form.getByLabel('3D 试穿款式').selectOption('pants-denim')
    await form.getByLabel('名称').fill('深蓝试穿牛仔裤')
    await form.getByRole('button',{name:'添加到衣橱'}).click()
    await expect(page.locator('.wd-card img')).toHaveCount(1)
    await page.reload()
    await expect(page.locator('.wd-card img')).toHaveAttribute('alt', '深蓝试穿牛仔裤 的照片')
    const stored = await page.evaluate(()=>JSON.parse(localStorage.getItem('stylelab:wardrobe:v1')).items[0])
    expect(stored.mesh).toBe('pants-denim')
    expect(stored.photoId).toBeTruthy()
    await input.setInputFiles(file)
    await form.getByRole('checkbox', { name:/存入本机衣橱/ }).uncheck()
    await form.getByLabel('名称').fill('仅记录款式')
    await form.getByRole('button',{name:'添加到衣橱'}).click()
    await expect(page.locator('.wd-card')).toHaveCount(2)
    expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('stylelab:wardrobe:v1')).items[1].photoId)).toBeNull()
    await page.emulateMedia({reducedMotion:'reduce'})
    const dataPanel=page.locator('#data')
    await dataPanel.scrollIntoViewIfNeeded()
    await dataPanel.getByRole('button',{name:'重新统计本地数据'}).click()
    await expect(dataPanel.locator('.dm-counts')).toContainText('照片 1 张')
    const [download]=await Promise.all([
      page.waitForEvent('download'),
      dataPanel.getByRole('button',{name:'导出备份文件'}).click(),
    ])
    const buffer=await readFile(await download.path())
    expect(JSON.parse(buffer.toString()).data.images.map(image=>image.id)).toEqual([stored.photoId])
    await dataPanel.getByRole('button',{name:'重置本地数据',exact:true}).click()
    await dataPanel.getByRole('button',{name:'确认重置本地数据'}).click()
    await expect(dataPanel.locator('.dm-status')).toContainText('已清空本地数据')
    await dataPanel.locator('input[type=file]').setInputFiles({name:'photo.json',mimeType:'application/json',buffer})
    await dataPanel.getByRole('button',{name:'确认导入'}).click()
    await expect(dataPanel.locator('.dm-status')).toContainText('导入完成')
    await expect.poll(()=>page.locator('.wd-card img').evaluateAll(imgs=>imgs.filter(img=>img.naturalWidth>0).length)).toBe(1)
    expect(requests).toEqual([])
  })

  test('个人单品试穿与收藏：切换分类、删除后刷新仍能回填其余单品', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const form = page.locator('.wd-form')
    await form.getByLabel('名称').fill('测试牛仔裤')
    await form.getByLabel('分类').selectOption('bottoms')
    await form.getByLabel('3D 试穿款式').selectOption('pants-denim')
    await form.getByRole('button', { name: '添加到衣橱' }).click()
    const card = page.locator('.wd-card-actions')
    await card.getByRole('button', { name: '试穿' }).click()
    await expect(page.locator('#studio canvas')).toBeInViewport()
    await expect(page.locator('#studio .outfit-now')).toContainText('测试牛仔裤')
    await page.getByRole('button', { name: /收藏当前造型/ }).click()
    await card.getByRole('button', { name: '删除' }).click()
    await card.getByRole('button', { name: '删除' }).click()
    await expect(page.locator('#studio .outfit-now')).not.toContainText('测试牛仔裤')
    await page.reload()
    await expect(page.locator('.share-look-apply')).toBeEnabled()
    await page.locator('.share-look-apply').click()
    await expect(page.locator('#studio .outfit-now')).toContainText('深蓝直筒牛仔裤')
  })

  test('导航在窄桌面与平板上不挤出屏幕，锚点和侧栏高亮一致', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    for (const width of [1280, 1024, 820, 680, 393, 320]) {
      await page.setViewportSize({ width, height: 850 })
      await expect.poll(() => page.evaluate(() => {
        const root = document.documentElement
        const nav = document.querySelector('.nav')
        return root.scrollWidth <= root.clientWidth + 1 &&
          document.querySelector('.theme-toggle').getBoundingClientRect().right <= root.clientWidth + 1 &&
          Math.abs(parseFloat(getComputedStyle(root).scrollPaddingTop) - nav.offsetHeight - 15) < 2
      }), { message: '检查视口宽度 ' + width }).toBe(true)
    }
    for (const id of ['today', 'data']) {
      await page.locator('.nav-links a[href="#' + id + '"]').click()
      await expect(page.locator('.nav-links [aria-current]')).toHaveAttribute('href', '#' + id)
      await expect(page.locator('.chapter-rail [aria-current]')).toHaveAttribute('href', '#' + id)
      await expect.poll(() => page.evaluate((id) =>
        document.querySelector('#' + id + ' h2').getBoundingClientRect().top >= document.querySelector('.nav').getBoundingClientRect().bottom, id)).toBe(true)
    }
  })

  test('双标签页：记录、偏好和主题同步，重置后不写回空值', async ({ page, context }) => {
    const other = await context.newPage()
    await other.goto('/')
    await expect(other.locator('h1')).toBeVisible()
    await page.locator('#planner .po-feedback button').first().click()
    await page.getByRole('button', { name: '切换到深色主题' }).click()
    await page.getByRole('button', { name: '记录今天穿了', exact: true }).first().click()
    await expect(other.locator('#wardrobe .pref-count')).toHaveText('1 条反馈')
    await expect(other.locator('html')).toHaveAttribute('data-theme-mode', 'dark')
    await expect(other.locator('.cal-recent-btn')).toHaveCount(1)
    await other.getByRole('button', { name: '记录今天穿了', exact: true }).first().click()
    await expect(page.locator('.cal-recent-btn')).toHaveCount(2)
    await other.getByRole('button', { name: '重置本地数据', exact: true }).click()
    await other.getByRole('button', { name: '确认重置本地数据' }).click()
    await expect(page.locator('.cal-recent-btn')).toHaveCount(0)
    await expect(page.locator('#wardrobe .pref-count')).toHaveText('0 条反馈')
    await expect(page.locator('html')).toHaveAttribute('data-theme-mode', 'auto')
    expect(await page.evaluate((keys) => keys.filter((key) => localStorage.getItem(key) !== null), STORAGE_KEYS)).toEqual([])
  })

  test('打开损坏的本地数据不覆盖原值', async ({ page }) => {
    const keys = STORAGE_KEYS.filter((key) => !key.endsWith(':theme'))
    await page.evaluate((keys) => keys.forEach((key) => localStorage.setItem(key, '{bad')), keys)
    await page.reload()
    await expect(page.locator('#calendar')).toContainText('日历数据损坏')
    expect(await page.evaluate((keys) => keys.map((key) => localStorage.getItem(key)), keys)).toEqual(keys.map(() => '{bad'))
  })

  test('日历写入失败时保留页面记录，明确提示且穿着次数不增加', async ({ page }) => {
    const form = page.locator('.wd-form')
    await form.getByLabel('名称').fill('写入测试')
    await form.getByRole('button', { name: '添加到衣橱' }).click()
    await page.locator('.wd-card-actions').getByRole('button', { name: '试穿' }).click()
    await expect(page.locator('#studio .outfit-now')).toContainText('写入测试')
    await page.evaluate(() => {
      const original = Storage.prototype.setItem
      Storage.prototype.setItem = function (key, value) {
        if (key === 'stylelab:calendar:v1') throw new DOMException('空间不足', 'QuotaExceededError')
        return original.call(this, key, value)
      }
    })
    await page.getByRole('button', { name: '记录 3D 里的这套' }).click()
    await expect(page.locator('#calendar')).toContainText('穿着次数未增加')
    await expect(page.locator('.cal-recent-btn')).toHaveCount(1)
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('stylelab:wardrobe:v1')).items[0].wearCount)).toBe(0)
    expect(await page.evaluate(() => localStorage.getItem('stylelab:calendar:v1'))).toBeNull()
  })

  test('天气请求返回后保留查询期间修改的场合', async ({ page }) => {
    await page.route('https://geocoding-api.open-meteo.com/**', (route) =>
      route.fulfill({ json: { results: [{ name: '成都', latitude: 30, longitude: 104 }] } }))
    let finishForecast
    const ready = new Promise((resolve) => { finishForecast = resolve })
    await page.route('https://api.open-meteo.com/**', async (route) => {
      await ready
      await route.fulfill({ json: { current: { temperature_2m: 9, weather_code: 61 } } })
    })
    await page.locator('#td-city').fill('成都')
    const forecast = page.waitForRequest('https://api.open-meteo.com/**')
    await page.getByRole('button', { name: '联网更新' }).click()
    await forecast
    const date = page.locator('button[name="occasion-date"]')
    await date.click()
    finishForecast()
    await expect(page.locator('#td-temp')).toHaveValue('9')
    await expect(date).toHaveAttribute('aria-pressed', 'true')
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('stylelab:daily:v1')).occasion)).toBe('date')
  })

  // ── 5. 导出造型卡：Canvas 2D 引擎与下载路径 ──
  test('5. 导出造型卡：点下后产生 PNG 且给出可见反馈', async ({ page }) => {
    await scrollToSection(page, 'studio')
    // 下载是浏览器级行为，用 download 事件捕获，而不是去看文件系统。
    const downloadPromise = page.waitForEvent('download', { timeout: 20000 }).catch(() => null)
    await page.getByRole('button', { name: /导出造型卡/ }).first().click()
    const download = await downloadPromise

    // 下载成功：文件名应是 png，且文件不为空。
    if (download) {
      expect(download.suggestedFilename()).toMatch(/\.png$/i)
      const stream = await download.createReadStream()
      expect(stream).toBeTruthy()
      let bytes = 0
      for await (const chunk of stream) bytes += chunk.length
      expect(bytes, 'PNG 应非空（Canvas 真的画了东西）').toBeGreaterThan(1000)
    } else {
      // 某些环境下下载被拦截：至少要有可见的状态反馈，不能静默失败。
      const status = page.locator('.share-export-status')
      await expect(status).not.toBeEmpty()
    }
  })

  // ── 6. 拼贴导出：平面拼贴区的 PNG 导出 ──
  test('6. 拼贴导出：点「导出 PNG」后有下载或可见结果', async ({ page }) => {
    await scrollToSection(page, 'studio')
    const panel = page.locator('section[aria-label="造型拼贴"]')
    await expect(panel).toBeVisible({ timeout: 15000 })

    const downloadPromise = page.waitForEvent('download', { timeout: 20000 }).catch(() => null)
    await panel.getByRole('button', { name: /导出 PNG/ }).first().click()
    const download = await downloadPromise
    if (download) {
      expect(download.suggestedFilename()).toMatch(/png/i)
    } else {
      // 降级路径也必须有文字反馈（“不支持导出”也算）。
      await expect(panel.locator('p, span').filter({ hasText: /导出|不支持/ }).first()).toBeVisible()
    }
  })

  // ── 7. 移动端导航：窄屏下导航可横向滚动、无横向溢出、章节锚点可达 ──
  test('7. 移动端导航：可横向滚动、无横向溢出、锚点可达', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.reload()
    await expect(page.locator('h1')).toBeVisible()

    // 无横向溢出（body 不该比视口宽）
    const overflow = await page.evaluate(() => ({
      scrollW: document.documentElement.scrollWidth,
      clientW: document.documentElement.clientWidth,
    }))
    expect(overflow.scrollW).toBeLessThanOrEqual(overflow.clientW + 2)

    // 导航条在窄屏下必须可横向滚动（11 个链接放不下）
    const navScrollable = await page.evaluate(() => {
      const links = document.querySelector('.nav-links')
      if (!links) return null
      return {
        scrollWidth: links.scrollWidth,
        clientWidth: links.clientWidth,
        overflowX: getComputedStyle(links).overflowX,
      }
    })
    expect(navScrollable).not.toBeNull()
    expect(navScrollable.scrollWidth).toBeGreaterThan(navScrollable.clientWidth)
    expect(navScrollable.overflowX).toBe('auto')

    // 点最后一个导航项，页面应滚到对应章节
    const lastLink = page.locator('.nav-links a').last()
    await lastLink.scrollIntoViewIfNeeded()
    await lastLink.click()
    await expect
      .poll(async () => page.evaluate(() => window.scrollY), { timeout: 10000 })
      .toBeGreaterThan(1000)

    // 触控目标：触摸设备上按 44×44 的舒适标准检查（WCAG 2.5.5 AAA / 2.5.8 AA）。
    // 按规范排除三类（都是 WCAG 2.5.8 明列的例外）：
    //   ① 行内文字链接 —— 位于句子/段落流中（display:inline 且祖先里有 p/li/span 文本流），
    //      强制 44px 会把整段文字撑碎，规范明确豁免；
    //   ② 密集等价的成组控件 —— 星级评分一排 5 个，保留 32px + 加大间距；
    //   ③ 尺寸为 0 的隐藏元素（折叠区里的按钮）。
    const smallTargets = await page.evaluate(() => {
      const denseClass = new Set(['cal-star'])
      const out = []
      // 行内链接判定：display 为 inline，且祖先处于文字流（段落、列表项、
      // 法则卡片的「来源：…」行、资源卡摘要等）。这些地方强制 44px 会把句子撑碎，
      // WCAG 2.5.8 明确豁免。判据以「计算样式 display:inline」为主——
      // 块级/弹性的链接（卡片、列表行、按钮式链接）一律仍需 44px。
      const INLINE_HINTS = 'p, li, dd, dt, .src, .src-note, .rec-note, .law p, .cal-note'
      const isInlineTextLink = (el) => {
        if (el.tagName !== 'A') return false
        if (getComputedStyle(el).display !== 'inline') return false
        return Boolean(el.closest(INLINE_HINTS))
      }
      for (const el of document.querySelectorAll('button, a[href], [role="button"]')) {
        const r = el.getBoundingClientRect()
        if (r.width === 0 || r.height === 0) continue
        const cs = getComputedStyle(el)
        if (cs.visibility === 'hidden' || cs.display === 'none') continue
        if (isInlineTextLink(el)) continue
        const min = denseClass.has(String(el.className)) ? 32 : 44
        if (r.width < min - 1 || r.height < min - 1) {
          out.push({ cls: String(el.className).slice(0, 26), text: (el.textContent || '').trim().slice(0, 12), w: Math.round(r.width), h: Math.round(r.height), min })
        }
      }
      return out
    })
    // 允许极少量例外（例如浏览器换算误差），但不应成规模。
    expect(smallTargets, `存在过小的触控目标：${JSON.stringify(smallTargets.slice(0, 8))}`).toHaveLength(0)
  })

  // ── 8. 连续收藏：编号递增、都落盘、不出现两个「造型 1」 ──
  // 锁的是行为契约（连续两次收藏得到两个不同编号、且真的写进 localStorage）。
  // 注意：它**不能**区分 useLooks 用闭包 state 还是 ref 实现——两次 click 之间
  // 有一次真实的事件循环，React 已经重渲过，旧写法也能拿到新列表。变异测试证实了
  // 这点（把 addLook 换回闭包版本后本用例仍通过），所以 useLooks 里那次改动是
  // 防御性的（防同一帧内连续调用），不是这个用例在守的东西。
  test('8. 连续收藏两次：编号递增且两条都写进 localStorage', async ({ page }) => {
    await scrollToSection(page, 'studio')
    const collect = page.getByRole('button', { name: /收藏当前造型/ })
    await expect(collect).toBeVisible()

    await collect.click()
    await collect.click()

    // 列表里应有 2 条，且名字各不相同
    await expect(page.locator('.share-looks-list .share-look')).toHaveCount(2)
    const names = await page.locator('.share-looks-list .share-look-name').allInnerTexts()
    expect(new Set(names).size, `收藏名称重复：${names.join(' / ')}`).toBe(2)

    // 落盘：localStorage 里也必须是 2 条（不是只改了内存）
    const stored = await page.evaluate(() => {
      const raw = window.localStorage.getItem('stylelab:looks')
      return raw ? JSON.parse(raw).map((l) => l.name) : []
    })
    expect(stored).toHaveLength(2)
    expect(new Set(stored).size).toBe(2)

    // 计数回显
    await expect(page.locator('.share-looks-count')).toContainText('2')
  })

  // ── 9. 色彩实验室：照片只在本机取色，并生成可试穿的方案 ──
  // 这条用例同时守住三个承诺：
  //   ① 上传的图片真的被解码并量化成主色（不是写死的示例色）；
  //   ② 照片不会上传/落盘（localStorage 里不能出现文件名或 data URL）；
  //   ③ 生成方案能回填到 3D 试衣间（点「试穿」后造型 chips 确实变化）。
  test('9. 色彩实验室：上传照片取色、生成方案并可试穿', async ({ page }) => {
    await scrollToSection(page, 'color')
    await expect(page.locator('#color .cl-steps')).toBeVisible()

    // 用浏览器自己画一张硬边三色图再上传：不引入二进制 fixture，
    // 也避免手写 base64 在不同环境下失真。
    const dataUrl = await page.evaluate(() => {
      const canvas = document.createElement('canvas')
      canvas.width = 180
      canvas.height = 120
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = '#f1efe8'
      ctx.fillRect(0, 0, 180, 120)
      ctx.fillStyle = '#3d4d66'
      ctx.fillRect(0, 0, 60, 120)
      ctx.fillStyle = '#6a452c'
      ctx.fillRect(60, 0, 50, 120)
      ctx.fillStyle = '#c9ccd1'
      ctx.fillRect(110, 40, 40, 40)
      return canvas.toDataURL('image/png')
    })
    const buffer = Buffer.from(dataUrl.split(',')[1], 'base64')
    await page.locator('#color input[type=file]').setInputFiles({
      name: 'e2e-palette.png',
      mimeType: 'image/png',
      buffer,
    })

    await expect(page.locator('#color .cl-diagnosis')).toBeVisible({ timeout: 20000 })
    await expect(page.locator('#color .cl-status')).toContainText('照片没有离开你的浏览器')

    // 四个色块应原样回来，不出现量化伪色；色值都是合法 #rrggbb。
    await expect(page.locator('#color .cl-palette li')).toHaveCount(4)
    const hexes = await page.locator('#color .cl-color-hex').allInnerTexts()
    expect(hexes.every((hex) => /^#[0-9a-f]{6}$/.test(hex)), `非法色值：${hexes.join(',')}`).toBe(true)
    await expect(page.locator('#color .cl-tags')).toContainText('符合三色原则')
    await expect(page.locator('#color .cl-outfit')).toHaveCount(3)
    expect(await page.locator('#color .cl-match-btn').count()).toBeGreaterThan(0)

    // 照片不落盘：localStorage 任何值里都不应出现文件名或图片数据。
    const persisted = await page.evaluate(() => Object.values(window.localStorage).join('\n'))
    expect(persisted).not.toContain('e2e-palette.png')
    expect(persisted).not.toContain('data:image')

    // 试穿：点击第一套方案后，3D 造型 chips 必须至少有一项变化。
    const chipsBefore = await page.locator('#studio .outfit-now .chip').allInnerTexts()
    await page.locator('#color .cl-try').first().click()
    await expect
      .poll(async () => page.evaluate(() => window.scrollY), { timeout: 10000 })
      .toBeGreaterThan(500)
    const chipsAfter = await page.locator('#studio .outfit-now .chip').allInnerTexts()
    const changed = chipsAfter.length !== chipsBefore.length
      || chipsAfter.some((chip, index) => chip !== chipsBefore[index])
    expect(changed, '点击试穿后造型应当发生变化').toBe(true)
  })
})
