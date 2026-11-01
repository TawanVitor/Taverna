import { App } from '@capacitor/app'
import { Browser } from '@capacitor/browser'
import { useEffect, useState } from 'react'

const VERSION_URL = `${import.meta.env.BASE_URL}version.json`

function isVersionManifest(value) {
  if (!value || typeof value !== 'object') return false

  const { latest, minimo, versionName, apkUrl } = value
  if (
    !Number.isSafeInteger(latest) ||
    !Number.isSafeInteger(minimo) ||
    latest < minimo ||
    minimo < 1 ||
    typeof versionName !== 'string' ||
    !versionName.trim() ||
    typeof apkUrl !== 'string'
  ) {
    return false
  }

  try {
    return new URL(apkUrl).protocol === 'https:'
  } catch {
    return false
  }
}

function NativeVersionCheck() {
  const [update, setUpdate] = useState(null)
  const [dismissed, setDismissed] = useState(false)

  useEffect(() => {
    let active = true

    async function checkForUpdate() {
      try {
        const response = await fetch(`${VERSION_URL}?_=${Date.now()}`, {
          cache: 'no-store',
        })
        if (!response.ok) {
          throw new Error(`Version check failed with HTTP ${response.status}`)
        }

        const manifest = await response.json()
        if (!isVersionManifest(manifest)) {
          throw new Error('The version manifest has an invalid format')
        }

        const appInfo = await App.getInfo()
        const installedBuild = Number(appInfo.build)
        if (!Number.isSafeInteger(installedBuild) || installedBuild < 1) {
          throw new Error('The installed app build is invalid')
        }

        if (!active || installedBuild >= manifest.latest) return

        setUpdate({
          required: installedBuild < manifest.minimo,
          versionName: manifest.versionName,
          apkUrl: manifest.apkUrl,
        })
      } catch (error) {
        console.warn('Unable to check for a Cosmos app update.', error)
      }
    }

    checkForUpdate()
    return () => {
      active = false
    }
  }, [])

  if (!update || (!update.required && dismissed)) return null

  function openDownload() {
    Browser.open({ url: update.apkUrl }).catch((error) => {
      console.warn('Unable to open the Cosmos APK download.', error)
    })
  }

  if (update.required) {
    return (
      <div className="native-version-blocker" role="alertdialog" aria-modal="true" aria-labelledby="native-version-title">
        <section>
          <h1 id="native-version-title">Atualização obrigatória</h1>
          <p>Esta versão do Cosmos não é mais compatível. Baixe a versão {update.versionName} para continuar.</p>
          <button className="btn btn-primary" type="button" onClick={openDownload}>
            Baixar atualização
          </button>
        </section>
      </div>
    )
  }

  return (
    <aside className="native-version-banner" role="status">
      <span>Nova versão do app disponível</span>
      <button className="btn btn-primary" type="button" onClick={openDownload}>
        Baixar
      </button>
      <button
        className="native-version-dismiss"
        type="button"
        aria-label="Dispensar aviso de atualização"
        onClick={() => setDismissed(true)}
      >
        ×
      </button>
    </aside>
  )
}

export default NativeVersionCheck
