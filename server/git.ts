import { execCommand } from "@getpaseo/plugin/server";

const BASE_ARGS = ["-c", "core.quotepath=off", "-c", "color.ui=false", "-c", "i18n.logOutputEncoding=UTF-8"];

function gitEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    LC_ALL: "C",
    LANG: "C",
    GIT_TERMINAL_PROMPT: "0",
    GCM_INTERACTIVE: "never",
    GIT_PAGER: "cat",
    GIT_EDITOR: "true",
    GIT_SEQUENCE_EDITOR: "true",
  };
  // A daemon launched from inside a git hook must not leak these into our commands.
  delete env.GIT_DIR;
  delete env.GIT_WORK_TREE;
  delete env.GIT_INDEX_FILE;
  return env;
}

export class GitError extends Error {
  constructor(
    message: string,
    readonly args: string[],
    readonly stderr: string,
  ) {
    super(message);
  }
}

export interface GitRunOptions {
  timeoutMs?: number;
  signal?: AbortSignal;
}

/** Runs `git <args>` in `cwd` without a shell. Rejects with GitError on a non-zero exit. */
export async function git(cwd: string, args: string[], options: GitRunOptions = {}): Promise<string> {
  try {
    const { stdout } = await execCommand("git", [...BASE_ARGS, ...args], {
      cwd,
      env: gitEnv(),
      encoding: "utf8",
      maxBuffer: 256 * 1024 * 1024,
      timeout: options.timeoutMs ?? 60_000,
      signal: options.signal,
    });
    return stdout;
  } catch (error) {
    const e = error as { stderr?: string; message?: string };
    const stderr = (e.stderr ?? "").toString().trim();
    throw new GitError(stderr || e.message || "git failed", args, stderr);
  }
}

/** Like `git` but returns null instead of throwing. */
export async function gitOrNull(cwd: string, args: string[], options?: GitRunOptions): Promise<string | null> {
  try {
    return await git(cwd, args, options);
  } catch {
    return null;
  }
}

/** Rejects revision arguments that git would parse as options. */
export function assertRevision(rev: string): string {
  if (!rev || rev.startsWith("-") || /[\0\n]/.test(rev)) {
    throw new Error(`Invalid revision: ${rev}`);
  }
  return rev;
}
