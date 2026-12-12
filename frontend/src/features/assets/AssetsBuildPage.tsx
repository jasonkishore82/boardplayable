import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { getGame } from '../../games/catalog'
import { ASSETS, ASSET_KINDS, type Asset, type AssetKind } from './library'
import { hasModelPreview, ModelPreviewFor } from './models/previews'
import styles from './AssetsBuildPage.module.css'

// /assets_build: the asset library. Lists everything registered in library.ts, filterable by kind and searchable.
// Clicking a card opens it full size; 3D models open in their studio, with live settings. New assets are added in
// library.ts.

function Preview({ asset, large = false }: { asset: Asset; large?: boolean }) {
  switch (asset.kind) {
    case 'image':
    case 'texture':
    case 'icon':
      return <img src={asset.src} alt={asset.name} loading="lazy" />
    case 'sound':
      return <audio controls src={asset.src} />
    case 'model':
      return hasModelPreview(asset.id) ? (
        <ModelPreviewFor id={asset.id} studio={large} />
      ) : (
        <span className={styles.placeholder}>3D model</span>
      )
  }
}

const gameNames = (asset: Asset) =>
  asset.games.length ? asset.games.map((g) => getGame(g)?.name ?? g).join(', ') : 'Unassigned'

function Viewer({ asset, onClose }: { asset: Asset; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return createPortal(
    <div className={styles.backdrop} onClick={onClose}>
      <div
        className={styles.viewer}
        role="dialog"
        aria-modal="true"
        aria-label={asset.name}
        onClick={(e) => e.stopPropagation()}
      >
        <header className={styles.viewerHead}>
          <div>
            <h2>{asset.name}</h2>
            <p>
              <code>{asset.id}</code> · {ASSET_KINDS.find((k) => k.id === asset.kind)?.label} · {gameNames(asset)}
            </p>
          </div>
          <button className={styles.close} onClick={onClose} aria-label="Close preview">
            ✕
          </button>
        </header>
        <div className={asset.kind === 'model' ? styles.viewerStudio : styles.viewerMedia}>
          <Preview asset={asset} large />
        </div>
      </div>
    </div>,
    document.body,
  )
}

export function AssetsBuildPage() {
  const [kind, setKind] = useState<AssetKind | 'all'>('all')
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<Asset | null>(null)

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return ASSETS.filter(
      (a) =>
        (kind === 'all' || a.kind === kind) &&
        (!q ||
          a.name.toLowerCase().includes(q) ||
          a.id.includes(q) ||
          a.tags?.some((t) => t.includes(q)) ||
          a.games.some((g) => g.includes(q))),
    )
  }, [kind, query])

  const count = (k: AssetKind) => ASSETS.filter((a) => a.kind === k).length

  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <h1>Asset library</h1>
        <p>
          {ASSETS.length} assets for the games. Click one to preview it. To add one, put the file in{' '}
          <code>public/assets/</code> and register it in <code>src/features/assets/library.ts</code>.
        </p>
      </header>

      <div className={styles.toolbar}>
        <input
          type="search"
          placeholder="Search by name, tag or game"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className={styles.chips}>
          <button className={kind === 'all' ? styles.on : undefined} onClick={() => setKind('all')}>
            All · {ASSETS.length}
          </button>
          {ASSET_KINDS.map((k) => (
            <button key={k.id} className={kind === k.id ? styles.on : undefined} onClick={() => setKind(k.id)}>
              {k.label} · {count(k.id)}
            </button>
          ))}
        </div>
      </div>

      {shown.length === 0 ? (
        <p className={styles.empty}>No assets here yet.</p>
      ) : (
        <div className={styles.grid}>
          {shown.map((asset) => (
            <article
              key={asset.id}
              className={styles.card}
              role="button"
              tabIndex={0}
              aria-label={`Preview ${asset.name}`}
              onClick={() => setOpen(asset)}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setOpen(asset))}
            >
              <div className={styles.cover}>
                <Preview asset={asset} />
              </div>
              <div className={styles.body}>
                <h3 className={styles.title}>{asset.name}</h3>
                <code>{asset.id}</code>
                <dl>
                  <dt>Kind</dt>
                  <dd>{ASSET_KINDS.find((k) => k.id === asset.kind)?.label}</dd>
                  <dt>File</dt>
                  <dd>{asset.src}</dd>
                  <dt>Games</dt>
                  <dd>{gameNames(asset)}</dd>
                  {asset.tags?.length ? (
                    <>
                      <dt>Tags</dt>
                      <dd>{asset.tags.join(', ')}</dd>
                    </>
                  ) : null}
                </dl>
                {asset.notes && <p className={styles.notes}>{asset.notes}</p>}
              </div>
            </article>
          ))}
        </div>
      )}

      {open && <Viewer asset={open} onClose={() => setOpen(null)} />}
    </div>
  )
}
