import { CONFIG_SCHEMA_VERSION, DEFAULT_NLP_SUGGESTIONS, type AppConfig } from '../../core/config/schema'
import type { GlobalPreferences, RuleProfile, Workspace } from '../../core/workspace/types'
import { resolveProfileAnalysisSettings, validateProfileAnalysisSettings } from '../../core/analysis/profile-settings'

export interface ProjectedStorageState {
  preferences: GlobalPreferences
  workspace: Workspace
  profile: RuleProfile
  /** Preserved across compose/split round-trips; not derived from storage mode. */
  ipadicLicenseAccepted?: boolean
}

function compatibilityPrivacy(
  workspace: Workspace,
  ipadicLicenseAccepted: boolean
): AppConfig['privacy'] {
  if (workspace.storageMode === 'local-library') {
    return { autoSave: true, privacyMode: false, ipadicLicenseAccepted }
  }
  return { autoSave: false, privacyMode: true, ipadicLicenseAccepted }
}

function storageModeFromConfig(config: AppConfig): 'private-session' | 'local-library' {
  if (config.privacy.privacyMode || !config.privacy.autoSave) return 'private-session'
  return 'local-library'
}

export function composeAppConfig(state: ProjectedStorageState): AppConfig {
  return {
    schemaVersion: CONFIG_SCHEMA_VERSION,
    analysis: resolveProfileAnalysisSettings(state.profile.analysis),
    preset: state.profile.sourcePresetId ?? 'custom',
    rules: structuredClone(state.profile.rules),
    ngWords: structuredClone(state.profile.ngWords),
    terminology: structuredClone(state.profile.terminology),
    citation: structuredClone(state.profile.citation),
    formatter: structuredClone(state.profile.formatter),
    editor: structuredClone(state.preferences.editor),
    privacy: compatibilityPrivacy(state.workspace, state.ipadicLicenseAccepted ?? false),
    // 旧RuleProfileには保存されていないため既定値で補完する
    nlpSuggestions: structuredClone(state.profile.nlpSuggestions ?? DEFAULT_NLP_SUGGESTIONS),
    theme: state.preferences.theme
  }
}

function splitCommon(
  config: AppConfig,
  current: ProjectedStorageState,
  now: number,
  storageMode: Workspace['storageMode'],
  defaultStorageMode: GlobalPreferences['defaultStorageMode']
): ProjectedStorageState {
  return {
    preferences: {
      schemaVersion: current.preferences.schemaVersion,
      theme: config.theme,
      editor: structuredClone(config.editor),
      defaultStorageMode
    },
    workspace: {
      ...structuredClone(current.workspace),
      storageMode,
      updatedAt: now
    },
    profile: {
      id: current.profile.id,
      name: current.profile.name,
      sourcePresetId: config.preset,
      rules: structuredClone(config.rules),
      ngWords: structuredClone(config.ngWords),
      terminology: structuredClone(config.terminology),
      citation: structuredClone(config.citation),
      formatter: structuredClone(config.formatter),
      // V2 analysis metadata is now explicit in AppConfig. Validate before
      // writing Profile records and never treat dictionary references as content.
      analysis: validateProfileAnalysisSettings(config.analysis),
      nlpSuggestions: structuredClone(config.nlpSuggestions),
      customRules: structuredClone(current.profile.customRules),
      createdAt: current.profile.createdAt,
      updatedAt: now
    },
    ipadicLicenseAccepted: config.privacy.ipadicLicenseAccepted
  }
}

/** Legacy migration path: old AppConfig privacy flags represent the user's persisted intent. */
export function splitAppConfigForMigration(
  config: AppConfig,
  current: ProjectedStorageState,
  now: number
): ProjectedStorageState {
  const storageMode = storageModeFromConfig(config)
  return splitCommon(config, current, now, storageMode, storageMode)
}

/**
 * Ordinary config persistence must never change the canonical workspace storage policy.
 * Storage mode transitions are explicit Workspace actions only.
 */
export function splitAppConfigPreservingStorageMode(
  config: AppConfig,
  current: ProjectedStorageState,
  now: number
): ProjectedStorageState {
  return splitCommon(
    config,
    current,
    now,
    current.workspace.storageMode,
    current.preferences.defaultStorageMode
  )
}

/** @deprecated Use an intent-specific split function. Kept for Phase 2A migration compatibility. */
export const splitAppConfig = splitAppConfigForMigration
