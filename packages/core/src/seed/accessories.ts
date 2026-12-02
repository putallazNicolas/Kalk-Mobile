import {
  LOCAL_USER_ID,
  type Accessory,
  type AccessorySeedKey,
  type MovementPattern,
} from '../contracts';

export interface AccessorySeedItem {
  key: AccessorySeedKey;
  name: string;
  defaultPatterns: MovementPattern[];
}

/** The 6 catalog accessories, in Perfil order (`order` = index). Design/S9 §4. */
export const ACCESSORY_SEED: readonly AccessorySeedItem[] = [
  { key: 'straps', name: 'Straps', defaultPatterns: ['pull'] },
  { key: 'belt', name: 'Cinturón', defaultPatterns: ['squat', 'hinge'] },
  { key: 'wrist_wraps', name: 'Muñequeras', defaultPatterns: ['push_upper'] },
  { key: 'knee_sleeves', name: 'Rodilleras', defaultPatterns: ['push_lower'] },
  { key: 'elbow_sleeves', name: 'Coderas', defaultPatterns: ['push_upper'] },
  { key: 'chalk', name: 'Magnesio', defaultPatterns: ['pull'] },
];

export const SEED_ACCESSORY_ID_PREFIX = 'seed-accessory-';

/** Stable id of a catalog accessory (the same on every device). */
export function seedAccessoryId(key: AccessorySeedKey): string {
  return `${SEED_ACCESSORY_ID_PREFIX}${key}`;
}

/** The catalog accessories as rows: none visible until the user ticks them in Perfil. */
export function buildSeedAccessories(createdAt: string): Accessory[] {
  return ACCESSORY_SEED.map((item, order) => ({
    id: seedAccessoryId(item.key),
    name: item.name,
    seedKey: item.key,
    isCustom: false,
    isVisible: false,
    order,
    defaultPatterns: [...item.defaultPatterns],
    createdAt,
    updatedAt: createdAt,
    ownerId: LOCAL_USER_ID,
    createdBy: LOCAL_USER_ID,
  }));
}
