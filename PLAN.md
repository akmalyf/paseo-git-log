# Plan: Paseo plugin `paseo-git-log`, port 1:1 Git tool window OpenIDEA

## 0. Ringkasan & asumsi

- **Target platform:** Paseo ≥ 0.20.3 (`@getpaseo/plugin` 0.20.3). Client memakai React Native primitives (View/Text/Pressable/PanResponder) plus `@getpaseo/plugin/client/ui` (FlatList, ScrollView, Modal, TextInput, Icon, Markdown, useToast, copyText). Server berupa subprocess Node yang menjalankan `git` lewat `execCommand`/`spawnProcess`. Semua styling memakai `theme.colors`, yang hanya berisi 11 token: surface0/1/2, border, foreground, foregroundMuted, accent, accentForeground, statusSuccess/Warning/Danger.
- **Entry utama:** satu workspace panel `git` berjudul "Git" (padanan tool window). Strip tab internal berisi Log, tab log closable, Console, dan Worktrees. Kalau perlu tab di area editor, ada panel kedua `log` (dengan `identity`) dan `compare`.
- **Legenda Feasibility:** **Full** = bisa 1:1 secara perilaku. **Adapted** = bisa, tapi interaksi atau komponennya diganti (alasan ditulis). **N/A** = tidak mungkin atau tidak relevan (alasan ditulis).
- **Legenda Complexity:** S / M / L / XL.
- **Singkatan mapping:**
  - `Panel` = `addWorkspacePanel`
  - `RPC x` = `defineRpc`
  - `SUB x` = `defineSubscription`
  - `Menu` = menu overlay buatan sendiri (`client/ui/Menu`), dibuka dari klik kanan (web, lewat `client/web.ts`), long-press, atau tombol "⋯"
  - `Popover` = View absolut + `measureInWindow`; di layout compact menjadi Modal
  - `Tree` = tree yang di-flatten lalu dirender dengan FlatList
  - `tab.state` = `useTabState`
  - `Settings(h/d)` = `defineSettings` dengan scope host/device
- **Item yang digabung** ditandai "(gabungan: …)". Fitur yang dibahas di beberapa area riset hanya dicatat sekali di area paling relevan, lalu dirujuk dari area lain.

---

## 1. Feature matrix

### A. Tab shell (Log tab level atas, layout, sesi, multi-repo)

| # | Feature | Git command | Paseo mapping | Feasibility | Cx |
|---|---|---|---|---|---|
| A1 | Git tool window (panel bawah, Cmd+9/Alt+9, aria-label Git/Subversion/VCS) | – | `Panel git` (locations workspace+explorer). Posisi "bawah" lewat `workspaceLayout.open({panelId}, {placement:{type:'split', side:'bottom'}})`. Action `git.toggle` + `addKeybinding Mod+9` | **Adapted**: Paseo tidak punya tool window yang di-anchor di bawah. Split bottom adalah padanan terdekat. Mod+9 mungkin bentrok dengan shortcut tab Paseo, jadi user bisa rebind | S |
| A2 | Strip tab dan urutannya (Log → tab closable → Console → Worktrees; fallback ke Log kalau tab hilang; Worktrees disembunyikan kalau bukan git) | – | `client/shell/TabStrip.tsx` (Pressable + border accent). Tab aktif disimpan di `tab.state` | **Full** | S |
| A3 | Judul tab closable: "History: <file>", "Log: <branch>", "Log N" | – | TabStrip + `logTabLabel` di shared | **Full**; "Update Info: <x>" **N/A** (khusus SVN) | S |
| A4 | Buka tab log (kind history/branch/log/external; dedupe kind+target+repo; id `<kind>:<seq>`; aksi Show Git Log / Show History) | `git log --follow -- <path>`; `git log <branch>` | Internal tab store. Command Center item + `addAction git.showLog/git.showHistory`. Panel param `{branch?, path?}` | **Full** untuk lokasi tool window. Lokasi "editor" **Adapted** (lihat C17) | M |
| A5 | Tutup tab log (batalkan request, buang view terparkir) | – | AbortController per view; `generation` counter | **Full** | S |
| A6 | Tab log tetap ter-mount saat tab lain aktif; layout dibekukan saat resize | – | Render tersembunyi (`display:'none'`) tanpa unmount | **Full**. Freeze saat drag-resize **Adapted** (debounce onLayout) | S |
| A7 | Empty state "Version control is not configured" | – | `useWorkspace(id, w=>w.projectKind)` ≠ `git` dan `RPC repo.info` menghasilkan isGit=false | **Full** | S |
| A8 | Layout 3 panel (Branches 18%/min 120px, Commits 54%/min 25%, Details 28%/min 15%) dengan ukuran tersimpan per kombinasi branches/details/compare | – | `client/shell/SplitPane.tsx` (handle PanResponder 6px). Ukuran disimpan di `Settings(d)` dengan key `split.<compare\|branches\|noBranches>.<details\|noDetails>` | **Adapted**: tidak ada splitter bawaan. Di compact jadi stack (list → details di Modal/stack) | M |
| A9 | Layout File History (FilterBar + list di atas details 70/30) + diff preview kanan/bawah/editor | `git log --follow`; `git diff <a> <b> -- <file>` | SplitPane vertikal + `DiffView` buatan sendiri. Lokasi "editor" membuka `paseo/commit-diff {sha}` beside | **Adapted**: diff per-file harus dirender sendiri. `paseo/commit-diff` menampilkan seluruh commit, bukan satu file | M |
| A10 | Banner shallow clone + "Fetch Full History" | `git fetch --progress --unshallow [--tags/--no-tags]` | Banner View + `RPC remote.unshallow` (streaming lewat `SUB op.progress`) | **Full** | S |
| A11 | Empty state repo tidak tersedia + Retry + "Directory Mappings…" + UnavailableReposBanner | `git rev-parse` | Retry memanggil `repo.info`. "Directory Mappings…" membuka `openSettings` (roots tambahan) | **Adapted**: Paseo tidak punya Settings › VCS mappings, jadi diganti settings plugin `extraRoots` | S |
| A12 | Auto-reload saat HEAD/ref berubah (signature `HEAD:…` + `l\|r:name@commit`), poll 5 detik untuk log eksternal, anchor scroll survivingRowShift | `git for-each-ref`, `git rev-parse HEAD` | `SUB repo.watch` (fs.watch gitdir: HEAD, refs/, packed-refs, index, worktrees/) → invalidate query. Log eksternal memakai polling di server | **Full** | M |
| A13 | Paging (PAGE 300, loadMore, loadNewer, seek window 50, reload yang mempertahankan jumlah commit, refresh inkremental `stopAt`, limit history N baris untuk path filter, error per repo `<repo>: msg`, commit lama tetap tampil saat semua repo gagal) | `git rev-list --topo-order\|--date-order [--first-parent] <tips>` + metadata `git log --no-walk --stdin` | `RPC log.page {skip, limit, seek?, stopAt?}`. Index id+parents di-cache server per refsSignature | **Full** | L |
| A14 | Multi-repo (query paralel per repo, `mergeRepoLogs` berdasarkan waktu, key repo+id, user per repo, ref tak dikenal per repo, pemilih "Select Repository Commit", kolom/label Repository) | sama, per root | `repo.info` mengembalikan daftar roots (workspace dir + nested repo yang ditemukan + `extraRoots`). Merge di `shared/multiRoot.ts` | **Adapted**: satu workspace Paseo = satu directory. Root tambahan perlu discovery/setting (lihat Open Question 2) | L |
| A15 | Ingat filter branch per repo (default `['HEAD']`, kosong = semua, ikut rename branch) | – | `Settings(d)` map `root → branches[]` | **Full** | S |
| A16 | Persistensi sesi log (tab aktif, tab log, bookmark, filter/opsi/fragment/selection per view) | – | `tab.state` (zod schema, versi) untuk data per panel. Bookmark di `Settings(h)` | **Full** | M |
| A17 | Compare with '<branch>' (editor dengan dua log bertumpuk: "In <b>, not in <cur>" / sebaliknya, split 50/50 min 23%, tanpa branches pane, chip Branch, dan tombol +; tombol "Show Branch Diff"; auto-update) | `git log cur..b`, `git log b..cur`; `git diff b cur` | `Panel compare` (identity `${from}..${to}`), dibuka dengan `placement:'beside'`. Dua `LogView` dengan id `:incoming`/`:outgoing`. Show Branch Diff memakai `ChangesView` sendiri (`RPC changes.revisions`) | **Adapted**: "editor tab" diganti tab workspace. Tree diff dua revisi harus dirender sendiri | L |
| A18 | Dialog rentang commit (review commit unmerged setelah branch dihapus; Restore/Close; No commits/spinner/error) | `git log <from>..<to>` (limit 2000) | Modal + FlatList | **Full** | S |

### B. Branches pane

| # | Feature | Git command | Paseo mapping | Feasibility | Cx |
|---|---|---|---|---|---|
| B1 | Panel Branches + toggle Hide (chevron-left) / Show (chevron-right di filter bar), aksi `vcs.log.showBranches` | – | SplitPane panel + `addAction git.log.showBranches` | **Full** | S |
| B2 | Node HEAD (Current Branch); disembunyikan saat search | `git log HEAD` | `shared/branchTree.ts` + `Tree` | **Full** | S |
| B3 | Grup Local (expanded) | `for-each-ref refs/heads` | `RPC branches.list` | **Full** | S |
| B4 | Grup Remote › <remote> › folder (skip `<r>/HEAD`) | `for-each-ref refs/remotes` | sama | **Full** | S |
| B5 | Grup Tags (urut versi terbaru dengan Intl.Collator numeric; default collapsed; tampil setelah branch dimuat) | `for-each-ref refs/tags` | sama. `Intl.Collator` tersedia di Hermes/web | **Full** | S |
| B6 | Pengelompokan prefix `feature/x` (rank current → favorite → folder → lainnya; folder current di-expand) | – | `shared/branchTree.ts level()` | **Full** | M |
| B7 | Ikon per node (commit, tag, current-branch, star, branch, folder, swatch repo) | – | Icon Lucide (`GitCommit`, `Tag`, `GitBranch`, `Star`, `Folder`) + swatch View. Ikon current-branch kustom memakai inline `{svg}` | **Adapted**: Lucide dipakai sebagai pengganti ikon IntelliJ | S |
| B8 | Marker "current" | `git symbolic-ref HEAD` | Text muted | **Full** | S |
| B9 | Marker incoming ↙N / outgoing ↗N (cap 99+), tooltip, dijumlah antar repo | `for-each-ref %(upstream:track)`; `git rev-list --count <b>@{push}..<b>` | Detail di row. Tooltip buatan sendiri (hover web) | **Full** (tooltip **Adapted**) | M |
| B10 | "Remote changes available to fetch" (cek incoming tanpa fetch, interval 15 menit, dimatikan di read-only) | `git ls-remote --heads --refs -- <remote> refs/heads/<b>…` (GCM_INTERACTIVE=never) | `RPC branches.incoming` + timer di server (setting interval) | **Full** | M |
| B11 | Daftar repo parsial "(repoA, repoB)" + tooltip per repo | – | Row detail + tooltip | **Full** (tooltip **Adapted**) | M |
| B12 | Favorites (default main/master, disimpan per project+repo, linked worktree ikut repo utama) | – | `Settings(h)` map `commonDir → favorites[]\|null` | **Full** | M |
| B13 | Search "Branch or tag" (substring, folder dipertahankan, expand state terpisah, "No matching branches") | – | TextInput (client/ui) + `filterBranchTree` | **Full** | S |
| B14 | Toolbar: New Branch… (dialog lengkap: saran nama, prefix, Repository, Checkout branch, overwrite + konfirmasi, validasi check-ref-format) | `git check-ref-format --branch`; `git branch [--force] [--no-track] -- n start` / `git switch -c\|-C n start` | Toolbar vertikal (IconButton) + Modal `NewBranchDialog` + `RPC branch.create` | **Full** | L |
| B15 | Toolbar: Update Selected (fetch sekali per remote, ff non-current, `merge --ff-only` di worktree, current mengikuti updateMethod, ringkasan) | `git fetch -- <r>`; `git fetch . refs/remotes/o/b:refs/heads/b`; `git merge --ff-only`; `git pull [--rebase]` | `RPC branch.update` (via `SUB op.progress`) + toast ringkasan | **Adapted**: toast tidak punya tombol aksi ("Open Worktree X"), diganti Modal ringkasan | L |
| B16 | Toolbar: Delete Branch (alur worktree, remote + "delete tracking branch", multi-repo rollback, notifikasi Restore/View Commits/Delete Tracked Branch) | `git branch -d/-D`; `git worktree remove`; `git push <r> --delete <b>`; restore `git branch -- b tip` + config upstream | `RPC branch.delete/restore/deleteRemote` + Modal konfirmasi + "Undo bar" sendiri | **Adapted**: notifikasi interaktif menjadi banner in-panel (toast tanpa tombol) | L |
| B17 | Toolbar: Navigate Log to Selected Branch (warning "'<ref>' was not found in the log") | `git rev-parse <ref>` | `goToRef` | **Full** | M |
| B18 | Toolbar: Add/Remove Favorites | – | IconButton toggle | **Full** | S |
| B19 | Toolbar: Fetch (semua remote, `--append`, tag mode, "Fetching…") | `git fetch --progress [tags] [--append] -- <r>` | `RPC remote.fetch` + `SUB op.progress` | **Full** | S |
| B20 | Toolbar: Group by Repository (repo dikelompokkan per direktori, nama digabung) | – | Toggle + `buildRepositoryBranchTree` | **Full** (bergantung A14) | L |
| B21 | Toolbar: Refresh | for-each-ref | invalidate query | **Full** | S |
| B22 | Expand All / Collapse All (mempertahankan ancestor row terpilih) + Mod+=/Mod+- | – | IconButton + `useActionHandler` scope `git-branches` | **Full** | S |
| B23 | Default expansion (semua grup, remote, dan path current) | – | Tree state | **Full** | S |
| B24 | Seleksi single/multi (Ctrl/Shift), sinkron dengan filter, `branchClickFilters` | – | Pressable; modifier dibaca dari `nativeEvent` di web (cast). Di native ada mode seleksi lewat long-press | **Adapted** (native tanpa modifier key) | M |
| B25 | Double-click/Enter memfilter log (short ref name unambiguous, branchTargets per repo) | `git log <refs…>` | Double-click dideteksi di `web.ts` (event `dblclick`) atau via timestamp onPress. Enter lewat action | **Adapted** (tidak ada onDoubleClick di RN) | M |
| B26 | Copy nama ref (Mod+C) | – | `useActionHandler` + `copyText` | **Full** | S |
| B27 | Context menu branch current (New Branch from, New Worktree from, Show Diff with Working Tree, Update/Update Selected, Push…, Tracked Branch ›, Rename…, Favorites, Show History) | push: `git push --progress --porcelain`; `git diff <rev>` | `Menu` (nested submenu) + dialog/RPC terkait | **Adapted**: menu klik kanan buatan sendiri | L |
| B28 | Context menu local non-current (Checkout, Checkout and Update, Open Existing Worktree, New Branch/Worktree from, Checkout and Rebase onto, Compare with, Show Diff with WT, Show History, Rebase onto, Merge into, Update, Push, Tracked Branch, Rename, Favorites, Delete; hint detached) | `git switch --no-guess b`; `git switch b && git rebase base`; `git rebase b`; `git merge --no-edit b` (dibungkus stash) | `Menu` + `RPC branch.*` | **Adapted** (menu) | XL |
| B29 | Context menu remote branch (Checkout tracking + dialog Rebase onto Remote/Drop Local Commits + nama baru; Pull into using Rebase/Merge; Delete remote) | `git switch -c n --track o/n` / `-C`; `git rebase o/n n`; `git pull [--rebase\|--no-rebase] r b` | `Menu` + Modal | **Adapted** | L |
| B30 | Dialog Rename… (Unset upstream, ikut rename filter dan recent) | `git branch -m -- a b`; `git branch --unset-upstream -- b` | Modal | **Full** | M |
| B31 | Context menu tag (Checkout detached, New Branch/Worktree from, Compare with Current, Diff WT, Show History, Merge into Current, Delete + Restore/Delete on Remote(s), Push to <remote> atau submenu "Push Tag" bila ≥6) | `git switch --detach refs/tags/t^{commit}`; `git update-ref -d`; `git push --porcelain -- r refs/tags/t:refs/tags/t` | `Menu` | **Adapted** | M |
| B32 | Context menu node Remote: "Manage Remotes…" | `git remote -v / add / remove / set-url` | Modal `ManageRemotesDialog` + `RPC remote.*` | **Full** (dialog dibuat sendiri) | S |
| B33 | Context menu merged branch multi-repo (label "Current", Rollback/Don't Rollback) | per repo, berurutan + rollback `update-ref` | `Menu` + Modal rollback | **Adapted** (bergantung A14) | XL |
| B34 | Menu ber-scope repo lain (focusRepo lalu aksi) | – | RPC selalu membawa `repo` eksplisit, jadi focusRepo tidak diperlukan | **Adapted** (disederhanakan) | M |
| B35 | Menu read-only (log eksternal): hanya Show in Git Log + Copy | – | `Menu` | **Full** | S |
| B36 | Dialog checkout: untracked files, Smart/Force/Don't Checkout, Worktree Conflict (Checkout Anyway/Open Existing), Restore failed (Show Stashes), Resolve Conflicts… | `git read-tree --dry-run -m -u HEAD t`; `git switch [--discard-changes] [--ignore-other-worktrees]`; `git stash push/pop` | Modal + `RPC branch.checkout {mode}` (two-phase: preflight → konfirmasi → run). Resolve Conflicts membuka `paseo/changes` | **Adapted**: Paseo tidak punya merge resolver 3-way dan Shelf | L |
| B37 | Empty/loading (tree ≥4096 ref dibangun di Worker, tree lama dipertahankan) | – | Tree dibangun di server (`branches.list` mengembalikan tree siap pakai) atau di-chunk lewat `InteractionManager` | **Adapted** (tidak ada Web Worker di plugin) | S |
| B38 | Subversion lines (trunk/branches/tags, Switch) | – | – | **N/A**: plugin khusus Git | M |

### C. Filter bar & toolbar

| # | Feature | Git command | Paseo mapping | Feasibility | Cx |
|---|---|---|---|---|---|
| C1 | Chevron "Show Branches" | – | IconButton | **Full** | S |
| C2 | Field "Text or hash" (debounce 300ms, prefix hash ≥4 hex, folding non-ASCII, re-sync dari luar) | `git log --format=%H --no-show-signature --no-follow --fixed-strings --grep=T [--regexp-ignore-case] --end-of-options <tips>` ∪ prefix hash | TextInput + `filters.text` | **Full** | M |
| C3 | Toggle `.*` Regex (multi-line, error "invalid regular expression") | in-process (JS `RegExp` dengan flag `m`/`i`) pada `%B` | Pressable toggle di dalam field. Regex dievaluasi di server pada full message | **Full** (dialek regex JS, bukan regex_lite) | S |
| C4 | Toggle `Cc` Match Case | ± `--regexp-ignore-case` | Pressable toggle | **Full** | S |
| C5 | Ctrl+L fokus bergantian filter ↔ list | – | `addKeybinding Ctrl+L` + ref focus | **Full** | S |
| C6 | Chip Branch + BranchFilterPopup (search, HEAD, Favorites, Local/Remote collapsible, check, highlight, "No matching branches", Select…) | rev-parse; `rev-list A..B` | Chip + `Popover` + Tree | **Adapted** (popover buatan sendiri) | M |
| C7 | Dialog "Filter by Branch" (multi, pattern regex `^(?:x)$`, exclusion `-x`, range `..`, recent) | `git rev-list <tips> ^<excl>`; `A..B` | Modal `ChooseManyDialog` (checkbox buatan sendiri + TextInput kustom) | **Full** | M |
| C8 | Chip User + menu (Select…, me, Recent, maks 30 author) + dialog "Filter by User" (custom input); match exact-normalized | `git -c i18n.logOutputEncoding=UTF-8 log --all --format='%aN <%aE>'` (cache 5 menit); `git config user.email/user.name` | Chip + `Menu` + Modal. Filter dijalankan di server (JS) | **Full** | M |
| C9 | Chip Date + preset (24h/7d/30d/Last Year) + dialog From/To (validasi, To inklusif) | `--since-as-filter=@s --until=@s` atau filter JS pada `%ct` dengan parent rewriting | Chip + `Menu` + Modal. Input tanggal berupa TextInput `YYYY-MM-DD` dengan validasi | **Adapted**: tidak ada date picker native | S |
| C10 | Chip Paths: Select… (textarea, "One path per line", Mod+Enter, error di luar repo), Select in Tree… (tree checkbox lazy, .git disembunyikan), Recent, All; multi-repo menjadi PathsFilterPopup (Only/All/None, search repo) | `git log --format=%H … -- ':(literal)p'` (`--stdin` bila argv > 8KB) | Modal textarea (TextInput multiline) + Modal tree (`RPC fs.ls`) + `Popover` repo list | **Adapted** (popover/textarea resizable tidak didukung) | L |
| C11 | Overflow "More Filters" (ResizeObserver) | – | `onLayout` per chip + chevron `Menu` | **Full** | S |
| C12 | Bookmarked Commits (dropdown, lompat, F3/F11, mnemonic Alt+F3/Ctrl+F11, tetap tampil saat collapse) | – | `Settings(h)` map `root → {sha: {summary, mnemonic?}}` + `Menu`. Mnemonic chooser di Modal | **Adapted**: sistem bookmark global IDE tidak ada, jadi store milik plugin | M |
| C13 | Open Another Log Tab (+): In Tool Window (Log N), In Editor, External Repository… | `git -C <path> rev-parse` | In Tool Window = tab internal. In Editor = `workspaceLayout.open({panelId:'git-log/log', params})`. External = Modal input path (TextInput; tidak ada folder picker) + validasi server | **Adapted** | M |
| C14 | Recent Filters (jam; 10 snapshot + 10 per field; label " · " / "All commits") | – | `Settings(h)` per root + `Menu` | **Full** | S |
| C15 | Refresh (Cmd+R/Ctrl+F5; invalidate signature cache) | – | IconButton + action `git.log.refresh` | **Full** (Mod+R di web bentrok dengan reload browser, jadi default Mod+Shift+R bisa di-rebind) | S |
| C16 | Tombol Cherry-Pick (enabled = canApplyCommits; disembunyikan di read-only/history) | lihat F11 | IconButton | **Full** | M |
| C17 | Graph Options › Sort (By Commit Date / Topologically / Incoming Commits First) | `--date-order` / `--topo-order` / topo + resort Bek di JS | `Menu` radio | **Full** (port `bek` ke shared) | M |
| C18 | Graph Options › First Parent | `--first-parent` | `Menu` check | **Full** | S |
| C19 | Graph Options › No Merges (parent di-rewrite) | `--no-merges` / proyeksi JS | `Menu` check | **Full** | S |
| C20 | Graph Options › Linearize Merges (memaksa sort=standard) | – | `Menu` check + `shared/graph/linearize.ts` | **Full** | L |
| C21 | Graph Options › Collapse/Expand Linear Branches | – | `Menu` item + `collapseLinear` | **Full** | L |
| C22 | View Options › Show (Compact References, Tag Names, Long Edges, Commit Timestamp, References on the Left, Details, Repository) | – | `Menu` check | **Full** | M |
| C23 | View Options › Columns (Author, Date, Hash, Signature, GitHub Commit Checks, Column Headers, Column Dividers) | Signature `%G?…` | Submenu `Menu` | **Full** (GitHub Checks lihat D13) | M |
| C24 | View Options › Highlight (My Commits, Merge Commits, Current Branch) | `git config user.*` | `Menu` check | **Full** | S |
| C25 | Highlight Not Cherry-Picked (source dari filter/range/"Select Source Branch"; spinner "Comparing Branches…"; notifikasi auto-stop & error) | `git cherry --no-abbrev <t> <s>` + `git log --left-right --no-merges -z --format=%m%H%x00%an%x00%ae%x00%at%x00%B t...s --` | `RPC log.notCherryPicked` + spinner (ActivityIndicator RN) + toast | **Full** | L |
| C26 | Go to Hash/Branch/Tag (Mod+F; chooser "Enter hash or branch/tag name" dengan saran; seek; kosongkan filter bila tersembunyi; lalu set branches=[id]; "Select Repository Commit"; warning not found) | `git rev-parse --verify <rev>^{commit}`; seek | Modal chooser (TextInput + FlatList saran dari refs) + `RPC log.resolve` | **Full** | M |

### D. Commit table & graph

| # | Feature | Git command | Paseo mapping | Feasibility | Cx |
|---|---|---|---|---|---|
| D1 | List virtual (ROW 26px, overscan 8, prefetch saat sisa < 1 page, baris "Loading…" + spinner, tombol "Load Newer Commits") | – | FlatList (client/ui) + `getItemLayout`, `windowSize`, `onEndReached` | **Full** | M |
| D2 | Kolom Commit: graph + ikon bookmark + subject (issue linkify) + ref labels (kanan/kiri) | `%s`; decorations `for-each-ref` | `CommitRow` (View/Text). Issue link lewat `Linking.openURL` (pola issue dari setting) | **Full** | M |
| D3 | Ref labels: warna per jenis (HEAD/local/remote/tag), compact "origin & main", HEAD disembunyikan, tag tanpa nama menjadi satu ikon + daftar | – | `shared/refLabels.ts`. Warna: HEAD=statusWarning, local=statusSuccess, remote=accent, tag=foregroundMuted | **Adapted** (token diganti karena hanya 11 token yang tersedia) | M |
| D4 | Subject HEAD tebal, merge diredupkan, commit yang sudah di-pick diredupkan | – | fontWeight 600 / foregroundMuted | **Full** | S |
| D5 | Tooltip commit (full message + metadata, delay, hilang saat scroll atau pointer keluar 120ms) | `git log -1 --format=%B` | Pressable `onHoverIn/Out` + overlay View absolut. Di native lewat long-press → Modal | **Adapted** (tidak ada tooltip host) | S |
| D6 | Kolom Author (130px, mailmap `%aN`, title `Name <email>`, bold untuk My Commits) | `%aN %aE` | Text | **Full** | S |
| D7 | Kolom Date (140px; "Moments ago", "N min ago", "Today HH:MM", "Yesterday", numerik; author/committer time; pattern override) | `%at`/`%ct` | `shared/dateFormat.ts` (Intl) | **Full** | S |
| D8 | Kolom Hash (72px, mono, default off) | `%h` | Text mono (`Platform.select`) | **Full** | S |
| D9 | Kolom Signature (ikon success/error/warning, tooltip signer/fingerprint, cache) | `git log --no-walk=unsorted --no-show-signature --no-notes --no-decorate -z --format=%H%x00%G?%x00%GS%x00%GK%x00%GF --stdin --` (hanya untuk commit dengan header `gpgsig`) | `RPC log.signatures` batch + Icon | **Full** | M |
| D10 | Kolom Repository (multi-root; swatch + nama; lebar otomatis 100–300 dari pengukuran) | – | Lebar dihitung via `onTextLayout` atau perkiraan char-width | **Adapted** (tidak ada canvas measure) | S |
| D11 | Column headers: reorder drag (threshold 4px, Esc), menu Move Left/Right/Reset Width/Hide Column, resize pasangan kiri-kanan (clamp 40–800, dbl-click reset), handle penuh di baris, Column Dividers | – | Header row + `PanResponder` untuk resize. Reorder lewat `Menu` Move Left/Right; drag reorder hanya di web (PanResponder). Lebar disimpan di `Settings(d)` | **Adapted** (drag native kasar; dbl-click via web.ts) | M |
| D12 | Urutan kolom default `[author,date,hash]`, kolom Commit flex min(220px,50%) | – | Settings | **Full** | S |
| D13 | Kolom GitHub Commit Checks | – (OpenIDEA: kontribusi plugin) | Opsional: `gh api repos/:o/:r/commits/:sha/check-runs` di server bila `gh` terpasang | **Adapted**/opsional: tidak ada extension point check provider | M |
| D14 | Seleksi baris: klik, Ctrl/Cmd toggle, Shift range dari anchor, klik kanan memilih dulu lalu menu; warna selected/inactive | – | Pressable + modifier (web) + mode long-press (native). Selected = surface2, inactive = surface1 | **Adapted** (native tanpa modifier) | S |
| D15 | Keyboard: Up/Down, Home/End, PageUp/Down 20, Shift+…; Left=Child, Right=Parent dengan chooser "Select Parent/Child Commit" + paging sampai parent termuat | – | `useActionScope('git-log')` + `useActionHandler` | **Full** (aktif hanya saat pane fokus; Explorer pakai `run` fallback) | M |
| D16 | Speed search type-to-find (badge, reset 1.5 detik, Backspace/Esc, subsequence per kata di kolom terlihat, fallback ke backend `speedSearch` bila query ≥2, F3/Enter/Shift+F3) | in-process / `RPC log.speedSearch` | Web: listener `keydown` di `client/web.ts` pada node list. Native: tombol search yang membuka TextInput mengambang | **Adapted** (action system tidak menangkap karakter bebas) | M |
| D17 | Copy baris terpilih (TSV + MIME `application/x-openidea-vcs-commits`) | – | `copyText(tsv)` lewat action Mod+C | **Adapted**: MIME kustom tidak didukung, hanya teks | S |
| D18 | Highlight current branch (latar baris reachable dari HEAD; mati bila filter = HEAD) | `git rev-list HEAD` (set, inkremental) | Flag `onCurrentBranch` dari `log.page`. Latar memakai surface1 | **Full** | S |
| D19 | Empty/error state ("No commits yet", "No commits match the filters", error penuh / banner role=alert, error per repo) | – | View | **Full** | S |
| D20 | Pipeline graph: graphCommit → collapseLinear → linearizeMerges → pruneFilteredEdges → computeGraph (GraphLayoutBuilder, LaneSlots, inkremental per halaman) → hideLongEdges(30) → compactLanes → straightenLaneChanges | `--parents` / proyeksi parent rewriting (dashed) | Port murni ke `shared/graph/*` (tanpa Node/React), dihitung di client dengan memo per halaman | **Full** | XL |
| D21 | Render graph: x=7+lane*14, half-segment up/down, node r=3.8, HEAD ring r=5 + dot r=2.5, dashed "2 2", panah chevron long-edge, stroke 1.4/2.8 | – | `GraphCell` berbasis View: segmen = View rotasi (`transformOrigin`, RN 0.81), node = View bulat, dashed = rangkaian View kecil, panah = 2 View rotasi | **Adapted** (tanpa SVG native; visual mendekati) | L |
| D22 | Warna lane (8 warna, FNV-1a dari owner branch, counter bila tanpa ref) | – | `shared/graph/colors.ts`. Palet 8 warna diturunkan dari accent + status* + 4 hue rotasi accent, disesuaikan dengan luminance surface0 | **Adapted** (token theme tidak punya palet kategorikal) | S |
| D23 | Interaksi graph: hover edge menebalkan rantai linear + node r=6; title edge ke commit yang belum dimuat ("Commit is outside the loaded history"); klik panah long-edge untuk navigasi; klik edge untuk expand/collapse fragment; klik node "Collapse or expand this branch"; label "Shallow history boundary"; hit target dinonaktifkan saat scroll | – | Hit-test manual: `onPress` pada GraphCell, lalu koordinat `locationX/Y` dicocokkan ke segmen terdekat (jarak ≤5px). Hover edge hanya di web (`onHoverIn` + `onPointerMove` → hit-test) | **Adapted** (tidak ada hit area per path SVG) | L |
| D24 | Collapse/Expand Linear Branches & Linearize Merges (fragment expanded/collapsed/merges, `*`) | – | Graph state di `tab.state` | **Full** | XL |
| D25 | Long Edges off (stub 2 baris + panah + targetRow) | – | `hideLongEdges` | **Full** | M |
| D26 | Reveal commit dari tempat lain (blame/Show Current Revision/Open in Git Log; seek → clear filter → paging; prefix hash; preselect file) | `git rev-parse` | Panel param `sha` (retargeting hint, tidak masuk identity) + `revision` prop. Command Center "Git: Show Commit" | **Full** (sumber blame Paseo belum ada, jadi hanya lewat param/command) | M |
| D27 | Dim commit yang sudah di-pick (C25) | – | styling | **Full** | S |

### E. Details pane

| # | Feature | Git command | Paseo mapping | Feasibility | Cx |
|---|---|---|---|---|---|
| E1 | Empty state "Select a commit to view changes" (+ "No changes" di file history) | – | View | **Full** | S |
| E2 | Split files/message (60%, min 60px; key tersimpan; File History horizontal 30/32) | – | SplitPane | **Adapted** (splitter sendiri) | S |
| E3 | Changed files commit tunggal (vs first parent, rename, symlink, root vs empty tree 4b825dc…) | `git diff-tree -r -M --raw -z --no-ext-diff --no-textconv <p> <c>` / `--root` | `RPC changes.commit` | **Full** | M |
| E4 | Multi-select combined ("N files in M commits", oldest first, prefix repo; message compact) | `git log --format=%x00%H --name-status -z` | sama, `mode:'combined'` | **Full** | M |
| E5 | Merge commit: intersection perubahan, "Show Changes from Parents", node "Changes to <hash8> <summary>", "No merge conflicts", dropdown All Parents/Parent N | `git diff --raw -z -M <parent> <c> --` per parent | `mode:'merge'` + `Menu` dropdown | **Full** | L |
| E6 | Group by Directory (folder + count + stats agregat / flat dengan dir) | – | Tree | **Full** | S |
| E7 | Show lines added/deleted (+/−, per pasangan revisi satu numstat, binary 0, skip pathspec bila >16000 karakter) | `git diff --numstat -z -M --no-ext-diff --no-textconv a b [-- paths]` | `RPC changes.numstat` | **Full** | M |
| E8 | Baris file (ikon per ekstensi, overlay symlink, warna kind, rename-from, tooltip old → new) | – | Icon Lucide generik (`File`, `FileCode`, `FileText`, …) + warna status* | **Adapted** (ikon per ekstensi terbatas) | S |
| E9 | Toolbar files (Show Diff, Create Patch, Copy as Patch, Revert Selected, Show Only Affected, View Options, dropdown parent, count + stats, Maximize Message, Expand/Collapse All) | – | Toolbar IconButton | **Full** | M |
| E10 | View Options (Group By, Show lines, Show Changes from Parents, Show Diff Preview, Diff Preview Location Editor/Right/Bottom) | – | `Menu` | **Full** | S |
| E11 | Show Only Affected Changes (bila ada filter path) | – | toggle | **Full** | S |
| E12 | Embedded diff preview (55/45, 3-way untuk merge, "Select a file to preview its changes", lokasi Editor dengan delay 120ms) | `git diff a b -- p` / `git show rev:path` | `DiffView` sendiri (unified/side-by-side dari hunk `RPC changes.diff`). Lokasi Editor = `paseo/commit-diff {sha}` beside | **Adapted**: 3-way GitMergeDiff disederhanakan menjadi combined diff (`git diff-tree --cc`) | L |
| E13 | Interaksi tree: double-click/Enter membuka diff (chain F7/Shift+F7), F4 Jump to Source, Mod+C copy, multi-select, follow diff tab aktif, reveal file dari blame | – | Enter/dbl → DiffView/Modal; F4 → `paseo/file {path}`. Navigasi file berikutnya lewat Next/Prev di DiffView | **Adapted**: chain antar-tab editor dan follow-diff tidak tersedia | M |
| E14 | Show Diff (Mod+D; merge memakai git-merge-diff; di modal commit UI menjadi diff dialog) | `git show <rev>:<path>` dua sisi; submodule 160000 | DiffView di Modal besar atau panel `diff` milik plugin (identity repo+from+to+path) | **Adapted** | M |
| E15 | Compare with Local / Compare Before with Local (file) | `git diff <rev> -- <path>` (vs worktree) | DiffView | **Full** | S |
| E16 | Jump to Source / Open Repository Version (read-only) | `git show <after>:<path>` | Jump → `paseo/file`. Repo version → viewer read-only plugin (panel `revision-file`, teks mono + nomor baris) | **Adapted** (`paseo/file` hanya untuk working tree) | S |
| E17 | Create Patch… / Copy as Patch (file terpilih, per pasangan revisi, "Patch copied to the clipboard") | `git --literal-pathspecs diff --binary --full-index -M --no-color --no-ext-diff --no-textconv --src-prefix=a/ --dst-prefix=b/ -U3 --submodule=short a b -- paths` | `RPC patch.create {target:'file'\|'clipboard'}` + dialog F6 | **Full** | M |
| E18 | Apply Selected Changes (3-way) | `git diff --binary … from to -- p \| git apply --binary --whitespace=nowarn --no-ignore-whitespace --3way -` | `RPC changes.apply` | **Full** | M |
| E19 | Revert Selected Changes ("Nothing to revert", "Changes reverted") | `git diff -R` per commit (urutan dibalik), filter header, lalu `git apply --3way -` | `RPC changes.revert` | **Full** | M |
| E20 | Get from Revision (konfirmasi danger, hapus bila deleted) | `git show rev:path` → tulis / hapus | `RPC changes.getFromRevision` + Modal | **Full** | S |
| E21 | Extract Selected Changes (commit baru setelahnya; temp index; replay descendants; Undo) | `GIT_INDEX_FILE=tmp git read-tree id; git --literal-pathspecs restore --staged --source=parentTree --pathspec-from-file=- --pathspec-file-nul; git write-tree; git commit-tree …; git update-ref --no-deref -m … b new old` | `RPC rewrite.extract` + dialog pesan + undo banner | **Full** | XL |
| E22 | Drop Selected Changes (rebase replay, konflik bisa berhenti) | commit-tree replacement + `GIT_SEQUENCE_EDITOR="cp todo" git -c rebase.missingCommitsCheck=error rebase -i --no-autosquash --empty=keep <parent\|--root>` | `RPC rewrite.dropChanges` | **Full** | XL |
| E23 | Show History for File | `git log --follow` | buka tab history (A4) | **Full** | S |
| E24 | Message subject/body (body mono, hash 7–64 hex jadi link goToRef, issue link, full message lazy) | `git log -1 --format=%B` | `Text selectable` + parser link | **Full** | M |
| E25 | Meta: shortId (klik = copy), author <email> on date, "Committed by" bila beda, Parent/Merge of link, ref labels branch/tag | `%cN %cE %ct %P` | View | **Full** | S |
| E26 | Containing branches (link / "None"; batch 64, 4 paralel, cache 10k, invalidasi saat refs berubah) | `git for-each-ref --contains <sha> --format='%(if)%(symref)%(then)%(else)%(refname:lstrip=2)%(end)' refs/heads refs/remotes` | `RPC log.details` batch | **Full** (untuk repo besar perlu cache; lihat Gap 12) | M |
| E27 | Signature (label + signer + tooltip; kode G/U/B/E/N/X/Y/R; TTL 60 detik) | `%G? %GS %GK %GF` | `RPC log.signatures` | **Full** | M |
| E28 | Error state ("Could not load containing branches or signature details", error tree, spinner) | – | View | **Full** | S |
| E29 | Maximize Commit Message (dialog 960x720, multi commit, link menutup dialog lalu navigasi) | – | Modal scrollable | **Full** | S |

### F. Commit context actions & history rewrite

| # | Feature | Git command | Paseo mapping | Feasibility | Cx |
|---|---|---|---|---|---|
| F1 | Menu read-only (Copy Revision, Maximize/Copy Message, Show Repository at Revision, Show File at Revision, Go to Child/Parent) | – | `Menu` | **Full** | S |
| F2 | Aturan multi-seleksi (urut newest first; hide/disable; Compare Versions hanya untuk 2 commit; Squash hanya untuk multi; "Select a commit in the Git log") | – | `shared/commitMenu.ts` (pure) | **Full** | S |
| F3 | Copy Revision Number (Mod+Alt+Shift+C; multi dipisah spasi) | – | `copyText` + action | **Full** | S |
| F4 | Copy Commit Message / Copy Commit Subject (subject hanya via action) | `%B` / `%s` | `copyText` + Command Center | **Full** | S |
| F5 | Create Patch… commit (dialog: Base directory, Save to file / Copy to clipboard, encoding, Reverse, nama default ≤60 karakter; setelah simpan "Show it in Finder?") | `git diff --binary --full-index -M … [-R] <parent\|emptytree> <id> --` per commit (oldest first) | Modal + `RPC patch.create`. Path dari TextInput + saran default | **Adapted**: tidak ada file dialog/Browse, dan "Reveal in Finder" **N/A** (bisa diganti buka `paseo/files {reveal}`) | M |
| F6 | Cherry-Pick (oldest first, per repo, tolak merge, `-x` untuk commit di protected remote, plan resume `.git/openidea-cherry-pick.json`, empty skip/create, konflik → resolver, notifikasi) | `git cherry-pick [-x] <ids>`; `--skip` / `git commit --allow-empty` + `--continue`; `git for-each-ref --contains <c> refs/remotes` | `RPC commit.cherryPick` + `SUB op.progress`. Konflik ditampilkan di banner Operation (F31) + `paseo/changes` | **Adapted**: tidak ada conflict resolver 3-way, user diarahkan ke `paseo/changes`/editor | L |
| F7 | Checkout submenu (branch di commit + Revision '<short>') / Checkout Revision (detached; local changes/konflik/worktree conflict) | `git switch --detach <rev>` / `git switch <b>` | `Menu` + B36 | **Full** | M |
| F8 | Show Repository at Revision (dialog 1000px "Repository at <hash8>", tree lazy, Open Revision in Editor) | `git ls-tree -z -- <rev>[:<dir>]` | Modal + Tree + E16 viewer | **Full** | M |
| F9 | Show File at Revision (File History, historyPath setelah rename) | `git show <id>:<path>` | E16 viewer | **Full** | S |
| F10 | Compare Versions (tepat 2 commit dari repo sama; tab Compare file list; di File History langsung diff file) | `git diff --raw -z -M <old> <new> --` | Panel `changes` milik plugin (identity a..b) | **Full** | M |
| F11 | Compare with Local (commit vs worktree; di File History langsung diff file) | `git diff --name-status -z -M --no-ext-diff <rev> --` | sama | **Full** | M |
| F12 | Show in Git Log (dari File History) | – | pilih tab Log + reveal | **Full** | S |
| F13 | Reset Current Branch to Here… (dialog Soft/Mixed/Hard/Keep + summary + hint) | `git reset --soft\|--mixed\|--hard\|--keep <c> --` | Modal radio buatan sendiri | **Full** | M |
| F14 | Revert Commit (newest first, tolak merge, skip empty, konflik) | `git revert --no-edit <ids>`; `git revert --skip` | `RPC commit.revert` | **Full** | M |
| F15 | Undo Commit… (hanya HEAD; tolak bila ada operasi berjalan/merge/initial detached/protected; konfirmasi bila sudah di-push; pesan jadi draft) | `git reset -q --soft HEAD~1 --` / `git update-ref -d HEAD` | `RPC rewrite.undoCommit` | **Adapted**: pemilihan changelist **N/A** (Paseo tidak punya changelist). Pesan disalin ke clipboard / ditampilkan | M |
| F16 | Edit Commit Message… (F2/Shift+F6; tanpa rebase; commit-tree + replay + update-ref CAS; Undo) | `git cat-file commit`; `GIT_AUTHOR_*… git -c i18n.commitEncoding=… commit-tree`; `git rev-list --reverse --topo-order --ancestry-path`; `git update-ref --no-deref -m 'reword: …' b new old` | `RPC rewrite.reword` + F35 | **Full** | L |
| F17 | Fixup… / Squash Into… (siapkan "fixup!/squash! <summary>", buka commit UI, opsi Commit and Rebase autosquash) | `git commit -m 'fixup! …'` lalu rebase autosquash | Modal ringkas: pilih staged/all changes + pesan prefilled, lalu `RPC commit.create`, opsional rebase | **Adapted**: commit UI Paseo tidak bisa diisi dari plugin | M |
| F18 | Drop Commits (single/multi, konfirmasi + "Don't ask again", Undo) | `GIT_SEQUENCE_EDITOR="cp todo" git rebase -i --no-autosquash <base\|--root>` (pick/drop), preserve local changes via stash | `RPC rewrite.rebaseTodo` | **Full** | L |
| F19 | Squash Commits… (multi; dialog pesan gabungan, buang fixup!/squash!, dedupe) | rebase todo pick/squash + `exec git commit --amend --allow-empty --no-verify --quiet --cleanup=whitespace -F msg` | `RPC rewrite.rebaseTodo` + `shared/rebasePlan.ts` | **Full** | L |
| F20 | Interactively Rebase from Here… (range linear; autosquash/updateRefs memakai editor todo git; selain itu RebasePlanDialog; "Rebase finished" + Undo) | `git config --bool rebase.updateRefs`; `git rebase -i --no-autosquash <base\|--root>` | `RPC rewrite.rebasePlan` (ambil entries) + `RPC rewrite.rebaseTodo` | **Adapted**: mode "editor todo Git" diganti "Edit as Text" di dialog (tidak ada editor bridge) | XL |
| F21 | Rebase Plan Dialog (Move Up/Down per grup, Undo/Redo 50, Selected Commit Actions, Reset, grid aksi per baris termasuk Fixup -C/-c, Update Ref, multi-select, kanan: files + detail + textarea reword; validasi; Start Rebasing; Edit as Text; konfirmasi Cancel Rebase) | `commit_selection_changes` = E3/E4 | Modal 960px (full-screen di compact). Drag reorder diganti tombol Move dan shortcut Alt+↑/↓ | **Adapted** (tanpa drag-drop) | XL |
| F22 | Push All up to Here… | `git push <remote> <commit>:refs/heads/<branch>` | Modal Push (F32) dengan revision | **Full** | M |
| F23 | Branch '<name>' submenu per ref (>2 dikumpulkan di "Branches") / "Rebase '<head>' onto Selected Commit" | `git rebase <commit>` | `Menu` nested (memakai B27–B29) | **Adapted** (menu) | M |
| F24 | New Branch… dari commit (Mod+Alt+N) | B14 | B14 | **Full** | M |
| F25 | New Tag… (validasi, lightweight; "Created tag X on <hash>") | `git check-ref-format refs/tags/n`; `git tag -- n <c>` | Modal + `RPC tag.create` | **Full** (opsi annotated `-a -F -` bisa ditambahkan) | S |
| F26 | Go to Child / Go to Parent (chooser) | – | D15 | **Full** | M |
| F27 | View in Browser (`<base>/commit/<sha>`, Bitbucket `/commits/`, warning bila tak ada URL) | `git remote get-url <r>` | `Linking.openURL` + `shared/remoteUrl.ts` | **Full** | S |
| F28 | Toggle Commit Bookmark (F3/F11) + mnemonic (Alt+F3/Ctrl+F11) | – | action + C12 | **Adapted** (dukungan F-key di keybinding Paseo perlu diverifikasi) | S |
| F29 | Safety rewrite: operasi berjalan, bukan current branch, ada merge, protected branch, branch berubah; konfirmasi "already pushed"; Undo balloon aktif selama HEAD = after | `git merge-base HEAD <u>`; `git rev-list -n1 base..oldest`; undo `git update-ref -m undo ref before after` / `git reset -q --keep before` | `server/protect.ts` + preflight pada setiap RPC rewrite (mengembalikan `needsConfirm`) + Undo banner in-panel | **Adapted**: balloon diganti banner in-panel, karena toast tidak punya aksi | L |
| F30 | Commit message dialog generik (620px, textarea mono 8 baris, OK disabled bila kosong) | – | Modal + TextInput multiline | **Full** | S |
| F31 | Continue / Abort / Skip operasi (deteksi rebase-merge/apply, MERGE_HEAD, CHERRY_PICK_HEAD, REVERT_HEAD, BISECT, sequencer; "resolve all conflicts before continuing"; Stage and Continue; merge tidak bisa di-skip) | `git diff --cached --name-only -z --diff-filter=U`; `git add -u`; `git <op> --continue\|--abort\|--skip` | Banner Operation di atas log (dari `repo.info.operation`) + `RPC op.continue/abort/skip` | **Full** | M |
| F32 | Dialog Push…/Pull/Merge/Rebase (GitCommandDialog: repo, `git pull` verb, remote, branch, flag --no-ff/--ff-only/--squash/--no-commit/--no-verify, --rebase-merges/--keep-empty/--update-refs/--autosquash/--onto/--root, validasi kombinasi) | `git push --progress --porcelain …`; `git merge …`; `git rebase …`; `git pull …` | Modal dengan baris command preview mono | **Full** (dialog dibuat sendiri) | L |
| F33 | Rebase editor bridge (GIT_SEQUENCE_EDITOR/GIT_EDITOR = skrip yang menunggu IDE, commentChar \x01) | skrip shell | Tidak di-port. Aksi "edit"/"break" berhenti di sequencer, lalu banner F31 mengambil alih | **Adapted** | L |
| F34 | Dialog rentang commit / Restore branch | lihat A18, B16 | – | (gabungan: lihat A18/B16) | – |
| F35 | Undo infrastruktur (restore_head CAS) | `git update-ref -m undo <ref> <before> <after>` | `RPC history.undo {token}` | **Full** | M |

### G. Console

| # | Feature | Git command | Paseo mapping | Feasibility | Cx |
|---|---|---|---|---|---|
| G1 | Tab Console + action "Show Git Console" + tombol di notifikasi error | – | Tab internal + `addAction git.showConsole`. Tombol di notifikasi diganti teks "lihat Console" + banner error dengan tombol | **Adapted** (toast tanpa aksi) | S |
| G2 | Baris kind cmd/out/err/info, timestamp HH:MM:SS pada cmd, warna per kind, mono pre-wrap, selectable, ring 5000, normalisasi CRLF | – | Ring buffer di **server** (per repo root). `SUB console.stream` mengirim snapshot lalu baris live. Render FlatList + `Text selectable` | **Full** | M |
| G3 | Apa yang di-log: judul operasi, `git <sub> (<repo>)` remote, output streaming (progress disaring), info/err akhir, "No upstream branch, skipped", "cancelled", describeOperation | semua argv yang dijalankan | `server/git.ts` meng-tee setiap invocation (argv literal) + stdout/stderr ke buffer | **Full** (lebih jujur: argv literal) | L |
| G4 | Render ANSI SGR (stream per output) | – | `shared/ansi.ts` → span `Text` berwarna (warna ANSI dipetakan ke token + palet D22) | **Full** | M |
| G5 | Clear All (rail 28px, ikon trash) | – | IconButton + `RPC console.clear` | **Full** | S |
| G6 | Auto-scroll stickiness (≤8px dari bawah) | – | onScroll + `scrollToEnd` | **Full** | S |
| G7 | Copy selection Mod+C | – | `Text selectable` (native copy) | **Full** | S |
| G8 | Empty state "Git commands run by the IDE appear here." + aria-label | – | View | **Full** | S |
| G9 | Console dikosongkan saat ganti project | – | Buffer di-key per root | **Full** | S |

### H. Worktrees

| # | Feature | Git command | Paseo mapping | Feasibility | Cx |
|---|---|---|---|---|---|
| H1 | List/tree (flat untuk 1 repo, section per repo untuk multi; gabung berdasarkan main worktree; reload saat roots/branches berubah, last wins) | `git worktree list --porcelain` | Tab Worktrees + Tree + `RPC worktree.list` + `SUB repo.watch` (worktrees/) | **Full** | M |
| H2 | Kolom row (check current, nama folder bold untuk main, ikon lock/prunable, badge Submodule, branch/short HEAD/(bare), path truncated + tooltip, kolom review; lebar dari pengukuran) | – | Row View; lebar via onLayout max | **Full** (tooltip **Adapted**) | M |
| H3 | Type-to-search highlight folder + branch | – | sama dengan D16 | **Adapted** | S |
| H4 | Aturan multi-seleksi (satu repo, bukan main/prunable, tidak berisi project; remove tidak boleh locked; move/lock harus single) | – | `shared/worktrees.ts` | **Full** | S |
| H5 | Refresh | list | IconButton | **Full** | S |
| H6 | New Worktree… (toolbar/menu; row baru dipilih) | lihat H17 | Modal | **Full** | S |
| H7 | Remove Worktree(s) (konfirmasi, berurutan, Force Remove, "Cannot remove a worktree containing the open project.", cek server) | `git worktree remove [--force] -- <p>` | `RPC worktree.remove` + Modal | **Full** | M |
| H8 | Move Worktree… (folder picker, target `<folder>/<name>`, konfirmasi, target kosong diganti, error bila tidak kosong) | `git worktree move -- <p> <to>` | Modal TextInput path (+ saran parent) | **Adapted** (tidak ada folder picker) | M |
| H9 | Open in New Window (SSH/WSL remote window; disabled untuk prunable/bare) | – | Cari workspace Paseo dengan `directory`=path (`paseo.workspaces.list`) lalu `navigation.openWorkspace`. Bila belum ada, `paseo.workspaces.create` | **Adapted**: konsep "window" diganti workspace Paseo (lihat Q1) | M |
| H10 | Double-click/Enter membuka worktree | – | sama dengan H9 | **Adapted** | S |
| H11 | Lock/Unlock Worktree (toggle) | `git worktree lock\|unlock -- <p>` | RPC | **Full** | S |
| H12 | Prune Worktrees… | `git worktree prune --expire now` | RPC + Modal | **Full** | S |
| H13 | Context menu (Open in New Window, [Open review], New, sep, Lock/Unlock, Move, Remove, Prune; klik kanan memilih dulu) | – | `Menu` | **Adapted** | S |
| H14 | PR review badge (provider plugin) | – | Opsional: `gh pr list --head <b> --json title,url` | **Adapted**/opsional: tidak ada provider API | M |
| H15 | Error states (error list per repo di bawah tree, alert inline untuk mutasi, satu mutasi sekaligus, abaikan hasil bila project berganti) | – | View | **Full** | S |
| H16 | Action "Worktrees…" + entri menu "New Worktree from '<x>'…" + "Open Existing Worktree" (Checkout and Update/Rebase disabled) | – | `addAction git.worktrees`, `git.newWorktree` + Command Center + menu B27–B31 | **Full** | S |
| H17 | Dialog New Worktree (Repository, Check out searchable, Create a new branch auto-check + nama `<short>-wt`, Name default, Location default naik keluar dari project, Browse, preview path, catatan submodule) | `git for-each-ref`; `git worktree list --porcelain` | Modal + combobox buatan sendiri (TextInput + FlatList) | **Adapted** (Browse diganti TextInput) | L |
| H18 | Validasi dialog (pesan lengkap; tombol disabled) | – | `shared/validate.ts` | **Full** | S |
| H19 | Tombol Create and Open / Create; Cancel menjadi Skip Setup; status "Creating worktree…"; notifikasi sukses dan partial failure (12 baris terakhir); rescan roots | `git worktree add [--no-track] [-b n] [--detach] -- <path> <commitish>` | `RPC worktree.add` via `SUB op.progress` (signal = Skip Setup) | **Full** (notifikasi jadi toast + Modal detail) | M |
| H20 | Copy file `.worktreeinclude` (ignored/untracked, skip yang tracked di HEAD, tanpa overwrite, temp file, tolak symlink) | `git ls-files -z --cached --others --ignored --exclude-from=.worktreeinclude` | `server/worktreeInclude.ts` | **Full** | M |
| H21 | Edit/Create `.worktreeinclude` (template, banner editor "Return to New Worktree", "Add OpenIDEA Settings") | – | Tulis template, buka `paseo/file {path}`. Dialog menampilkan tombol "Lanjutkan setelah edit" | **Adapted**: banner editor **N/A**. Item "Add OpenIDEA Settings" diganti "Add Paseo settings" atau dihapus | M |
| H22 | Run setup script (argv[1]=path, cwd, timeout 300 detik, cancel, .ps1 lewat powershell, 12 baris terakhir) | spawn script | `spawnProcess` + `terminateProcess` | **Full** | M |
| H23 | Integrasi `worktree.create.after` / workspace Paseo (opsi "daftarkan sebagai workspace Paseo") | – | `server.addHook('worktree.create.after')` untuk invalidasi cache; opsional `paseo.workspaces.create({source:{kind:'worktree',…}})` | **Full** (nilai tambah) | S |

### I. "Git tab" (judul window, stripe, tab khusus mode modal/SVN)

| # | Feature | Git command | Paseo mapping | Feasibility | Cx |
|---|---|---|---|---|---|
| I1 | "Git" sebagai judul tool window/stripe (bukan tab konten); Git/SVN | – | Judul panel "Git" (`tab.setTitle`) + Header button "Git" (`addHeaderButton`, kind `menu`: Show Log, Fetch, Pull…, Push…, New Branch…, Worktrees…, Console) yang didaftarkan per workspace | **Full** | M |
| I2 | Local Changes tab (mode modal commit: Merge Conflicts / Changes / Unversioned) | `git status --porcelain` | Tab "Local Changes" yang membuka `paseo/changes` (tidak di-embed) | **Adapted**: Paseo sudah punya panel changes, dan tidak ada changelist | L |
| I3 | Stash tab (+count) / "Stashes and Shelves" | `git stash list/show/apply/pop/drop/clear` | Opsional: tab Stash (list + Apply/Pop/Drop/Clear) | **Adapted** (Shelf **N/A**: konsep IntelliJ) | M |
| I4 | Incoming (SVN), Subversion Working Copies Information | – | – | **N/A** (khusus Git) | – |
| I5 | Branch widget/popup ala IntelliJ (header) | – | Header button `popover` berisi branch list mini + aksi | **Full** (nilai tambah) | M |
| I6 | Workspace row badge ↑ahead ↓behind / dirty | `for-each-ref %(upstream:track)` | `addWorkspaceRowBadgeItem` | **Full** (opsional) | S |

### J. Settings & shortcuts

| # | Feature | Git command | Paseo mapping | Feasibility | Cx |
|---|---|---|---|---|---|
| J1 | Settings › Log (View Options: first reference/compactRefs, tag names, commit time, refs on left; Branches pane: update filter on single click; Visible columns) yang langsung tersinkron | – | `defineSettings('log-view', scope:'device')` + `addSettingsScreen` (SettingsSection/Switch). `useSettings` reaktif | **Full** | S |
| J2 | Opsi level aplikasi vs per-tab (APPLICATION_LOG_OPTION_KEYS vs sesi) | – | App-level di Settings(d). Per-tab di `tab.state` | **Full** | S |
| J3 | Workflow settings: protected branches ("master; main"), addCherryPickOrigin, emptyCherryPick (skip/create), confirmDropCommits, fetch tags mode (Auto/Sync/Always/Never), updateMethod (merge/rebase), Limit history N rows, incoming check interval, onPatchCreated, date format/pattern, issue link pattern, extraRoots | – | `defineSettings('git-workflow', scope:'host')`, juga dibaca server (`registerSettings`) | **Full** | M |
| J4 | Shortcut: Git window Mod+9, Go to Hash Mod+F, Refresh Mod+R/Ctrl+F5, Focus filter Ctrl+L, Copy revision Mod+Alt+Shift+C, Edit message F2/Shift+F6, New branch Mod+Alt+N, Child/Parent ←/→, Bookmark F3/F11 (+mnemonic), Show Diff Mod+D, Copy Mod+C, Expand/Collapse Mod+=/Mod+-, speed search F3/Shift+F3; konteks "fokus di git log" | – | `addAction` + `addKeybinding` + `useActionScope('git-log'\|'git-branches'\|'git-changes')`, `<Shortcut>` badge di menu | **Adapted**: Mod+R/Mod+F bentrok dengan browser/host (default diganti, bisa di-rebind); F-key perlu diverifikasi; shortcut tidak aktif di panel Explorer kecuali ada `run` fallback | M |
| J5 | Command Center items (Git: Show Log, Fetch, New Branch…, Go to Hash…, Show Console, Worktrees…) | – | `addCommandCenterItem({action})` | **Full** | S |
| J6 | i18n (en + id) | – | `defineTranslations` | **Full** | M |

---

## 2. Gaps (tidak bisa 1:1) dan adaptasinya

1. **Tidak ada tool window yang di-anchor di bawah.** Panel `git` dibuka dengan `placement split bottom` atau di Explorer. Toggle memakai action + keybinding.
2. **Tidak ada context menu klik kanan native.** Buat `client/ui/Menu` (overlay absolut, submenu flyout, separator, check/radio, disabled + hint, `<Shortcut>`). Pemicunya: `contextmenu` di web (`client/web.ts`), long-press di native, dan tombol "⋯" per baris/toolbar.
3. **Tidak ada SVG native untuk graph.** Graph digambar dengan View (segmen rotasi, `transformOrigin`). Dashed dibuat dari rangkaian segmen pendek, hit-test dihitung manual dari `locationX/Y`. Fallback opsional untuk lane lebar adalah `Icon {svg}` per baris (persegi, ≤64 KiB). HtmlFrame tidak dipakai karena fokus keyboard dan theme akan terputus.
4. **Tidak ada palet kategorikal pada theme.** 8 warna lane diturunkan dari accent/status* + rotasi hue, divalidasi kontrasnya terhadap surface0 (light/dark). Ref labels memakai status*.
5. **Tidak ada splitter, table, tree, tooltip, popover, checkbox, atau date picker.** Semuanya dibangun dengan View/Pressable/PanResponder. Date memakai TextInput `YYYY-MM-DD`. Tooltip hanya ada di web (hover); di native diganti long-press ke Modal.
6. **Modifier klik (Ctrl/Shift) dan double-click tidak di-type.** Di web, `nativeEvent` di-cast lewat `web.ts`. Di native dipakai mode seleksi long-press + checkbox, dan Enter/tombol "Open" menggantikan double-click.
7. **Speed search dan keystroke bebas tidak tertangkap action system.** Di web ada listener `keydown` pada node list (`web.ts`). Di native ada tombol search yang membuka TextInput mengambang.
8. **Toast tidak punya tombol aksi** (Undo, Restore, Show Git Console, Open Worktree). Gantinya `NotificationBanner` in-panel (stack, auto-expire) dengan tombol aksi. Toast hanya untuk konfirmasi singkat.
9. **Tidak ada diff viewer per-file / 3-way merge / conflict resolver.** `DiffView` dibangun sendiri (unified + side-by-side sederhana) dari hunk `git diff`. Merge memakai combined diff (`--cc`). Konflik diarahkan ke `paseo/changes` dan editor. `paseo/commit-diff {sha}` dipakai untuk "open whole commit".
10. **Tidak ada file/folder picker** (Create Patch, Move Worktree, External Repository, setup script, New Worktree location). Gantinya TextInput path dengan saran default, autocomplete dari `RPC fs.ls`, dan validasi di server.
11. **Konsep IDE yang tidak ada di Paseo:** changelist (Undo Commit ke changelist), Shelf, commit UI yang bisa diisi (Fixup/Squash Into), editor banner `.worktreeinclude`, Directory Mappings, bookmark global, Reveal in Finder, "window" baru, dan provider review PR/GitHub checks. Adaptasinya sudah ada di tabel. Bookmark dan favorites disimpan di settings plugin, provider opsional memakai `gh` CLI.
12. **Indexer in-process (gix + redb) tidak bisa di-port.** Gantinya index ringan di server: `git rev-list --topo-order|--date-order --parents <tips>` yang di-cache per `refsSignature` (Map di memori + LRU), metadata per halaman via `git log --no-walk=unsorted --stdin`, dan containing branches via `for-each-ref --contains` yang di-batch dan di-cache. Untuk repo sangat besar (>500k commit), walk awal bisa memakan beberapa detik: tampilkan halaman pertama lebih dulu dengan `--max-count` sementara index dibangun.
13. **Web Worker untuk tree besar tidak tersedia.** Tree dibangun di server.
14. **Bentrok shortcut** (Mod+R/Mod+F/F3/F11 di web, Mod+9 di Paseo): default diganti ke kombinasi yang aman, dan user bisa rebind di Settings → Shortcuts.
15. **Multi-repo:** workspace Paseo = satu direktori. Root tambahan perlu discovery atau setting `extraRoots` (lihat Q2). Selama itu belum ada, fitur yang bergantung padanya (Group by Repository, kolom Repository, PathsFilterPopup repo, merged branch menu, Select Repository Commit) baru aktif bila roots > 1.
16. **SVN** (Incoming, lines, Update Info, Working Copies): di luar scope.
17. **Shortcut di panel Explorer** tidak mendapat fokus pane. Action yang penting diberi `run` fallback yang menargetkan panel aktif terakhir.

---

## 3. Arsitektur

### 3.1 Layout file
```
paseo-git-log/
  paseo-plugin.json        { id:"git-log", name:"Git Log", requirements:{ paseo:">=0.20.3" } }
  package.json, tsconfig.json
  index.client.tsx         register panels (git, log, compare, changes, revision-file), actions,
                           keybindings, command center, header buttons (per workspace), settings screens, i18n
  index.server.ts          server.handle(semua RPC/SUB), registerSettings, addHook(worktree.create.after)
  shared/
    contracts/ repo.ts log.ts refs.ts details.ts changes.ts patch.ts branch.ts tag.ts remote.ts
               commit.ts rewrite.ts op.ts worktree.ts console.ts watch.ts fs.ts
    settings.ts            defineSettings: log-view(device), git-workflow(host), git-state(host: favorites, bookmarks, recent filters)
    model.ts               Commit, Ref, LogFilters, LogOptions, LogChange, BranchInfo, Worktree, OpResult
    graph/ layout.ts computeGraph.ts collapseLinear.ts linearizeMerges.ts pruneFiltered.ts
           hideLongEdges.ts compactLanes.ts straighten.ts colors.ts present.ts
    bek.ts (sort "Incoming first"), multiRoot.ts (mergeRepoLogs), refLabels.ts, refNames.ts (shortRefName/resolveRefName)
    branchTree.ts, commitMenu.ts, rebasePlan.ts, validate.ts (branch/tag/worktree), dateFormat.ts,
    search.ts (speed search), ansi.ts, remoteUrl.ts, i18n/{en,id}.json
  server/
    git.ts        runner: argv ['-c','core.quotepath=off','-c','color.ui=false',…], env LC_ALL=C, GIT_TERMINAL_PROMPT=0,
                  GIT_PAGER=cat, GIT_EDITOR=true, GIT_SEQUENCE_EDITOR=true, hapus GIT_DIR/GIT_WORK_TREE/GIT_INDEX_FILE;
                  --end-of-options, :(literal), --stdin bila argv>8KiB, retry index.lock, tee ke console, AbortSignal
    repo.ts       resolve root (rev-parse --show-toplevel --git-dir --git-common-dir --is-shallow-repository),
                  validasi cwd (realpath ∈ workspaces.list ∪ extraRoots ∪ external yang dibuka user), discovery nested roots
    state.ts      deteksi operasi (rebase-merge/apply, MERGE_HEAD, …), user.name/email
    logIndex.ts   rev-list --parents cache per refsSignature; visibility/parent-rewriting (dashed); sort standard
    log.ts        page/seek/stopAt, filter text/regex/user/date/paths/branches/ranges, speedSearch, users
    refs.ts branches.ts incoming.ts details.ts signatures.ts changes.ts diff.ts patch.ts cherry.ts
    ops/ checkout.ts branch.ts tag.ts remote.ts mergeRebase.ts cherryPick.ts revertReset.ts
         rewrite.ts (reword/extract/dropChanges/undo) interactiveRebase.ts stash.ts operation.ts
    worktree.ts worktreeInclude.ts setupScript.ts protect.ts watch.ts console.ts cache.ts
  client/
    panels/ GitToolWindow.tsx  LogPanel.tsx  ComparePanel.tsx  ChangesPanel.tsx  RevisionFilePanel.tsx
    shell/ TabStrip.tsx SplitPane.tsx NotificationBanner.tsx OperationBanner.tsx EmptyState.tsx
    log/ LogView.tsx FilterBar.tsx chips/{Branch,User,Date,Paths}.tsx BranchFilterPopup.tsx
         CommitList.tsx CommitRow.tsx GraphCell.tsx RefLabels.tsx ColumnHeaders.tsx SpeedSearch.tsx
    branches/ BranchesPane.tsx branchMenus.ts
    details/ CommitDetails.tsx ChangesTree.tsx CommitMessage.tsx DiffView.tsx
    console/ ConsoleView.tsx
    worktrees/ WorktreesPanel.tsx NewWorktreeDialog.tsx
    dialogs/ NewBranch Rename Reset NewTag CreatePatch Push Pull Merge Rebase RebasePlan CommitMessage
             ChooseMany ChooseRevision DateRange PathFilter RepositoryAtRevision ManageRemotes Confirm CommitRange
    ui/ Menu.tsx Popover.tsx Tree.tsx Checkbox.tsx Radio.tsx Button.tsx IconButton.tsx Tooltip.tsx Combobox.tsx Chip.tsx
    store/ logStore.ts (per-panel, useSyncExternalStore) queries.ts (TanStack keys) session.ts (tab.state schema)
    actions.ts headerButtons.ts commandCenter.ts theme.ts (palette, mono font, sizes)
    web.ts        contextmenu, dblclick, keydown (speed search), modifier keys; guard Platform.OS==='web'
```

### 3.2 RPC (shape ringkas ala zod)
Tipe dasar:
- `Repo = string` (absolute root)
- `Scope = { cwd: string; roots?: Repo[] }`

**Read:**
- `repo.info {cwd}` → `{ isGit, roots: [{root, gitDir, commonDir, shallow, head: sha|null, branch: string|null, detached, operation: 'merge'|'rebase'|'cherry-pick'|'revert'|'bisect'|null, user:{name,email}, remotes:[{name,url}], available:boolean, error?}] }`
- `log.page {scope, filters: LogFilters, query:{sort:'date'|'topo'|'standard', firstParent, noMerges}, skip, limit, seek?:{repo,id}, stopAt?:{repo,id}}` → `{ rows: CommitRow[], position, total|null, done, errors:[{repo,message}], refsSignature }`
  - `LogFilters = { branches: string[], branchTargets?: {ref,repo?}[], repositories?: Repo[], authors: string[], text, regex, matchCase, path: string|null, paths?: string[], range?: string|null, repoRanges?: Record<Repo,string>, date: {after?:number, before?:number, label}|null }`
  - `CommitRow = { repo, id, shortId, parents: string[], graphParents: string[], dashed: boolean[], boundaryParents: string[], authorName, authorEmail, authorTime, committerName, committerEmail, commitTime, subject, onCurrentBranch }`
- `log.refs {scope}` → `[{ repo, head:{commit,branch|null}, refs:[{name, full, kind:'local'|'remote'|'tag', commit}], remoteNames, signature }]`
- `log.users {scope}` → `string[]`
- `log.resolve {scope, rev}` → `[{repo, id, summary}]`
- `log.speedSearch {scope, filters, query, fields, after?}` → `{repo,id}|null`
- `log.details {items:[{repo,id}] (≤64)}` → `[{repo, id, message, committer, containingBranches: string[]}]`
- `log.signatures {repo, ids}` → `[{id, code, signer, key, fingerprint}]`
- `log.notCherryPicked {repo, target, source}` → `{ unpicked: string[] }`
- `log.range {repo, from, to, limit}` → `CommitRow[]` (dialog A18)
- `branches.list {scope}` → `{ branches: [{repo, name, remote, current, upstream?, ahead, behind, outgoing?, lastCommitMs, commit}], tags: [{repo, name, commit}] }`
- `branches.incoming {repo}` → `{ unfetched: string[], errors: [{remote, message}] }`
- `changes.commit {repo, ids, mode:'single'|'combined'|'merge'}` → `{ groups: [{parent: string|null, files: LogChange[]}] }`
- `changes.revisions {repo, from, to|'WORKTREE'}` → `LogChange[]`
- `changes.numstat {repo, from, to, paths?}` → `[{path, oldPath?, added, removed}]`
- `changes.diff {repo, from, to|'WORKTREE', path, oldPath?, combined?}` → `{ binary, hunks: [{oldStart, newStart, lines: [{t:' '|'+'|'-', s}]}] }`
- `file.atRevision {repo, rev, path}` → `{ text?: string, binary, size }`
- `tree.ls {repo, rev, dir}` → `[{name, kind:'tree'|'blob'|'commit', mode}]`
- `fs.ls {repo, dir}` → entries
- `worktree.list {scope}` → `[{repo, entries: Worktree[], error?}]`
- `rewrite.rebasePlan {repo, base}` → `{ entries: [{id, action, subject, message}], updateRefs, autosquash, problem? }`
- `remote.list {repo}`

**Write** (semua menerima `preflight?: boolean` + `confirm?: string[]` dan mengembalikan `OpResult = { ok, message, outcome?, needs?: {kind:'localChanges'|'untracked'|'worktreeConflict'|'localAhead'|'pushed'|'protected'|'unmerged', files?, detail}, conflicts?: string[], undo?: {kind, repo, ref, before, after}, reveal?: {repo,id} }`):
- branch: `checkout`, `create`, `delete`, `restore`, `deleteRemote`, `rename`, `update`, `merge`, `rebase`, `checkoutRebase`, `pull`, `push`
- tag: `create`, `delete`, `restore`, `push`, `deleteRemote`
- remote: `fetch`, `unshallow`, `add`, `remove`, `setUrl`
- commit: `cherryPick`, `revert`, `reset`, `create` (fixup/squash)
- rewrite: `undoCommit`, `reword`, `extract`, `dropChanges`, `rebaseTodo {repo, base|null, expected: string[], entries:[{id, action, message?}]}`
- changes: `apply`, `revert`, `getFromRevision`
- `patch.create {repo, ranges, reverse, target:{file:string}|'clipboard'}` → `{patch?: string, path?}`
- op: `continue`, `abort`, `skip`
- `history.undo`
- worktree: `add`, `remove`, `move`, `lock`, `unlock`, `prune`, `includeTemplate`
- stash: `list`, `apply`, `pop`, `drop` (opsional)
- `console.clear`

Operasi panjang (fetch/pull/push/update/cherry-pick/rebase/worktree add+setup) dijalankan lewat subscription supaya bisa di-stream dan dibatalkan.

**Subscriptions:**
- `repo.watch {cwd}` → `{ root, kind:'refs'|'head'|'index'|'worktrees'|'config'|'operation', signature }`. Server memakai fs.watch pada gitDir + commonDir dengan debounce 150ms. Handler async me-return cleanup.
- `console.stream {root}` → `{ type:'snapshot', lines } | { type:'line', line:{id,time,kind,text} } | { type:'clear' }`
- `op.run {opId, op: OpRequest}` → `{ type:'progress', line } | { type:'done', result: OpResult }`. Cancel dilakukan dengan menutup subscription (signal → `terminateProcess`).

### 3.3 State management
- **Client:**
  - `LogStore` per instance panel memegang `Map<tabId, LogView{filters, options, rows, done, error, selected, selection, anchor, fragments, generation, cherryHighlight}>`. Tab yang tidak tampil diparkir. Akses lewat `useSyncExternalStore` dengan selector.
  - Setiap request membawa `generation`; respons basi dibuang. AbortController dipakai saat tab ditutup atau filter berubah.
  - Data turunan (refs, branches, users, details, signatures, numstat) memakai TanStack Query dengan key `[root, refsSignature, …]`. Event `repo.watch` memicu invalidasi.
- **Persistensi:**
  - `tab.state` (zod, versi): daftar tab log, tab aktif, filter/opsi per-tab/fragment/selection, ukuran split, scroll anchor id.
  - `Settings(d)`: opsi level aplikasi, lebar kolom, ingatan branch per repo.
  - `Settings(h)`: workflow, favorites, bookmarks, recent filters per root.
- **Server:** stateless per request, kecuali cache LRU (log index, decorations, containing branches, signature TTL 60 detik), ring buffer console per root, dan timer incoming-check.

### 3.4 Graph rendering
- Pipeline D20 di-port murni ke `shared/graph` dan dijalankan di client secara inkremental per halaman (LaneSlots disimpan untuk append). Hasilnya `GraphRow { lane, width, up: Seg[], down: Seg[], node:{color, head, highlighted}, arrows }`.
- `GraphCell` (memo per `row + hoverKey + theme`) merender segmen sebagai View:
  - Vertikal: View `width=1.4`.
  - Diagonal: View `width=len`, rotasi `atan2` dengan `transformOrigin:'left center'`.
  - Dashed: n View kecil.
  - Node: View `borderRadius`.
  - HEAD: ring dengan `borderWidth 1.5` + dot.
- Batas lebar graph `calc(100% - min(120,50%))` dipotong lewat `overflow:'hidden'`.
- Hit-test dilakukan dari `locationX/Y` terhadap segmen. Hover hanya di web.

### 3.5 Virtualisasi
- `FlatList` (client/ui) dengan `getItemLayout` (ROW 26), `windowSize≈7`, `maxToRenderPerBatch 40`, `removeClippedSubviews` (native), `onEndReached` (threshold ≈ 300 baris) → `loadMore`. Baris "Loading…" dijadikan footer.
- Anchor scroll setelah reload: cari row id pertama yang masih ada (`survivingRowShift`), lalu `scrollToOffset`.
- Tabel lebar: kolom Commit fleksibel. Bila total lebar kolom tetap melebihi viewport, list dibungkus ScrollView horizontal (client/ui).
- Branch tree, Console, Worktrees, dan Changes tree memakai flatten + FlatList yang sama.

### 3.6 Resolusi repo dari workspace
1. Client membaca `const ws = useWorkspace(workspaceId, w => ({directory:w.directory, projectKind:w.projectKind, kind:w.kind}))`.
2. Bila `projectKind !== 'git'`, tampilkan A7. Kalau tidak, panggil `repo.info {cwd: ws.directory}`.
3. Server menjalankan `git -C cwd rev-parse --show-toplevel --git-dir --git-common-dir --is-shallow-repository`, lalu memvalidasi `realpath` terhadap `paseo.workspaces.list()` dan `extraRoots`. Discovery nested root dilakukan bila disetujui di Q2.
4. Semua RPC selanjutnya membawa `repo` (root absolut) yang sudah tervalidasi. Server menolak path di luar daftar yang diizinkan.
5. Worktree workspace Paseo memakai `commonDir` untuk favorites dan watch refs.

---

## 4. Milestones

| Milestone | Isi | Ukuran kasar |
|---|---|---|
| **M1: MVP read-only log** | Infrastruktur: scaffold, `server/git.ts`, `repo.info`, `repo.watch`, theme/palette, ui kit (Menu, Popover, Tree, SplitPane, Checkbox, Button, Chip). Shell: Panel `git` + TabStrip (A1–A8, A10, A12, A13, A15, A16), empty states. Branches pane read-only: B1–B13, B17, B18, B20–B26 (B20 bila multi-root), B35. Filter bar: C1–C11, C14, C15, C17–C24, C26. Tabel & graph: D1–D12, D14–D27 (D16 web dulu). Details: E1–E11, E13 (Jump to Source), E15, E16, E23–E29, plus E12 versi unified sederhana. File History tab (A4, A9). Settings J1/J2, Command Center J5 dasar | **XL** (≈ 5–7 minggu-orang; graph port + ui kit adalah bagian terbesar) |
| **M2: Branch & commit actions (non-rewrite)** | Branches: B14–B16, B19, B27–B34, B36, B10 (incoming). Commit: F1–F14, F22–F28, F31, F32, F35. Details: E14, E17–E20. Filter/toolbar: C12, C13 (+ panel `log` di editor), C16, C25. Tag ops, Manage Remotes, NotificationBanner + Undo/Restore, OperationBanner, `op.run` streaming, A17 Compare Branches, A18 | **XL** (≈ 4–5 minggu-orang) |
| **M3: History rewrite & interactive rebase** | `server/protect.ts`, preflight pushed/protected (F29), F15 Undo Commit, F16 Reword, F17 Fixup/Squash Into, F18 Drop, F19 Squash, F20 + F21 Rebase Plan Dialog (Move, Undo/Redo, grup fixup, autosquash, Edit as Text), E21 Extract, E22 Drop Selected Changes, F30, F33 (mode stop/continue) | **L–XL** (≈ 3–4 minggu-orang) |
| **M4: Console, Worktrees, Settings, Shortcuts** | Console G1–G9 (ring buffer server sudah dipasang sejak M2; di sini UI + ANSI). Worktrees H1–H23 (dialog, .worktreeinclude, setup script). Settings J3 lengkap + settings screen, J4 keybinding lengkap + scope, J6 i18n id/en. Git tab I1–I6 (header button menu, Local Changes → paseo/changes, Stash opsional, badge). Polish: speed search native (D16), D13/H14 via `gh` (opsional), multi-repo penuh (A14, B33) bila Q2 = ya | **L** (≈ 3 minggu-orang) |

Catatan: semua fitur di matrix punya milestone. Item **N/A** (A3 Update Info, B38, I4) tidak dijadwalkan.

---

## 5. Open questions (untuk user)

1. **Entry point & lokasi:** apakah Git tool window cukup sebagai satu workspace panel (dibuka sebagai split bawah atau di Explorer kanan), atau perlu juga screen global lintas workspace? Lalu, apakah "Open in New Window" untuk worktree boleh dipetakan ke "buka/daftarkan sebagai workspace Paseo"?
2. **Multi-repo:** cukup satu repo per workspace untuk v1, atau perlu discovery nested repo / setting `extraRoots`? Ini menentukan Group by Repository, kolom Repository, merged branch menu, dan rollback multi-repo.
3. **Scope operasi destruktif:** apakah semua operasi masuk (reset --hard, force delete branch, delete remote branch/tag, history rewrite, interactive rebase, extract/drop changes)? Apakah default protected branches "master; main" dan konfirmasi "already pushed" sudah sesuai, atau ada yang ingin di-gate di balik setting?
4. **Target platform:** desktop/web sebagai first-class (klik kanan, hover, modifier key, speed search via `web.ts`), dengan iOS/Android cukup versi compact read-only-plus? Atau mobile harus setara?
5. **Diff & konflik:** cukup memakai `paseo/commit-diff` + `DiffView` unified buatan sendiri, dengan konflik diarahkan ke `paseo/changes`? Atau perlu side-by-side/3-way merge viewer sendiri (menambah sekitar 2–3 minggu)?
---

## 6. Keputusan user (2026-12-11)

1. Multi-repo: **1 repo per workspace** di v1 (A14/B20/B33 dan kolom Repository ditunda).
2. Operasi destruktif: **semua masuk scope, dengan konfirmasi** (protected branches `master; main`, konfirmasi untuk commit yang sudah di-push).
3. Platform: **desktop/web utama**; mobile compact tetap fungsional.
4. Install: boleh set `pluginsEnabled=true` + `paseo reload` di daemon lokal saat M1 siap.
