import {
  type PluginWorkspacePanelProps,
  useRpc,
  useSubscription,
  useTabState,
} from "@getpaseo/plugin/client";
import { Loading, useToast } from "@getpaseo/plugin/client/ui";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { z } from "zod";
import { DEFAULT_FAVORITES } from "../shared/branchTree";
import {
  fetchRpc,
  type GitRef,
  type LogFilter,
  logFilterSchema,
  logPageRpc,
  refsListRpc,
  repoInfoRpc,
  repoWatchSubscription,
} from "../shared/contracts";
import { BranchesPane } from "./BranchesPane";
import { CommitDetails } from "./CommitDetails";
import { CommitTable } from "./CommitTable";
import { FilterBar } from "./FilterBar";
import { EmptyState, FONT_SIZE, type PressState, SplitPane } from "./ui";

const PAGE = 300;

const panelStateSchema = z.object({
  tab: z.enum(["log", "console", "worktrees"]),
  filter: logFilterSchema,
  branchesHidden: z.boolean(),
  sizes: z.array(z.number()),
  favorites: z.array(z.string()),
});
type PanelState = z.infer<typeof panelStateSchema>;

const DEFAULT_STATE: PanelState = {
  tab: "log",
  filter: { branches: ["HEAD"], text: "", regex: false, matchCase: false, sort: "topo", firstParent: false, noMerges: false },
  branchesHidden: false,
  sizes: [0.18, 0.54],
  favorites: DEFAULT_FAVORITES,
};

const TABS: { id: PanelState["tab"]; label: string }[] = [
  { id: "log", label: "Log" },
  { id: "console", label: "Console" },
  { id: "worktrees", label: "Worktrees" },
];

export function GitPanel({ theme, workspaceId, tab, layout }: PluginWorkspacePanelProps) {
  const c = theme.colors;
  const [state, setState] = useTabState(tab, panelStateSchema, DEFAULT_STATE);
  const patch = useCallback((p: Partial<PanelState>) => setState({ ...state, ...p }), [state, setState]);
  const setFilter = useCallback(
    (p: Partial<LogFilter>) => setState({ ...state, filter: { ...state.filter, ...p } }),
    [state, setState],
  );
  const [selectedSha, setSelectedSha] = useState<string | null>(null);
  const toast = useToast();
  const queryClient = useQueryClient();

  const getInfo = useRpc(repoInfoRpc);
  const getRefs = useRpc(refsListRpc);
  const getPage = useRpc(logPageRpc);
  const runFetch = useRpc(fetchRpc);

  const info = useQuery({ queryKey: ["git-log", workspaceId, "info"], queryFn: () => getInfo({ workspaceId }) });
  const isGit = info.data?.isGit === true;
  const refs = useQuery({
    queryKey: ["git-log", workspaceId, "refs"],
    queryFn: () => getRefs({ workspaceId }),
    enabled: isGit,
  });
  const log = useInfiniteQuery({
    queryKey: ["git-log", workspaceId, "log", state.filter],
    queryFn: ({ pageParam }) => getPage({ workspaceId, filter: state.filter, skip: pageParam, limit: PAGE }),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => (last.hasMore ? pages.length * PAGE : undefined),
    enabled: isGit,
  });

  const invalidate = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["git-log", workspaceId] });
  }, [queryClient, workspaceId]);
  useSubscription(repoWatchSubscription, { workspaceId }, invalidate);

  const fetchMutation = useMutation({
    mutationFn: () => runFetch({ workspaceId }),
    onSuccess: (r) => {
      if (r.ok) toast.show("Fetch finished", { variant: "success" });
      else toast.error(`Fetch failed: ${r.output}`);
      invalidate();
    },
    onError: (e) => toast.error(String((e as Error).message)),
  });

  const commits = useMemo(() => log.data?.pages.flatMap((p) => p.commits) ?? [], [log.data]);
  const logError = log.data?.pages.find((p) => p.error)?.error ?? (log.error ? String((log.error as Error).message) : null);

  const decorations = useMemo(() => {
    const map = new Map<string, GitRef[]>();
    for (const r of refs.data?.refs ?? []) {
      const list = map.get(r.commit) ?? [];
      list.push(r);
      map.set(r.commit, list);
    }
    return map;
  }, [refs.data]);

  const userName = info.data?.userName?.toLowerCase() ?? null;
  const userEmail = info.data?.userEmail?.toLowerCase() ?? null;
  const isCurrentUser = useCallback(
    (name: string, email: string) => (!!userEmail && email.toLowerCase() === userEmail) || (!!userName && name.toLowerCase() === userName),
    [userName, userEmail],
  );

  const onLocate = useCallback(
    (rev: string) => {
      const target = rev === "HEAD" ? refs.data?.headSha : refs.data?.refs.find((r) => r.name === rev)?.commit;
      if (!target) return;
      if (commits.some((cm) => cm.sha === target)) setSelectedSha(target);
      else toast.show(`${rev} is not in the loaded log. Clear filters or scroll to load more.`);
    },
    [refs.data, commits, toast],
  );

  const toggleFavorite = useCallback(
    (name: string) => {
      const has = state.favorites.includes(name);
      patch({ favorites: has ? state.favorites.filter((f) => f !== name) : [...state.favorites, name] });
    },
    [state.favorites, patch],
  );

  const header = (
    <View style={{ flexDirection: "row", alignItems: "center", height: 34, paddingHorizontal: 8, gap: 4 }}>
      <Text style={{ fontSize: FONT_SIZE, color: c.foreground, marginRight: 8 }}>Git</Text>
      {TABS.map((t) => {
        const active = state.tab === t.id;
        return (
          <Pressable
            key={t.id}
            onPress={() => patch({ tab: t.id })}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            style={(s: PressState) => ({
              paddingHorizontal: 8,
              height: 24,
              justifyContent: "center",
              borderRadius: 4,
              borderWidth: 1,
              borderColor: active ? c.border : "transparent",
              backgroundColor: active ? c.surface2 : s.hovered ? c.surface1 : "transparent",
            })}
          >
            <Text style={{ fontSize: FONT_SIZE, color: c.foreground }}>{t.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );

  let body: React.ReactNode;
  if (info.isLoading) body = <Loading />;
  else if (!isGit) {
    body = <EmptyState theme={theme} text="Version control is not configured" />;
  } else if (state.tab !== "log") {
    body = <EmptyState theme={theme} text={`${state.tab === "console" ? "Console" : "Worktrees"} arrives in milestone M4.`} />;
  } else {
    const table = (
      <View style={{ flex: 1, minWidth: 0 }}>
        <FilterBar
          theme={theme}
          filter={state.filter}
          onChange={setFilter}
          branchesHidden={state.branchesHidden}
          onShowBranches={() => patch({ branchesHidden: false })}
          onRefresh={invalidate}
          loading={log.isFetching}
        />
        {log.isLoading ? (
          <Loading />
        ) : logError && commits.length === 0 ? (
          <EmptyState theme={theme} text={logError} />
        ) : commits.length === 0 ? (
          <EmptyState theme={theme} text="No commits matching filters" />
        ) : (
          <CommitTable
            theme={theme}
            commits={commits}
            decorations={decorations}
            selectedSha={selectedSha}
            onSelect={setSelectedSha}
            isCurrentUser={isCurrentUser}
            onEndReached={() => {
              if (log.hasNextPage && !log.isFetchingNextPage) void log.fetchNextPage();
            }}
            loadingMore={log.isFetchingNextPage}
            authorWidth={layout.compact ? 100 : 150}
            dateWidth={layout.compact ? 110 : 140}
          />
        )}
      </View>
    );
    const details = <CommitDetails theme={theme} workspaceId={workspaceId} sha={selectedSha} />;
    const branches = (
      <BranchesPane
        theme={theme}
        refs={refs.data?.refs ?? []}
        favorites={state.favorites}
        activeRevs={state.filter.branches}
        onFilter={(rev) => setFilter({ branches: [rev] })}
        onToggleFavorite={toggleFavorite}
        onHide={() => patch({ branchesHidden: true })}
        onFetch={() => fetchMutation.mutate()}
        fetching={fetchMutation.isPending}
        onLocate={onLocate}
      />
    );
    if (layout.compact) {
      // Phones and narrow windows: one column, details below the list when a commit is selected.
      body = (
        <View style={{ flex: 1 }}>
          {table}
          {selectedSha ? <View style={{ height: "40%", borderTopWidth: 1, borderColor: c.border }}>{details}</View> : null}
        </View>
      );
    } else if (state.branchesHidden) {
      body = (
        <SplitPane
          theme={theme}
          sizes={[state.sizes[1] ?? 0.66]}
          minPx={[240]}
          onSizesChange={(s) => patch({ sizes: [state.sizes[0] ?? 0.18, s[0]!] })}
        >
          {[table, details]}
        </SplitPane>
      );
    } else {
      body = (
        <SplitPane theme={theme} sizes={state.sizes} minPx={[120, 240]} onSizesChange={(sizes) => patch({ sizes })}>
          {[branches, table, details]}
        </SplitPane>
      );
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.surface0 }}>
      {header}
      <View style={{ flex: 1, borderTopWidth: 1, borderColor: c.border, minHeight: 0 }}>{body}</View>
    </View>
  );
}
