export interface SavedParentChild {
  token: string;
  name: string;
  admissionNumber: string;
  classes: string[];
  attendanceRate?: number;
  isExpired?: boolean;
  academicLabel?: string;
  academicStatus?: 'ACTIVE' | 'EXPIRED' | 'DROPPED';
  lastOpenedAt: string;
}

const STORAGE_KEY = 'attendly_saved_children';

export function getSavedParentChildren(): SavedParentChild[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SavedParentChild =>
        Boolean(item && typeof item.token === 'string' && typeof item.name === 'string')
    );
  } catch {
    return [];
  }
}

export function saveParentChildLink(child: Omit<SavedParentChild, 'lastOpenedAt'>): void {
  try {
    const existing = getSavedParentChildren().filter(
      (c) => c.admissionNumber !== child.admissionNumber && c.token !== child.token
    );
    const updated: SavedParentChild[] = [
      { ...child, lastOpenedAt: new Date().toISOString() },
      ...existing,
    ].slice(0, 12);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage errors (private browsing, quota)
  }
}

export function saveParentChildrenBatch(
  children: Array<Omit<SavedParentChild, 'lastOpenedAt'>>
): void {
  try {
    const incomingAdmissions = new Set(children.map((c) => c.admissionNumber));
    const existing = getSavedParentChildren().filter(
      (c) => !incomingAdmissions.has(c.admissionNumber)
    );
    const nowIso = new Date().toISOString();
    const updated: SavedParentChild[] = [
      ...children.map((c) => ({ ...c, lastOpenedAt: nowIso })),
      ...existing,
    ].slice(0, 12);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage errors
  }
}

export function removeSavedParentChild(token: string): void {
  try {
    const remaining = getSavedParentChildren().filter((c) => c.token !== token);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(remaining));
  } catch {
    // Ignore storage errors
  }
}

export function clearAllSavedParentChildren(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
