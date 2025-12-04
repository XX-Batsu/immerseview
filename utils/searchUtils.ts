import { FileNode, FolderTags, GlobalTagsData, TagEquivalenceGroup, Tag } from '../types';
import { getAllEquivalents, tagMatchesQuery, tagToString } from './tagEquivalence';

/**
 * Check whether a folder name or its tags match the search keyword.
 * @param query - search keyword
 * @param nodeName - folder name
 * @param tags - tag list for the folder
 * @param tagsData - global tag data (including equivalence relations)
 * @returns whether it matches
 */
export function matchSearchQuery(
  query: string,
  nodeName: string,
  tags: Tag[],
  tagsData?: GlobalTagsData | null
): boolean {
  if (!query.trim()) {
    return true; // empty query matches everything
  }

  const queryLower = query.toLowerCase();

  // check whether the folder name matches (fuzzy search)
  if (nodeName.toLowerCase().includes(queryLower)) {
    return true;
  }

  // check whether the tag matches
  for (const tag of tags) {
    // direct tag match (against label, hira, kata, romaji)
    if (tagMatchesQuery(tag, query)) {
      return true;
    }

    // if equivalent-tag data exists, inspect the equivalents
    if (tagsData?.equivalenceGroups) {
      const equivalents = getAllEquivalents(tag, tagsData.equivalenceGroups);
      // check whether any equivalent tag matches
      if (equivalents.some(eq => tagMatchesQuery(eq, query))) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Recursively check whether a node or any of its children matches the search.
 * @param node - node to check
 * @param query - search keyword
 * @param folderTagsCache - folder-tag cache
 * @param tagsData - global tag data
 * @returns whether the node should be shown (node itself or any descendant matches)
 */
export function shouldShowNode(
  node: FileNode,
  query: string,
  folderTagsCache: Record<string, FolderTags>,
  tagsData?: GlobalTagsData | null
): boolean {
  if (!query.trim()) {
    return true; // empty query shows everything
  }

  // file nodes don't participate in the search directly; their visibility is decided by the parent
  // only check directory nodes here
  if (node.kind === 'directory') {
    const tags = folderTagsCache[node.id]?.tags || [];
    const nodeMatches = matchSearchQuery(query, node.name, tags, tagsData);

    // if the node itself matches, show the node and all its descendants
    if (nodeMatches) {
      return true;
    }

    // if any child matches, show the node as well
    if (node.children) {
      for (const child of node.children) {
        if (shouldShowNode(child, query, folderTagsCache, tagsData)) {
          return true;
        }
      }
    }
  }

  // file nodes default to false; their visibility is decided by the parent
  return false;
}

/**
 * Build the list of search suggestions.
 * @param query - current search keyword
 * @param rootNodes - root-node array
 * @param folderTagsCache - folder-tag cache
 * @param tagsData - global tag data
 * @param maxSuggestions - maximum number of suggestions
 * @returns suggestion list (array of labels)
 */
export function generateSearchSuggestions(
  query: string,
  rootNodes: FileNode[],
  folderTagsCache: Record<string, FolderTags>,
  tagsData?: GlobalTagsData | null,
  maxSuggestions: number = 10
): string[] {
  if (!query.trim()) {
    return [];
  }

  const queryLower = query.toLowerCase();
  const suggestions = new Set<string>();

  // collect every folder name
  const collectDirectoryNames = (nodes: FileNode[]) => {
    for (const node of nodes) {
      if (node.kind === 'directory') {
        if (node.name.toLowerCase().includes(queryLower)) {
          suggestions.add(node.name);
        }
        if (node.children) {
          collectDirectoryNames(node.children);
        }
      }
    }
  };

  collectDirectoryNames(rootNodes);

  // collect every tag (including equivalents)
  const allTags = new Map<string, Tag>();
  for (const folderTags of Object.values(folderTagsCache)) {
    for (const tag of folderTags.tags) {
      allTags.set(tag.label, tag);
      
      // if equivalent tags exist, also add all of them
      if (tagsData?.equivalenceGroups) {
        const equivalents = getAllEquivalents(tag, tagsData.equivalenceGroups);
        equivalents.forEach(eq => allTags.set(eq.label, eq));
      }
    }
  }

  // check whether the tag matches (against label, hira, kata, romaji)
  for (const tag of allTags.values()) {
    if (tagMatchesQuery(tag, query)) {
      suggestions.add(tag.label);
    }
  }

  // convert to an array and cap the count
  return Array.from(suggestions)
    .slice(0, maxSuggestions)
    .sort();
}

/**
 * Recursively filter the tree and mark which nodes should be shown.
 * @param node - node to filter
 * @param query - search keyword
 * @param folderTagsCache - folder-tag cache
 * @param tagsData - global tag data
 * @returns whether the node should be shown
 */
export function filterTreeNodes(
  node: FileNode,
  query: string,
  folderTagsCache: Record<string, FolderTags>,
  tagsData?: GlobalTagsData | null
): boolean {
  return shouldShowNode(node, query, folderTagsCache, tagsData);
}
