import type { Dispatch, SetStateAction } from 'react'
import { useCallback, useEffect, useState } from 'react'
import type { InferenceSettings, StatusOverrides, TsunKitImport } from '../types.ts'
import { loadOverrides, saveOverrides } from '../core/overrides.ts'
import { loadSettings, saveSettings } from '../core/settings.ts'
import { loadTrackedIds, saveTrackedIds } from '../core/tracking.ts'
import {
  clearTsunKitImport,
  loadTsunKitImport,
  saveTsunKitImport,
} from '../core/tsunkit.ts'

export interface PluginStorage {
  overrides: StatusOverrides
  setOverrides: Dispatch<SetStateAction<StatusOverrides>>
  settings: InferenceSettings
  setSettings: Dispatch<SetStateAction<InferenceSettings>>
  trackedIds: string[]
  setTrackedIds: Dispatch<SetStateAction<string[]>>
  tsunkit: TsunKitImport | null
  /** Persists an import and returns false when the browser storage write fails. */
  importTsunKit: (data: TsunKitImport) => boolean
  clearTsunKit: () => void
}

/**
 * Everything this plugin keeps on the local machine: manual status overrides,
 * inference settings, tracked quests and the optional TsunKit import. Each
 * value is read once on mount and written back whenever it changes, so the
 * storage keys stay an implementation detail of the core modules.
 */
export function usePluginStorage(): PluginStorage {
  const [overrides, setOverrides] = useState<StatusOverrides>(() => loadOverrides())
  const [settings, setSettings] = useState<InferenceSettings>(() => loadSettings())
  const [trackedIds, setTrackedIds] = useState<string[]>(() => loadTrackedIds())
  const [tsunkit, setTsunKit] = useState<TsunKitImport | null>(() => loadTsunKitImport())

  useEffect(() => {
    saveOverrides(overrides)
  }, [overrides])
  useEffect(() => {
    saveSettings(settings)
  }, [settings])
  useEffect(() => {
    saveTrackedIds(trackedIds)
  }, [trackedIds])

  const importTsunKit = useCallback((data: TsunKitImport): boolean => {
    if (!saveTsunKitImport(data)) return false
    setTsunKit(data)
    return true
  }, [])

  const clearTsunKit = useCallback(() => {
    clearTsunKitImport()
    setTsunKit(null)
  }, [])

  return {
    overrides,
    setOverrides,
    settings,
    setSettings,
    trackedIds,
    setTrackedIds,
    tsunkit,
    importTsunKit,
    clearTsunKit,
  }
}
