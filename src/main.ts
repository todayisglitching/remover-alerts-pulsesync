import './styles.css'

import addonConfig from '../addon.config.mjs'
import { getAddonSettings, readBooleanSetting } from '@/pulsesync'

// Configuration state
let isEnabled = true

// Keep track of observed roots (Document, ShadowRoots, etc.) to avoid duplicate observers
const observedRoots = new WeakSet<Node & ParentNode>()

/**
 * Searches and removes all elements with data-test-id="RED_ALERT" inside the given root node.
 */
function findAndRemove(root: ParentNode): void {
    if (!isEnabled) return

    const matches = root.querySelectorAll('[data-test-id="RED_ALERT"]')
    if (matches.length > 0) {
        for (let i = 0; i < matches.length; i++) {
            matches[i].remove()
        }
        console.log(`[RedAlertRemover] Removed ${matches.length} element(s) with data-test-id="RED_ALERT"`)
    }
}

/**
 * Recursively scans a root node for any existing open shadow roots and registers them for observation.
 */
function scanAndObserveShadowRoots(root: ParentNode): void {
    const elements = root.querySelectorAll('*')
    for (let i = 0; i < elements.length; i++) {
        const shadow = elements[i].shadowRoot
        if (shadow) {
            observeRoot(shadow)
        }
    }
}

/**
 * Registers a MutationObserver on a root node to dynamically clean up matching elements and detect new shadow roots.
 */
function observeRoot(root: ParentNode & Node): void {
    if (observedRoots.has(root)) return
    observedRoots.add(root)

    // Initial clean in this root
    findAndRemove(root)
    scanAndObserveShadowRoots(root)

    const observer = new MutationObserver(mutations => {
        if (!isEnabled) return

        let shouldClean = false
        for (const mutation of mutations) {
            if (mutation.addedNodes.length > 0) {
                shouldClean = true
            }
            if (mutation.type === 'attributes' && mutation.attributeName === 'data-test-id') {
                shouldClean = true
            }
        }

        if (shouldClean) {
            findAndRemove(root)
            scanAndObserveShadowRoots(root)
        }
    })

    observer.observe(root, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['data-test-id'],
    })
}

/**
 * Monkeypatches Element.prototype.attachShadow to automatically intercept and observe shadow DOMs
 * as soon as they are created (even if they are closed).
 */
function setupShadowDOMIntercept(): void {
    try {
        const originalAttachShadow = Element.prototype.attachShadow
        Element.prototype.attachShadow = function (init): ShadowRoot {
            const shadowRoot = originalAttachShadow.call(this, init)
            try {
                // Observe the new shadow root immediately
                observeRoot(shadowRoot)
            } catch (e) {
                console.error('[RedAlertRemover] Error observing dynamic shadow root:', e)
            }
            return shadowRoot
        }
    } catch (err) {
        console.error('[RedAlertRemover] Failed to monkeypatch attachShadow:', err)
    }
}

/**
 * Main initialization function.
 */
function initRemover(): void {
    // 1. Set up settings listener
    const settingsStore = getAddonSettings(addonConfig.name)
    const updateSettings = (currentSettings: Record<string, unknown>) => {
        const nextEnabled = readBooleanSetting(currentSettings, 'enabled', true)
        if (nextEnabled !== isEnabled) {
            isEnabled = nextEnabled
            if (isEnabled) {
                console.log('[RedAlertRemover] Enabled. Running cleanup...')
                findAndRemove(document)
                scanAndObserveShadowRoots(document)
            } else {
                console.log('[RedAlertRemover] Disabled.')
            }
        }
    }

    // Initialize setting value
    updateSettings(settingsStore.getCurrent())

    // Listen for setting changes
    settingsStore.onChange(nextSettings => {
        updateSettings(nextSettings)
    })

    // 2. Intercept shadow DOM attachments
    setupShadowDOMIntercept()

    // 3. Start observing the main document (works even before DOMContentLoaded)
    observeRoot(document)

    // 4. Fallback interval check to ensure absolutely no elements escape detection (e.g. edge cases, initial load race conditions)
    setInterval(() => {
        if (isEnabled) {
            findAndRemove(document)
            scanAndObserveShadowRoots(document)
        }
    }, 1000)
}

initRemover()




