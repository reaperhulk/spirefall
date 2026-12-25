// Shared renderer types. Their own module so the passes can import them
// without reaching back into render.ts and making the graph circular.
import type { AbilityId, CellPos, TowerType } from '../../engine/types'

export interface RenderUiState {
  reviewCell?: CellPos | null
  hoverCell: CellPos | null
  planned?: readonly { type: TowerType; cell: CellPos }[] // last time's layout, still to be built
  markCell?: CellPos | null // the rock being offered for clearing
  cursor?: boolean // the hover cell was steered there by keys or a controller
  selectedTowerId: number | null
  shopSelection: TowerType | null
  abilitySelection: AbilityId | null
  moving?: number | null // the tower being carried to a new cell
  guideCells?: CellPos[] | undefined // first-run help: good places for a first tower
  focusedEnemyId?: number | null // the creature the brief describes
}
