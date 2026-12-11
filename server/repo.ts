import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import path from "node:path";
import type { RepoInfo } from "../shared/contracts";
import { git, gitOrNull } from "./git";

export interface Repo {
  root: string;
  gitDir: string;
  commonDir: string;
}

const cache = new Map<string, { repo: Repo | null; error: string | null; at: number }>();
const TTL_MS = 30_000;

async function workspaceDirectory(paseo: PluginHandlerContext["paseo"], workspaceId: string): Promise<string> {
  const handle = paseo.workspaces.ref(workspaceId);
  const snapshot = await handle.refresh();
  const directory = handle.directory ?? null;
  if (!snapshot || !directory) throw new Error("Workspace not found");
  return directory;
}

async function discover(directory: string): Promise<Repo> {
  const out = await git(directory, [
    "rev-parse",
    "--path-format=absolute",
    "--show-toplevel",
    "--git-dir",
    "--git-common-dir",
  ]);
  const [root, gitDir, commonDir] = out.trim().split("\n");
  if (!root || !gitDir || !commonDir) throw new Error("Not a git work tree");
  return { root, gitDir: path.resolve(root, gitDir), commonDir: path.resolve(root, commonDir) };
}

/**
 * Resolves the repository of a workspace. The client only ever sends a workspace id, so the
 * server never runs git in a directory that is not a Paseo workspace.
 */
export async function resolveRepo(ctx: PluginHandlerContext, workspaceId: string): Promise<Repo> {
  const hit = cache.get(workspaceId);
  if (hit && Date.now() - hit.at < TTL_MS) {
    if (hit.repo) return hit.repo;
    throw new Error(hit.error ?? "Version control is not configured");
  }
  try {
    const repo = await discover(await workspaceDirectory(ctx.paseo, workspaceId));
    cache.set(workspaceId, { repo, error: null, at: Date.now() });
    return repo;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    cache.set(workspaceId, { repo: null, error: message, at: Date.now() });
    throw error;
  }
}

export async function repoInfo(ctx: PluginHandlerContext, workspaceId: string): Promise<RepoInfo> {
  let repo: Repo;
  try {
    cache.delete(workspaceId);
    repo = await resolveRepo(ctx, workspaceId);
  } catch (error) {
    return {
      isGit: false,
      root: null,
      gitDir: null,
      shallow: false,
      currentBranch: null,
      headSha: null,
      userName: null,
      userEmail: null,
      error: error instanceof Error ? error.message : String(error),
    };
  }
  const [branch, head, shallow, userName, userEmail] = await Promise.all([
    gitOrNull(repo.root, ["symbolic-ref", "-q", "--short", "HEAD"]),
    gitOrNull(repo.root, ["rev-parse", "-q", "--verify", "HEAD^{commit}"]),
    gitOrNull(repo.root, ["rev-parse", "--is-shallow-repository"]),
    gitOrNull(repo.root, ["config", "user.name"]),
    gitOrNull(repo.root, ["config", "user.email"]),
  ]);
  return {
    isGit: true,
    root: repo.root,
    gitDir: repo.gitDir,
    shallow: shallow?.trim() === "true",
    currentBranch: branch?.trim() || null,
    headSha: head?.trim() || null,
    userName: userName?.trim() || null,
    userEmail: userEmail?.trim() || null,
    error: null,
  };
}
