Git log is a Git tool window for Paseo workspaces, modeled on the Git tool window of OpenIDEA and IntelliJ IDEA.

It opens as a workspace panel named Git, with Log, Console and Worktrees tabs. The Log tab has three panes:

- Branches: HEAD, local branches, remote branches grouped by remote and by prefix, and tags. Favorites, the current branch, and incoming and outgoing commit counts are shown. Double-click a branch to filter the log to it. Fetch runs from the pane's toolbar.
- Commits: the commit list with ref labels, author and date, filtered by text or hash (with regex and match case), and by branch. Merge commits are dimmed and your own commits show the author in bold. The list refreshes when HEAD or refs change on disk.
- Details: the changed files, the full message, author and committer, and the branches that contain the selected commit.

Open it from the Command Center with Show Git Log.

The plugin runs the `git` executable on the daemon machine, in the directory of the workspace only. Git must be installed. It reads repository data and runs `git fetch` when you press Fetch; it sends nothing anywhere else.

Requires Paseo 0.20.3 or later. This is an early version: the commit graph, User, Date and Paths filters, commit and branch actions, history rewriting, Console and Worktrees are planned.
