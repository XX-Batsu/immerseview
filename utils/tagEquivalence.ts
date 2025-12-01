import { TagEquivalenceGroup, GlobalTagsData } from '../types';

/**
 * Get a tag's primary display tag.
 * @param tag - tag to look up
 * @param groups - equivalence-group list
 * @returns primary display tag; if not found, returns the original tag
 */
export function getRepresentativeTag(
  tag: string,
  groups: TagEquivalenceGroup[]
): string {
  for (const group of groups) {
    if (group.tagGroup.includes(tag)) {
      return group.idendifyTag;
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
    if (group.tagGroup.includes(tag)) {
      return [...group.tagGroup];
    }
  }
  return [tag]; // if no equivalence group is found, return an array containing just this tag
}

/**
 * Fuzzy search across all equivalent tags; returns primary display tags.
 * @param query - search query string
 * @param groups - equivalence-group list
 * @returns array of matching primary display tags
 */
export function findMatchingRepresentatives(
  query: string,
  groups: TagEquivalenceGroup[]
): string[] {
  const queryLower = query.toLowerCase();
  const matchedRepresentatives = new Set<string>();

  for (const group of groups) {
    // check whether any equivalent tag matches the query
    const hasMatch = group.tagGroup.some(
      (tag) => tag.toLowerCase().includes(queryLower)
    );
    if (hasMatch) {
      matchedRepresentatives.add(group.idendifyTag);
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
  if (!group.idendifyTag || !Array.isArray(group.tagGroup)) {
    return false;
  }
  if (group.tagGroup.length === 0) {
    return false;
  }
  // the primary display tag must be in the equivalent-tag list
  if (!group.tagGroup.includes(group.idendifyTag)) {
    return false;
  }
  // every tag must be non-empty
  if (group.tagGroup.some((tag) => !tag || tag.trim() === '')) {
    return false;
  }
  return true;
}

/**
 * Parse an equivalent-tag input string.
 * Supported formats:
 * - pkmTAG=寶可夢TAG=pocketmonTAG (equals-separated)
 * - pkmTAG,寶可夢TAG,pocketmonTAG (comma-separated)
 * - *pkmTAG=寶可夢TAG=pocketmonTAG (* marks the primary display tag)
 * @param input - input string
 * @returns the parsed equivalence group, or null if parsing failed
 */
export function parseEquivalenceInput(input: string): {
  idendifyTag: string;
  tagGroup: string[];
} | null {
  const trimmed = input.trim();
  if (!trimmed) {
    return null;
  }

  // check whether a * marker designates the primary display tag
  let idendifyTagIndex = 0;
  let cleanInput = trimmed;

  if (trimmed.startsWith('*')) {
    cleanInput = trimmed.substring(1).trim();
    // take the first tag after the first delimiter as the primary display tag
    const firstSeparator = cleanInput.match(/[=,]/);
    if (firstSeparator) {
      idendifyTagIndex = 0;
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

  // if a * marker is present, the first tag is the primary display tag
  if (trimmed.startsWith('*')) {
    idendifyTagIndex = 0;
  }

  // ensure idendifyTagIndex is valid
  if (idendifyTagIndex < 0 || idendifyTagIndex >= tags.length) {
    idendifyTagIndex = 0;
  }

  const idendifyTag = tags[idendifyTagIndex];
  const tagGroup = Array.from(new Set(tags)); // dedupe

  return {
    idendifyTag,
    tagGroup,
  };
}

/**
 * Migrate from the legacy format (string[]) to the new format (GlobalTagsData).
 * @param oldTags - tag array in the legacy format
 * @returns data in the new format
 */
export function migrateToNewFormat(oldTags: string[]): GlobalTagsData {
  // each tag forms its own group, acting as its own primary display tag
  const equivalenceGroups: TagEquivalenceGroup[] = oldTags.map((tag) => ({
    idendifyTag: tag,
    tagGroup: [tag],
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
 * Extract the list of primary display tags from the new format (for backward compatibility).
 * @param data - data in the new format
 * @returns primary-display-tag list
 */
export function getRepresentativeTags(data: GlobalTagsData): string[] {
  return data.equivalenceGroups.map((group) => group.idendifyTag);
}

/**
 * Build a tag -> primary-display-tag map.
 * @param groups - equivalence-group list
 * @returns map object
 */
export function buildTagToGroupMap(
  groups: TagEquivalenceGroup[]
): Record<string, string> {
  const map: Record<string, string> = {};
  for (const group of groups) {
    for (const tag of group.tagGroup) {
      map[tag] = group.idendifyTag;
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
    group.tagGroup.forEach((tag) => allTags.add(tag));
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

