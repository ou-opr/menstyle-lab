(() => {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')
  g.fillStyle = '#f6f5f3'
  g.fillRect(0, 0, 128, 128)
  g.fillStyle = '#2f4d78'
  g.fillRect(37, 6, 54, 32)
  g.fillRect(37, 38, 22, 84)
  g.fillRect(69, 38, 22, 84)
  c.toBlob(blob => {
    const input = document.querySelector('.wd-intake input[type=file]')
    const data = new DataTransfer()
    data.items.add(new File([blob], 'trousers.png', { type: blob.type }))
    input.files = data.files
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
})()
