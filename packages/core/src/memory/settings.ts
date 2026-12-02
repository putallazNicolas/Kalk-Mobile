import type { SettingsRepo } from '../contracts';
import { applySettingsPatch, assertSettingsPatch } from '../rules';
import { fullSettings, type MemoryContext } from './state';

export function createSettingsRepo({ state }: MemoryContext): SettingsRepo {
  return {
    async get() {
      return fullSettings(state.settings);
    },
    async update(patch) {
      assertSettingsPatch(patch);
      state.settings = applySettingsPatch(fullSettings(state.settings), patch);
      return fullSettings(state.settings);
    },
  };
}
