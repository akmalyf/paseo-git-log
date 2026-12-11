import type { GitRef, RefKind } from "../shared/contracts";
import { git, gitOrNull } from "./git";
import type { Repo } from "./repo";

const FIELDS = [
  "%(refname)",
  "%(objectname)",
  "%(*objectname)",
  "%(upstream:short)",
  "%(upstream:track,nobracket)",
  "%(HEAD)",
  "%(symref)",
  "%(creatordate:unix)",
];

function parseTrack(track: string): { ahead: number; behind: number; gone: boolean } {
  if (track === "gone") return { ahead: 0, behind: 0, gone: true };
  const ahead = /ahead (\d+)/.exec(track);
  const behind = /behind (\d+)/.exec(track);
  return { ahead: ahead ? Number(ahead[1]) : 0, behind: behind ? Number(behind[1]) : 0, gone: false };
}

function classify(fullName: string): { kind: RefKind; name: string; remote: string | null } | null {
  if (fullName.startsWith("refs/heads/")) {
    return { kind: "local", name: fullName.slice("refs/heads/".length), remote: null };
  }
  if (fullName.startsWith("refs/remotes/")) {
    const name = fullName.slice("refs/remotes/".length);
    const slash = name.indexOf("/");
    if (slash <= 0) return null;
    return { kind: "remote", name, remote: name.slice(0, slash) };
  }
  if (fullName.startsWith("refs/tags/")) {
    return { kind: "tag", name: fullName.slice("refs/tags/".length), remote: null };
  }
  return null;
}

export async function listRefs(repo: Repo): Promise<{ refs: GitRef[]; headSha: string | null }> {
  const [out, head] = await Promise.all([
    git(repo.root, [
      "for-each-ref",
      `--format=${FIELDS.join("%1f")}`,
      "refs/heads",
      "refs/remotes",
      "refs/tags",
    ]),
    gitOrNull(repo.root, ["rev-parse", "-q", "--verify", "HEAD^{commit}"]),
  ]);
  const refs: GitRef[] = [];
  for (const line of out.split("\n")) {
    if (!line) continue;
    const [fullName, object, peeled, upstream, track, headMark, symref, date] = line.split("\x1f");
    if (!fullName || symref) continue; // skip origin/HEAD and other symbolic refs
    const info = classify(fullName);
    if (!info) continue;
    const t = parseTrack(track ?? "");
    refs.push({
      ...info,
      fullName,
      commit: peeled || object || "",
      upstream: upstream && !t.gone ? upstream : null,
      ahead: t.ahead,
      behind: t.behind,
      current: headMark === "*",
      committerTime: Number(date) || 0,
    });
  }
  return { refs, headSha: head?.trim() || null };
}
