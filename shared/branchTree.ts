import type { GitRef } from "./contracts";

export type BranchNodeKind = "head" | "group" | "remote" | "folder" | "branch" | "tag";

export interface BranchNode {
  key: string;
  label: string;
  kind: BranchNodeKind;
  /** Revision passed to the log filter on double-click. Null for containers. */
  rev: string | null;
  ref?: GitRef;
  favorite?: boolean;
  children?: BranchNode[];
}

export interface BranchRow {
  node: BranchNode;
  depth: number;
  expandable: boolean;
  expanded: boolean;
}

export const DEFAULT_FAVORITES = ["main", "master"];

/** "origin/feature/x" → "feature/x"; local names are returned unchanged. */
export function shortBranchName(ref: GitRef): string {
  return ref.kind === "remote" && ref.remote ? ref.name.slice(ref.remote.length + 1) : ref.name;
}

export function isFavorite(ref: GitRef, favorites: readonly string[]): boolean {
  if (ref.kind === "tag") return false;
  return favorites.includes(ref.name) || favorites.includes(shortBranchName(ref));
}

function leafRank(node: BranchNode): number {
  if (node.ref?.current) return 0;
  if (node.favorite) return 1;
  return 2;
}

/**
 * Groups refs by their first "/" segment, recursively, the way OpenIDEA's branch tree does:
 * a split happens only when the slash is neither first nor last. Current and favorite leaves come
 * before folders, other leaves after them.
 */
function level(
  items: { rest: string; ref: GitRef }[],
  keyPrefix: string,
  leafKey: (ref: GitRef) => string,
  favorites: readonly string[],
): BranchNode[] {
  const folders = new Map<string, { rest: string; ref: GitRef }[]>();
  const leaves: BranchNode[] = [];
  for (const item of items) {
    const i = item.rest.indexOf("/");
    if (i > 0 && i < item.rest.length - 1) {
      const head = item.rest.slice(0, i);
      const list = folders.get(head) ?? [];
      list.push({ rest: item.rest.slice(i + 1), ref: item.ref });
      folders.set(head, list);
    } else {
      leaves.push({
        key: leafKey(item.ref),
        label: item.rest,
        kind: item.ref.kind === "tag" ? "tag" : "branch",
        rev: item.ref.name,
        ref: item.ref,
        favorite: isFavorite(item.ref, favorites),
      });
    }
  }
  const folderNodes: BranchNode[] = [...folders.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, children]) => ({
      key: `${keyPrefix}/${name}`,
      label: name,
      kind: "folder" as const,
      rev: null,
      children: level(children, `${keyPrefix}/${name}`, leafKey, favorites),
    }));
  leaves.sort((a, b) => leafRank(a) - leafRank(b) || a.label.localeCompare(b.label));
  const front = leaves.filter((l) => leafRank(l) < 2);
  const back = leaves.filter((l) => leafRank(l) === 2);
  return [...front, ...folderNodes, ...back];
}

export function buildBranchTree(
  refs: readonly GitRef[],
  favorites: readonly string[],
  options: { favoritesOnly?: boolean } = {},
): BranchNode[] {
  const keep = (r: GitRef) => !options.favoritesOnly || r.current || isFavorite(r, favorites);
  const locals = refs.filter((r) => r.kind === "local" && keep(r));
  const remotes = refs.filter((r) => r.kind === "remote" && keep(r));
  const tags = refs.filter((r) => r.kind === "tag" && !options.favoritesOnly);
  const localNames = new Set(locals.map((r) => r.name));

  const roots: BranchNode[] = [{ key: "head", label: "HEAD (Current Branch)", kind: "head", rev: "HEAD" }];
  if (locals.length) {
    roots.push({
      key: "g:local",
      label: "Local",
      kind: "group",
      rev: null,
      children: level(
        locals.map((ref) => ({ rest: ref.name, ref })),
        "f:local",
        (ref) => `b:${ref.name}`,
        favorites,
      ),
    });
  }
  if (remotes.length) {
    const byRemote = new Map<string, GitRef[]>();
    for (const r of remotes) {
      const list = byRemote.get(r.remote!) ?? [];
      list.push(r);
      byRemote.set(r.remote!, list);
    }
    roots.push({
      key: "g:remote",
      label: "Remote",
      kind: "group",
      rev: null,
      children: [...byRemote.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([remote, list]) => ({
          key: `r:${remote}`,
          label: remote,
          kind: "remote" as const,
          rev: null,
          children: level(
            list.map((ref) => ({ rest: shortBranchName(ref), ref })),
            `f:r:${remote}`,
            (ref) => (localNames.has(ref.name) ? `b-remote:${ref.name}` : `b:${ref.name}`),
            favorites,
          ),
        })),
    });
  }
  if (tags.length) {
    const collator = new Intl.Collator(undefined, { numeric: true });
    roots.push({
      key: "g:tags",
      label: "Tags",
      kind: "group",
      rev: null,
      children: [...tags]
        .sort((a, b) => collator.compare(b.name, a.name))
        .map((ref) => ({ key: `t:${ref.name}`, label: ref.name, kind: "tag" as const, rev: ref.name, ref })),
    });
  }
  return roots;
}

/** Keeps leaves whose name contains `query` (case-insensitive) and their ancestors. Drops HEAD. */
export function filterBranchTree(nodes: readonly BranchNode[], query: string): BranchNode[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...nodes];
  const out: BranchNode[] = [];
  for (const node of nodes) {
    if (node.kind === "head") continue;
    if (node.children) {
      const children = filterBranchTree(node.children, q);
      if (children.length) out.push({ ...node, children });
    } else if ((node.ref?.name ?? node.label).toLowerCase().includes(q)) {
      out.push(node);
    }
  }
  return out;
}

/** Flattens the tree into visible rows. Containers are expanded unless their key is in `collapsed`. */
export function flattenBranchTree(
  nodes: readonly BranchNode[],
  collapsed: ReadonlySet<string>,
  forceExpand = false,
  depth = 0,
  out: BranchRow[] = [],
): BranchRow[] {
  for (const node of nodes) {
    const expandable = !!node.children?.length;
    const expanded = expandable && (forceExpand || !collapsed.has(node.key));
    out.push({ node, depth, expandable, expanded });
    if (expanded) flattenBranchTree(node.children!, collapsed, forceExpand, depth + 1, out);
  }
  return out;
}

/** Every container key, for Collapse All. */
export function containerKeys(nodes: readonly BranchNode[], out: string[] = []): string[] {
  for (const node of nodes) {
    if (node.children?.length) {
      out.push(node.key);
      containerKeys(node.children, out);
    }
  }
  return out;
}
