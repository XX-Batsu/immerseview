import { TagEquivalenceGroup, GlobalTagsData } from '../types';

/**
 * Get a tag's canonical tag.
 * @param tag - tag to look up
 * @param groups - equivalence-group list
 * @returns canonical tag; if not found, returns the original tag
 */
export function getRepresentativeTag(
  tag: string,
  groups: TagEquivalenceGroup[]
): string {
  for (const group of groups) {
    if (group.equivalents.includes(tag)) {
      return group.representative;
    }
  }
  return tag; // if no equivalence group is found, return the original tag
}

/**
 * Get all equivalent tags for a tag (including itself).
 * @param tag - tag to look up
 * @param groups - equivalence-group list
 * @returns array of all equivalent tags
 */
export function getAllEquivalents(
  tag: string,
  groups: TagEquivalenceGroup[]
): string[] {
  for (const group of groups) {
    if (group.equivalents.includes(tag)) {
      return [...group.equivalents];
    }
  }
  return [tag]; // if no equivalence group is found, return an array containing just this tag
}

/**
 * Fuzzy search across all equivalent tags; returns canonical tags.
 * @param query - search query string
 * @param groups - equivalence-group list
 * @returns array of matching canonical tags
 */
export function findMatchingRepresentatives(
  query: string,
  groups: TagEquivalenceGroup[]
): string[] {
  const queryLower = query.toLowerCase();
  const matchedRepresentatives = new Set<string>();

  for (const group of groups) {
    // check whether any equivalent tag matches the query
    const hasMatch = group.equivalents.some(
      (tag) => tag.toLowerCase().includes(queryLower)
    );
    if (hasMatch) {
      matchedRepresentatives.add(group.representative);
    }
  }

  return Array.from(matchedRepresentatives);
}

/**
 * Expand a tag list to include all equivalent tags.
 * @param tags - original tag list
 * @param groups - equivalence-group list
 * @returns expanded tag list
 */
export function expandTagsWithEquivalents(
  tags: string[],
  groups: TagEquivalenceGroup[]
): string[] {
  const expanded = new Set<string>();

  for (const tag of tags) {
    const equivalents = getAllEquivalents(tag, groups);
    equivalents.forEach((eq) => expanded.add(eq));
  }

  return Array.from(expanded);
}

/**
 * Validate an equivalence group.
 * @param group - group to validate
 * @returns whether it is valid
 */
export function validateEquivalenceGroup(
  group: TagEquivalenceGroup
): boolean {
  if (!group.representative || !Array.isArray(group.equivalents)) {
    return false;
  }
  if (group.equivalents.length === 0) {
    return false;
  }
  // the canonical tag must be in the equivalent-tag list
  if (!group.equivalents.includes(group.representative)) {
    return false;
  }
  // every tag must be non-empty
  if (group.equivalents.some((tag) => !tag || tag.trim() === '')) {
    return false;
  }
  return true;
}

/**
 * Parse an equivalent-tag input string.
 * Supported formats:
 * - pkmTAG=寶可夢TAG=pocketmonTAG (equals-separated)
 * - pkmTAG,寶可夢TAG,pocketmonTAG (comma-separated)
 * - *pkmTAG=寶可夢TAG=pocketmonTAG (* marks the canonical tag)
 * @param input - input string
 * @returns the parsed equivalence group, or null if parsing failed
 */
export function parseEquivalenceInput(input: string): {
  representative: string;
  equivalents: string[];
} | null {
  const trimmed = input.trim();
  if (!trimmed) {
    return null;
  }

  // check whether a * marker designates the canonical tag
  let representativeIndex = 0;
  let cleanInput = trimmed;

  if (trimmed.startsWith('*')) {
    cleanInput = trimmed.substring(1).trim();
    // take the first tag after the first delimiter as the canonical tag
    const firstSeparator = cleanInput.match(/[=,]/);
    if (firstSeparator) {
      representativeIndex = 0;
    }
  }

  // split tags (supports = and ,)
  const tags = cleanInput
    .split(/[=,]/)
    .map((tag) => tag.trim())
    .filter((tag) => tag.length > 0);

  if (tags.length === 0) {
    return null;
  }

  // if a * marker is present, the first tag is the canonical one
  if (trimmed.startsWith('*')) {
    representativeIndex = 0;
  }

  // make sure representativeIndex is valid
  if (representativeIndex < 0 || representativeIndex >= tags.length) {
    representativeIndex = 0;
  }

  const representative = tags[representativeIndex];
  const equivalents = Array.from(new Set(tags)); // dedupe

  return {
    representative,
    equivalents,
  };
}

/**
 * Migrate from the legacy format (string[]) to the new format (GlobalTagsData).
 * @param oldTags - tag array in the legacy format
 * @returns data in the new format
 */
export function migrateToNewFormat(oldTags: string[]): GlobalTagsData {
  // each tag forms its own group, acting as its own canonical
  const equivalenceGroups: TagEquivalenceGroup[] = oldTags.map((tag) => ({
    representative: tag,
    equivalents: [tag],
  }));

  const tagToGroupMap: Record<string, string> = {};
  oldTags.forEach((tag) => {
    tagToGroupMap[tag] = tag;
  });

  return {
    version: 2,
    tags: [...oldTags],
    equivalenceGroups,
    tagToGroupMap,
  };
}

/**
 * Extract the list of canonical tags from the new format (for backward compatibility).
 * @param data - data in the new format
 * @returns canonical-tag list
 */
export function getRepresentativeTags(data: GlobalTagsData): string[] {
  return data.equivalenceGroups.map((group) => group.representative);
}

/**
 * Build a tag -> canonical-tag map.
 * @param groups - equivalence-group list
 * @returns map object
 */
export function buildTagToGroupMap(
  groups: TagEquivalenceGroup[]
): Record<string, string> {
  const map: Record<string, string> = {};
  for (const group of groups) {
    for (const tag of group.equivalents) {
      map[tag] = group.representative;
    }
  }
  return map;
}

/**
 * Update equivalence groups and rebuild the data structure.
 * @param data - existing data
 * @param updatedGroups - updated equivalence-group list
 * @returns the updated data
 */
export function updateEquivalenceGroups(
  data: GlobalTagsData,
  updatedGroups: TagEquivalenceGroup[]
): GlobalTagsData {
  // collect every tag (flattened)
  const allTags = new Set<string>();
  updatedGroups.forEach((group) => {
    group.equivalents.forEach((tag) => allTags.add(tag));
  });

  // build the map
  const tagToGroupMap = buildTagToGroupMap(updatedGroups);

  return {
    version: 2,
    tags: Array.from(allTags).sort(),
    equivalenceGroups: updatedGroups,
    tagToGroupMap,
  };
}

