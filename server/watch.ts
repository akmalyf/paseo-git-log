import fs from "node:fs";
import path from "node:path";
import type { Repo } from "./repo";

/**
 * Watches HEAD, refs/ and packed-refs of a repository and calls `onChange` (debounced) when any of
 * them changes. Returns a stop function.
 */
export function watchRepo(repo: Repo, onChange: () => void): () => void {
  const watchers: fs.FSWatcher[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;
  const fire = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      onChange();
    }, 300);
  };
  const tryWatch = (target: string, recursive: boolean) => {
    try {
      watchers.push(fs.watch(target, { recursive, persistent: false }, fire));
    } catch {
      // Missing paths (e.g. packed-refs in a fresh repo) are fine.
    }
  };
  // HEAD lives in the per-worktree git dir; refs are shared through the common dir.
  tryWatch(repo.gitDir, false);
  if (repo.commonDir !== repo.gitDir) tryWatch(repo.commonDir, false);
  tryWatch(path.join(repo.commonDir, "refs"), true);
  return () => {
    if (timer) clearTimeout(timer);
    for (const w of watchers) w.close();
  };
}
