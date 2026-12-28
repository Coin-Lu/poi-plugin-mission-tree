export type QuestStatus = 'completed' | 'unlocked' | 'active' | 'locked' | 'unknown'

export type ChainMode = 'upstream' | 'downstream' | 'both'

export type Frequency = 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'yearly' | 'single' | 'other'

export type QuestCategory =
  | 'composition'
  | 'sortie'
  | 'exercise'
  | 'expedition'
  | 'supply'
  | 'arsenal'
  | 'modernization'
  | 'unknown'

export type QuestSource = 'kcwiki' | 'kcanotify' | 'live'

export type EdgeSource = 'data'

export type TsunKitRewardCategory =
  | 'inventory'
  | 'equipment'
  | 'ship'
  | 'furniture'
  | 'feature'
  | 'senka'
  | 'unknown'

export interface TsunKitRewardItem {
  category: TsunKitRewardCategory
  id?: number
  name: string
  nameEn?: string
  amount?: number
  stars?: number | 'max'
  bonus?: string
  note?: string
}

export interface TsunKitRewardChoice {
  kind: 'choice'
  items: TsunKitRewardItem[]
}

export interface TsunKitRewardGrant {
  kind: 'grant'
  item: TsunKitRewardItem
}

export type TsunKitRewardEntry = TsunKitRewardGrant | TsunKitRewardChoice

export interface TsunKitRewards {
  resources?: [number, number, number, number]
  other?: TsunKitRewardEntry[]
}

export interface TsunKitQuest {
  prereqs: string[]
  rewards?: TsunKitRewards
}

export interface EquipmentTypeInfo {
  /** Raw game equipment type (`api_type[2]`). */
  type: number
  /** Game equipment icon id (`api_type[3]`). */
  icon: number
  /** Simplified Chinese equipment name from kcanotify translations. */
  name?: string
  /** English equipment name from kcanotify translations. */
  nameEn?: string
}

export interface UseItemInfo {
  /** Simplified Chinese useitem name from kcanotify translations. */
  name?: string
  /** English useitem name from kcanotify translations. */
  nameEn?: string
}

export interface TsunKitImport {
  schemaVersion: 1
  modified: string | null
  importedAt: number
  fileName: string
  total: number
  quests: Record<string, TsunKitQuest>
}

export interface QuestNodeData {
  id: string
  gameId: number
  wikiId: string
  title: string
  description: string
  memo?: string
  rewards?: string
  /** Structured rewards bundled from the configured kcQuests data source. */
  rewardDetails?: TsunKitRewards
  frequency: Frequency
  /** Reset month (1-12) for yearly quests when known. */
  resetMonth?: number
  category: QuestCategory
  prerequisites: string[]
  source: QuestSource
  confidence: 'high' | 'medium' | 'low'
  unresolvedPrerequisites?: string[]
  dataWarning?: string
}

export interface QuestDataMeta {
  schemaVersion: number
  generatedAt: string
  dataVersions?: Record<string, string>
  dataSources?: Record<string, string>
  counts?: Record<string, number>
  frequencies?: Record<string, number>
  categories?: Record<string, number>
  sources?: Record<string, number>
  roots?: string[]
  leaves?: string[]
  cycles?: string[][]
  warnings?: GraphWarning[]
  unresolved?: Array<{ questId: string; codes: string[] }>
}

export interface RawQuestData {
  schemaVersion: number
  generatedAt: string
  dataVersions?: Record<string, string>
  nodes: QuestNodeData[]
  meta?: QuestDataMeta
}

export interface QuestDataset {
  nodes: Map<string, QuestNodeData>
  quests: QuestNodeData[]
  meta: QuestDataMeta
  byteLength: number
}

export interface GraphEdge {
  from: string
  to: string
  source: EdgeSource
}

export interface GraphWarning {
  type: string
  message: string
  questIds?: string[]
}

export interface QuestGraph {
  nodes: Map<string, QuestNodeData>
  edges: GraphEdge[]
  pre: Map<string, string[]>
  post: Map<string, string[]>
  cycles: string[][]
  warnings: GraphWarning[]
  signature: string
}

export interface ManualStatusMark {
  status: QuestStatus
  /** When the user set the mark. Older saves are stamped while loading. */
  at: number | null
}

export interface StatusOverrides {
  statuses: Record<string, ManualStatusMark>
}

export type ObservedSource = 'claimed' | 'questlist' | 'disappeared' | 'manual' | 'inferred'

export interface ObservedCompletion {
  at: number
  period: string
  source: ObservedSource
  resetMonth?: number
}

export type ObservedLog = Record<string, ObservedCompletion>

export type QuestLogEventKind = 'appeared' | 'completed' | 'disappeared'

export type QuestLogEventSource =
  | 'questlist'
  | 'claimed'
  | 'manual'
  | 'list-absent'
  | 'inferred'

export interface QuestLogEvent {
  /** Stable id used for rendering and de-duplicating stored records. */
  id: string
  questId: string
  kind: QuestLogEventKind
  at: number
  source: QuestLogEventSource
  /** Original quest title preserved so logs remain readable if static data later removes the quest. */
  title?: string
}

export interface QuestListEntry {
  state: 1 | 2 | 3
  progress: number
  updatedAt: number
  title?: string
  detail?: string
  category?: number
  type?: number
  resetMonth?: number
}

export interface QuestSnapshot {
  tabId: number | null
  at: number | null
  quests: Record<string, QuestListEntry>
  responseIds: string[]
  execCount: number | null
  total: number | null
  /**
   * True only when this snapshot covers the whole "all quests" tab, i.e. every
   * quest the game would show is present. Absence of a quest is meaningful
   * (it means the game is not offering it) only in that case.
   */
  listComplete: boolean
  /**
   * Quests whose reward was claimed after this list was generated, mapped to
   * the claim time. The claim proves the quest itself is complete, but this
   * list predates it and therefore says nothing about the successors the claim
   * just unlocked; they stay unproven until a newer complete list arrives.
   * Dropped when a new complete list replaces the snapshot.
   */
  clearedAt?: Record<string, number>
}

export interface PoiActiveQuest {
  detail?: {
    api_state?: number
    api_progress_flag?: number
    api_label_type?: number
  }
  time?: number
}

export interface StatusInfo {
  status: QuestStatus
  evidence: StatusEvidence
  reason: string
  inferred: boolean
  rewardPending?: boolean
  /**
   * Period key in which the completion evidence lies. 'permanent' marks a
   * single quest, which never resets. A periodic quest only counts as
   * completed while this matches the key of the current period.
   */
  clearedPeriod?: string
  /** True when the quest was cleared at some point, even outside this period. */
  clearedEver?: boolean
  /** Runtime or static reset month (1-12) for yearly quests when known. */
  resetMonth?: number
}

export type StatusEvidence = 'direct' | 'manual' | 'observed' | 'inferred' | 'assumed' | 'unknown'

/** A manual status mark. Plain statuses are accepted for older callers. */
export type ManualStatusInput = QuestStatus | { status: QuestStatus; at?: number | null }

/** Opt-in inference switches; all of them are off unless the user enables them. */
export interface InferenceSettings {
  /**
   * Treat a quest that is missing from a complete all-quests list as completed
   * when its prerequisites are satisfied. Needed for periodic quests and for
   * quests without known prerequisites, where absence is the only evidence.
   *
   * `null` follows the recommendation for the current admiral level; a boolean
   * records an explicit user choice.
   */
  assumeAbsentCompleted: boolean | null
}

export interface StatusContext {
  snapshot?: QuestSnapshot | null
  observed?: ObservedLog
  manual?: Record<string, ManualStatusInput>
  settings?: Partial<InferenceSettings>
  now?: number
}

export interface StatusSummary {
  completed: number
  unlocked: number
  active: number
  locked: number
  unknown: number
}

export type FilterScope =
  | { kind: 'all' }
  | { kind: 'tracking' }
  | {
      kind: 'chain'
      targetId: string
      /** Include upstream prerequisites in a chain view. */
      pre: boolean
      /** Include downstream successors in a chain view. */
      post: boolean
    }

export interface RewardSelection {
  /** Stable key derived from category and game item id (or normalized name). */
  key: string
  category: TsunKitRewardCategory
  id?: number
  name: string
  equipCategoryId?: number
}

export interface RewardCatalogItem {
  key: string
  category: TsunKitRewardCategory
  id?: number
  name: string
  nameEn?: string
  equipCategoryId?: number
  questIds: string[]
}

export interface RewardCatalogGroup {
  id: string
  label: string
  kind: 'equipmentCategory' | 'rewardCategory'
  items: RewardCatalogItem[]
}

export interface FilterState {
  scope: FilterScope
  search: string
  reward: RewardSelection | null
  statuses: Record<QuestStatus, boolean>
  frequencies: Record<Frequency, boolean>
  categories: Record<QuestCategory, boolean>
  showEdges: boolean
  showIds: boolean
  showMissing: boolean
}

export interface VisibleGraph {
  ids: Set<string>
  edges: GraphEdge[]
  total: number
  hidden: number
}

export interface LayoutNode {
  id: string
  layer: number
  order: number
  x: number
  y: number
  width: number
  height: number
}

/** Axis-aligned bounds of a polyline, precomputed for viewport culling. */
export interface EdgeBounds {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

export interface LayoutEdge {
  from: string
  to: string
  points: Array<[number, number]>
  bounds: EdgeBounds
}

export interface GraphLayout {
  nodes: Map<string, LayoutNode>
  edges: LayoutEdge[]
  layers: string[][]
  width: number
  height: number
  signature: string
}

export interface ViewTransform {
  x: number
  y: number
  scale: number
}
