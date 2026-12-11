import { defineRpc, defineSubscription } from "@getpaseo/plugin";
import { z } from "zod";

/** Every request names the workspace; the server resolves its directory itself. */
const repoInput = z.object({ workspaceId: z.string().min(1) });

export const repoInfoSchema = z.object({
  isGit: z.boolean(),
  root: z.string().nullable(),
  gitDir: z.string().nullable(),
  shallow: z.boolean(),
  /** Short branch name, or null when HEAD is detached. */
  currentBranch: z.string().nullable(),
  headSha: z.string().nullable(),
  userName: z.string().nullable(),
  userEmail: z.string().nullable(),
  error: z.string().nullable(),
});
export type RepoInfo = z.infer<typeof repoInfoSchema>;

export const repoInfoRpc = defineRpc({
  name: "repo.info",
  input: repoInput,
  output: repoInfoSchema,
});

export const refKindSchema = z.enum(["local", "remote", "tag"]);
export type RefKind = z.infer<typeof refKindSchema>;

export const gitRefSchema = z.object({
  kind: refKindSchema,
  /** Full ref name: refs/heads/x, refs/remotes/origin/x, refs/tags/v1 */
  fullName: z.string(),
  /** Short name as git shows it: x, origin/x, v1 */
  name: z.string(),
  /** For remote refs: the remote name. */
  remote: z.string().nullable(),
  /** Commit the ref points to (tags peeled). */
  commit: z.string(),
  upstream: z.string().nullable(),
  /** Commits on upstream not on this branch (incoming, ↙). */
  behind: z.number(),
  /** Commits on this branch not on upstream (outgoing, ↗). */
  ahead: z.number(),
  current: z.boolean(),
  committerTime: z.number(),
});
export type GitRef = z.infer<typeof gitRefSchema>;

export const refsListRpc = defineRpc({
  name: "refs.list",
  input: repoInput,
  output: z.object({ refs: z.array(gitRefSchema), headSha: z.string().nullable() }),
});

export const logSortSchema = z.enum(["topo", "date"]);

export const logFilterSchema = z.object({
  /** Revisions to walk. Empty = all refs. "HEAD" allowed. */
  branches: z.array(z.string()),
  text: z.string(),
  regex: z.boolean(),
  matchCase: z.boolean(),
  sort: logSortSchema,
  firstParent: z.boolean(),
  noMerges: z.boolean(),
});
export type LogFilter = z.infer<typeof logFilterSchema>;

export const commitSchema = z.object({
  sha: z.string(),
  parents: z.array(z.string()),
  author: z.string(),
  authorEmail: z.string(),
  authorTime: z.number(),
  commitTime: z.number(),
  subject: z.string(),
});
export type Commit = z.infer<typeof commitSchema>;

export const logPageRpc = defineRpc({
  name: "log.page",
  input: repoInput.extend({
    filter: logFilterSchema,
    skip: z.number().int().min(0),
    limit: z.number().int().min(1).max(2000),
  }),
  output: z.object({
    commits: z.array(commitSchema),
    hasMore: z.boolean(),
    error: z.string().nullable(),
  }),
});

export const changeSchema = z.object({
  status: z.string(),
  path: z.string(),
  oldPath: z.string().nullable(),
});
export type Change = z.infer<typeof changeSchema>;

export const commitDetailsRpc = defineRpc({
  name: "commit.details",
  input: repoInput.extend({ sha: z.string().regex(/^[0-9a-f]{4,64}$/) }),
  output: z.object({
    sha: z.string(),
    parents: z.array(z.string()),
    author: z.string(),
    authorEmail: z.string(),
    authorTime: z.number(),
    committer: z.string(),
    committerEmail: z.string(),
    commitTime: z.number(),
    message: z.string(),
    changes: z.array(changeSchema),
    containedIn: z.array(z.string()),
  }),
});

export const fetchRpc = defineRpc({
  name: "remote.fetch",
  input: repoInput,
  output: z.object({ ok: z.boolean(), output: z.string() }),
});

/** Fires whenever HEAD, refs or packed-refs change on disk. */
export const repoWatchSubscription = defineSubscription({
  name: "repo.watch",
  input: repoInput,
  event: z.object({ changedAt: z.number() }),
});
