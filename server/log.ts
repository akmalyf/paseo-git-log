import type { Change, Commit, LogFilter } from "../shared/contracts";
import { assertRevision, git, gitOrNull } from "./git";
import type { Repo } from "./repo";

const RS = "\x1e";
const FS = "\x1f";
const LOG_FORMAT = `--format=${RS}%H${FS}%P${FS}%aN${FS}%aE${FS}%at${FS}%ct${FS}%s`;

function parseCommits(out: string): Commit[] {
  const commits: Commit[] = [];
  for (const record of out.split(RS)) {
    if (!record.trim()) continue;
    const [sha, parents, author, authorEmail, at, ct, subject] = record.replace(/\n$/, "").split(FS);
    if (!sha) continue;
    commits.push({
      sha,
      parents: parents ? parents.split(" ").filter(Boolean) : [],
      author: author ?? "",
      authorEmail: authorEmail ?? "",
      authorTime: Number(at) || 0,
      commitTime: Number(ct) || 0,
      subject: subject ?? "",
    });
  }
  return commits;
}

function revisionArgs(filter: LogFilter, hasHead: boolean): string[] {
  if (filter.branches.length === 0) {
    return ["--branches", "--remotes", "--tags", ...(hasHead ? ["HEAD"] : [])];
  }
  return ["--end-of-options", ...filter.branches.map(assertRevision)];
}

export async function logPage(
  repo: Repo,
  filter: LogFilter,
  skip: number,
  limit: number,
): Promise<{ commits: Commit[]; hasMore: boolean; error: string | null }> {
  const head = await gitOrNull(repo.root, ["rev-parse", "-q", "--verify", "HEAD^{commit}"]);
  const args = ["log", LOG_FORMAT, filter.sort === "date" ? "--date-order" : "--topo-order"];
  if (filter.firstParent) args.push("--first-parent");
  if (filter.noMerges) args.push("--no-merges");
  const text = filter.text.trim();
  if (text) {
    args.push(filter.regex ? "--extended-regexp" : "--fixed-strings", `--grep=${text}`);
    if (!filter.matchCase) args.push("--regexp-ignore-case");
  }
  args.push(`--skip=${skip}`, `--max-count=${limit + 1}`);
  try {
    args.push(...revisionArgs(filter, head !== null), "--");
    if (!head && filter.branches.length === 0) {
      const anyRef = await gitOrNull(repo.root, ["for-each-ref", "--count=1", "refs"]);
      if (!anyRef?.trim()) return { commits: [], hasMore: false, error: null };
    }
    const commits = parseCommits(await git(repo.root, args));
    const hasMore = commits.length > limit;
    if (hasMore) commits.length = limit;

    // "Text or hash": a hash prefix matches the commit itself, in addition to message matches.
    if (skip === 0 && /^[0-9a-f]{4,40}$/i.test(text)) {
      const sha = (await gitOrNull(repo.root, ["rev-parse", "-q", "--verify", `${text}^{commit}`]))?.trim();
      if (sha && !commits.some((c) => c.sha === sha)) {
        const one = parseCommits(await git(repo.root, ["log", "-1", LOG_FORMAT, sha, "--"]));
        commits.unshift(...one);
      }
    }
    return { commits, hasMore, error: null };
  } catch (error) {
    return { commits: [], hasMore: false, error: error instanceof Error ? error.message : String(error) };
  }
}

function parseNameStatus(out: string): Change[] {
  const parts = out.split("\0");
  const changes: Change[] = [];
  for (let i = 0; i < parts.length; ) {
    const status = parts[i++];
    if (!status) continue;
    if (status.startsWith("R") || status.startsWith("C")) {
      const oldPath = parts[i++] ?? "";
      const path = parts[i++] ?? "";
      changes.push({ status: status[0]!, path, oldPath });
    } else {
      changes.push({ status: status[0]!, path: parts[i++] ?? "", oldPath: null });
    }
  }
  return changes;
}

export async function commitDetails(repo: Repo, rev: string) {
  const sha = assertRevision(rev);
  const meta = await git(repo.root, [
    "show",
    "-s",
    `--format=%H${FS}%P${FS}%aN${FS}%aE${FS}%at${FS}%cN${FS}%cE${FS}%ct${FS}%B`,
    "--end-of-options",
    sha,
  ]);
  const [full, parents, author, authorEmail, at, committer, committerEmail, ct, ...rest] = meta.split(FS);
  const parentList = parents ? parents.split(" ").filter(Boolean) : [];
  const diffArgs =
    parentList.length > 0
      ? ["diff", "--name-status", "-z", "-M", "--no-ext-diff", parentList[0]!, full!.trim(), "--"]
      : ["diff-tree", "-r", "-M", "--name-status", "-z", "--no-commit-id", "--root", full!.trim(), "--"];
  const [changesOut, containsOut] = await Promise.all([
    git(repo.root, diffArgs),
    gitOrNull(repo.root, [
      "for-each-ref",
      `--contains=${full!.trim()}`,
      "--format=%(if)%(symref)%(then)%(else)%(refname:lstrip=2)%(end)",
      "refs/heads",
      "refs/remotes",
    ]),
  ]);
  return {
    sha: full!.trim(),
    parents: parentList,
    author: author ?? "",
    authorEmail: authorEmail ?? "",
    authorTime: Number(at) || 0,
    committer: committer ?? "",
    committerEmail: committerEmail ?? "",
    commitTime: Number(ct) || 0,
    message: rest.join(FS).trimEnd(),
    changes: parseNameStatus(changesOut),
    containedIn: (containsOut ?? "").split("\n").filter(Boolean),
  };
}

export async function fetchAll(repo: Repo): Promise<{ ok: boolean; output: string }> {
  try {
    const out = await git(repo.root, ["fetch", "--all", "--prune"], { timeoutMs: 5 * 60_000 });
    return { ok: true, output: out };
  } catch (error) {
    return { ok: false, output: error instanceof Error ? error.message : String(error) };
  }
}
