// 检测最终落点。部分站点的登录页和访问限制页仍返回 HTTP 200。
export function classifyLink(status, finalUrl) {
  if (status === 404 || status === 410) return 'invalid'
  if ([401, 403, 429, 451].includes(status)) return 'restricted'
  if (status < 200 || status >= 400) return 'error'
  const { pathname, searchParams } = new URL(finalUrl)
  if (/\/(login|signin|passport)(\/|$)/i.test(pathname)) return 'restricted'
  if (/^\/404\/?$/.test(pathname)) {
    // 小红书的临时不可用页还携带验证信息，保留入口，避免误判为永久下架。
    return searchParams.has('verifyMsg') ? 'restricted' : 'invalid'
  }
  return 'verified'
}
