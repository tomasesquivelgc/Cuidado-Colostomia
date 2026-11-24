import AsyncStorage from '@react-native-async-storage/async-storage';

const PREFIX = 'colostocare:';

export class StorageError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'StorageError';
  }
}

function storageKey(key: string): string {
  return `${PREFIX}${key}`;
}

export async function readJson<T>(key: string): Promise<T | null> {
  let raw: string | null;
  try {
    raw = await AsyncStorage.getItem(storageKey(key));
  } catch (cause) {
    throw new StorageError('No se pudo leer la memoria del teléfono.', { cause });
  }

  if (raw == null) {
    return null;
  }

  try {
    return JSON.parse(raw) as T;
  } catch (cause) {
    throw new StorageError('Hay un dato guardado que no se pudo leer.', { cause });
  }
}

export async function writeJson<T>(key: string, value: T): Promise<void> {
  try {
    await AsyncStorage.setItem(storageKey(key), JSON.stringify(value));
  } catch (cause) {
    throw new StorageError('No se pudo guardar en la memoria del teléfono.', { cause });
  }
}

export async function readCollection<T>(key: string): Promise<T[]> {
  const value = await readJson<unknown>(key);
  if (value == null) {
    return [];
  }
  if (!Array.isArray(value)) {
    throw new StorageError('Hay un dato guardado que no se pudo leer.');
  }
  return value as T[];
}

export async function writeCollection<T>(key: string, items: T[]): Promise<void> {
  await writeJson(key, items);
}
