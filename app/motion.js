// Плавность. Содержимое меняется одним переходом, поэтому ничего не прыгает.
// Где браузер не умеет переходы или в системе включено «меньше движения», смена мгновенная.
const TOAST_MS = 20_000

export function transition(update) {
  const isCalm = document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches
  if (isCalm || !document.startViewTransition) {
    update()
    return Promise.resolve()
  }
  const { ready, updateCallbackDone } = document.startViewTransition(update)
  ready.catch(() => {}) // новый переход прервал этот: содержимое всё равно обновлено
  return updateCallbackDone
}

// Ждём, пока окно растворится: иначе переход страницы под ним начнётся рывком.
export async function closeDialog(dialog) {
  dialog.close()
  await Promise.allSettled(dialog.getAnimations().map((animation) => animation.finished))
}

// Сообщение поверх страницы. Живёт 20 секунд, под курсором и в фокусе ждёт. Длинное (isSticky) закрывает человек.
export function createToaster(area) {
  let timer
  let isSticky = false

  function hide() {
    clearTimeout(timer)
    const toast = area.firstElementChild
    if (!toast) return
    toast.classList.add('is-leaving')
    Promise.allSettled(toast.getAnimations().map((animation) => animation.finished)).then(() => toast.remove())
  }
  function wait() {
    clearTimeout(timer)
    if (!isSticky) timer = setTimeout(hide, TOAST_MS)
  }
  function show(html, options = {}) {
    isSticky = Boolean(options.isSticky)
    area.innerHTML = html
    wait()
  }

  for (const name of ['pointerenter', 'focusin']) area.addEventListener(name, () => clearTimeout(timer))
  for (const name of ['pointerleave', 'focusout']) area.addEventListener(name, wait)
  return { show, hide }
}
