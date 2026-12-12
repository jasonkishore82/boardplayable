import { lazy, Suspense, type ComponentType } from 'react'
import { PreviewBoundary } from './PreviewBoundary'

// Previews for the 3D assets in library.ts, keyed by asset id: `card` is the small, self-turning view on the library
// card, `studio` the full preview opened by clicking it. All lazy, so three.js loads only when a model is on screen.

const ModelPreview = lazy(() => import('./ModelPreview'))
const LowPolySea = lazy(() => import('./LowPolySea').then((m) => ({ default: m.LowPolySea })))
const SeaStudio = lazy(() => import('./SeaStudio'))
const FighterJet = lazy(() => import('./FighterJet').then((m) => ({ default: m.FighterJet })))
const JetStudio = lazy(() => import('./JetStudio'))
const StrikeJet = lazy(() => import('./StrikeJet').then((m) => ({ default: m.StrikeJet })))
const StrikeJetStudio = lazy(() => import('./StrikeJetStudio'))
const ProjectileFlyby = lazy(() => import('./Projectile').then((m) => ({ default: m.ProjectileFlyby })))
const ProjectileStudio = lazy(() => import('./ProjectileStudio'))
const SeaScene = lazy(() => import('./SeaScene').then((m) => ({ default: m.SeaScene })))
const SeaSceneStudio = lazy(() => import('./SeaSceneStudio'))
const EnemyCraft = lazy(() => import('./EnemyCraft').then((m) => ({ default: m.EnemyCraft })))
const EnemyStudio = lazy(() => import('./EnemyStudio'))
const Explosion = lazy(() => import('./Explosion').then((m) => ({ default: m.Explosion })))
const ExplosionStudio = lazy(() => import('./ExplosionStudio'))

const PREVIEWS: Record<string, { card: ComponentType; studio: ComponentType }> = {
  'model-low-poly-sea': {
    card: () => (
      <ModelPreview distance={34}>
        <LowPolySea />
      </ModelPreview>
    ),
    studio: SeaStudio,
  },
  'model-fighter-jet': {
    card: () => (
      <ModelPreview distance={11}>
        <FighterJet bank />
      </ModelPreview>
    ),
    studio: JetStudio,
  },
  'model-strike-jet': {
    card: () => (
      <ModelPreview distance={13}>
        <StrikeJet bank autoFire={2.5} />
      </ModelPreview>
    ),
    studio: StrikeJetStudio,
  },
  'model-projectiles': {
    card: () => (
      <ModelPreview distance={12}>
        <ProjectileFlyby />
      </ModelPreview>
    ),
    studio: ProjectileStudio,
  },
  'model-sea-scene': {
    card: () => (
      <ModelPreview distance={90} height={0.3} targetY={14}>
        <SeaScene seaDetail={48} />
      </ModelPreview>
    ),
    studio: SeaSceneStudio,
  },
  'model-enemy-drone': {
    card: () => (
      <ModelPreview distance={5.5}>
        <EnemyCraft kind="drone" bank />
      </ModelPreview>
    ),
    studio: () => <EnemyStudio kind="drone" />,
  },
  'model-enemy-fighter': {
    card: () => (
      <ModelPreview distance={12}>
        <EnemyCraft kind="fighter" bank />
      </ModelPreview>
    ),
    studio: () => <EnemyStudio kind="fighter" />,
  },
  'model-explosion': {
    card: () => (
      <ModelPreview distance={11}>
        <Explosion />
      </ModelPreview>
    ),
    studio: ExplosionStudio,
  },
}

export const hasModelPreview = (id: string) => id in PREVIEWS

export function ModelPreviewFor({ id, studio = false }: { id: string; studio?: boolean }) {
  const entry = PREVIEWS[id]
  if (!entry) return null
  const View = studio ? entry.studio : entry.card
  return (
    <PreviewBoundary>
      <Suspense fallback={null}>
        <View />
      </Suspense>
    </PreviewBoundary>
  )
}
