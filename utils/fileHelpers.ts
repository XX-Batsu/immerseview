import { FileNode } from '../types';

/**
 * Get the first image of a folder or file.
 * @param node - node to search (folder or file)
 * @returns first image node, or null if none
 */
export const getFirstImage = (node: FileNode): FileNode | null => {
  if (node.kind === 'file') {
    return node;
  }
  if (node.kind === 'directory' && node.children) {
    // first look for direct child files
    const firstFile = node.children.find(c => c.kind === 'file');
    if (firstFile) return firstFile;
    // recursively find subfolders
    for (const child of node.children) {
      if (child.kind === 'directory') {
        const found = getFirstImage(child);
        if (found) return found;
      }
    }
  }
  return null;
};

/**
 * Get the first image from a given set of selected IDs.
 * @param selectedIds - set of selected node IDs
 * @param rootNodes - root-node array
 * @returns first image node, or null if none
 */
export const getFirstImageFromSelectedIds = (
  selectedIds: Set<string>,
  rootNodes: FileNode[]
): FileNode | null => {
  if (selectedIds.size === 0) return null;
  
  // walk in the tree's natural order
  const traverse = (nodes: FileNode[]): FileNode | null => {
    for (const node of nodes) {
      if (selectedIds.has(node.id)) {
        const first = getFirstImage(node);
        if (first) return first;
      }
      if (node.children) {
        const found = traverse(node.children);
        if (found) return found;
      }
    }
    return null;
  };
  
  return traverse(rootNodes);
};

/**
 * Convert a PathFileNode to a FileNode.
 * @param node - PathFileNode
 * @returns converted FileNode
 */
export const mapPathNodeToFileNode = (node: any): FileNode => ({
  id: node.id,
  name: node.name,
  kind: node.kind,
  path: node.path,
  parentId: node.parentId,
  children: node.children ? node.children.map(mapPathNodeToFileNode) : undefined
});

