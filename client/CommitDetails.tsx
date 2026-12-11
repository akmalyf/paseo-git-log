import type { PluginTheme } from "@getpaseo/plugin";
import { useRpc } from "@getpaseo/plugin/client";
import { copyText, Icon, ScrollView } from "@getpaseo/plugin/client/ui";
import { useQuery } from "@tanstack/react-query";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { type Change, commitDetailsRpc } from "../shared/contracts";
import { formatFullDate } from "./format";
import { EmptyState, FONT_SIZE } from "./ui";

const STATUS: Record<string, { label: string; tone: "success" | "warning" | "danger" | "muted" }> = {
  A: { label: "Added", tone: "success" },
  M: { label: "Modified", tone: "warning" },
  D: { label: "Deleted", tone: "danger" },
  R: { label: "Renamed", tone: "warning" },
  C: { label: "Copied", tone: "success" },
  T: { label: "Type changed", tone: "warning" },
};

function toneColor(theme: PluginTheme, tone: string): string {
  const c = theme.colors;
  return tone === "success" ? c.statusSuccess : tone === "danger" ? c.statusDanger : tone === "warning" ? c.accent : c.foregroundMuted;
}

function ChangeRow({ theme, change }: { theme: PluginTheme; change: Change }) {
  const c = theme.colors;
  const info = STATUS[change.status] ?? { label: change.status, tone: "muted" };
  const slash = change.path.lastIndexOf("/");
  const name = change.path.slice(slash + 1);
  const dir = slash > 0 ? change.path.slice(0, slash) : "";
  return (
    <View style={{ flexDirection: "row", alignItems: "center", height: 22, gap: 6 }} accessibilityLabel={`${info.label} ${change.path}`}>
      <Icon name="File" size={13} color={toneColor(theme, info.tone)} />
      <Text numberOfLines={1} style={{ fontSize: FONT_SIZE, color: toneColor(theme, info.tone), flexShrink: 0 }}>
        {name}
      </Text>
      <Text numberOfLines={1} style={{ fontSize: 12, color: c.foregroundMuted, flexShrink: 1 }}>
        {change.oldPath ? `${change.oldPath} → ` : ""}
        {dir}
      </Text>
    </View>
  );
}

export function CommitDetails({ theme, workspaceId, sha }: { theme: PluginTheme; workspaceId: string; sha: string | null }) {
  const c = theme.colors;
  const getDetails = useRpc(commitDetailsRpc);
  const details = useQuery({
    queryKey: ["git-log", workspaceId, "details", sha],
    queryFn: () => getDetails({ workspaceId, sha: sha! }),
    enabled: !!sha,
    staleTime: Infinity,
  });

  if (!sha) return <EmptyState theme={theme} text="Select a commit to view changes" />;
  if (details.isLoading) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator color={c.foregroundMuted} />
      </View>
    );
  }
  if (details.error || !details.data) {
    return <EmptyState theme={theme} text={String((details.error as Error | null)?.message ?? "Failed to load commit")} />;
  }
  const d = details.data;
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 10, gap: 10 }}>
      <View style={{ gap: 2 }}>
        <Text style={{ fontSize: 12, color: c.foregroundMuted }}>
          {d.changes.length} {d.changes.length === 1 ? "file" : "files"} changed
        </Text>
        {d.changes.map((ch) => (
          <ChangeRow key={`${ch.status}:${ch.oldPath ?? ""}:${ch.path}`} theme={theme} change={ch} />
        ))}
      </View>
      <View style={{ height: 1, backgroundColor: c.border }} />
      <Text selectable style={{ fontSize: FONT_SIZE, color: c.foreground, lineHeight: 19 }}>
        {d.message}
      </Text>
      <View style={{ gap: 4 }}>
        <Pressable
          onPress={() => void copyText(d.sha)}
          accessibilityRole="button"
          accessibilityLabel="Copy Revision Number"
          style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
        >
          <Text style={{ fontSize: 12, color: c.accent, fontFamily: "monospace" }}>{d.sha.slice(0, 10)}</Text>
          <Icon name="Copy" size={12} color={c.foregroundMuted} />
        </Pressable>
        <Text style={{ fontSize: 12, color: c.foregroundMuted }}>
          {d.author} &lt;{d.authorEmail}&gt; on {formatFullDate(d.authorTime)}
        </Text>
        {d.committer !== d.author || d.commitTime !== d.authorTime ? (
          <Text style={{ fontSize: 12, color: c.foregroundMuted }}>
            committed by {d.committer} &lt;{d.committerEmail}&gt; on {formatFullDate(d.commitTime)}
          </Text>
        ) : null}
        {d.containedIn.length ? (
          <Text style={{ fontSize: 12, color: c.foregroundMuted }}>
            In {d.containedIn.length} {d.containedIn.length === 1 ? "branch" : "branches"}: {d.containedIn.slice(0, 12).join(", ")}
            {d.containedIn.length > 12 ? ", …" : ""}
          </Text>
        ) : null}
      </View>
    </ScrollView>
  );
}
