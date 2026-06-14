import './styles.css'
import addonConfig from '../addon.config.mjs'
import { getAddonSettings, readBooleanSetting } from '@/pulsesync'

let active = true
const seen = new Set<any>()

// Основная функция чистки
function clean(root: ParentNode) {
    if (!active) return

    // Вырезаем плашки
    const alerts = root.querySelectorAll('[data-test-id="RED_ALERT"]')
    alerts.forEach(el => el.remove())

    // Ищем и чистим Shadow DOM у всех элементов
    root.querySelectorAll('*').forEach((el: any) => {
        if (el.shadowRoot) {
            watch(el.shadowRoot)
        }
    })
}

// Вешаем обсервер на корень
function watch(root: any) {
    if (seen.has(root)) return
    seen.add(root)

    clean(root)

    const obs = new MutationObserver(() => {
        if (active) clean(root)
    })

    obs.observe(root, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['data-test-id']
    })
}

// Перехват создания новых Shadow DOM (чтобы ловить закрытые/динамические)
try {
    const orig = Element.prototype.attachShadow
    Element.prototype.attachShadow = function(init) {
        const res = orig.call(this, init)
        try {
            watch(res)
        } catch (e) {}
        return res
    }
} catch (e) {
    console.error('Shadow DOM intercept error:', e)
}

// Старт
const settings = getAddonSettings(addonConfig.name)
const syncSettings = (cfg: any) => {
    const isEnabled = readBooleanSetting(cfg, 'enabled', true)
    if (isEnabled !== active) {
        active = isEnabled
        if (active) clean(document)
    }
}

syncSettings(settings.getCurrent())
settings.onChange(syncSettings)

watch(document)

// Костыль на случай если что-то пропустили при загрузке
setInterval(() => {
    if (active) clean(document)
}, 1000)






