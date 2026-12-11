import type { PluginTheme } from "@getpaseo/plugin";
import { FlatList, Icon } from "@getpaseo/plugin/client/ui";
import { memo, useCallback } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import type { Commit, GitRef } from "../shared/contracts";
import { formatCommitDate } from "./format";
import { FONT_SIZE, type PressState, ROW_HEIGHT } from "./ui";

export interface CommitTableProps {
  theme: PluginTheme;
  commits: readonly Commit[];
  decorations: ReadonlyMap<string, GitRef[]>;
  selectedSha: string | null;
  onSelect(sha: string): void;
  isCurrentUser(name: string, email: string): boolean;
  onEndReached(): void;
  loadingMore: boolean;
  authorWidth: number;
  dateWidth: number;
}

function RefLabel({ theme, gitRef }: { theme: PluginTheme; gitRef: GitRef }) {
  const c = theme.colors;
  const color = gitRef.kind === "tag" ? c.statusSuccess : gitRef.kind === "remote" ? c.statusWarning : c.accent;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 3, marginLeft: 8 }}>
      <Icon name="Tag" size={11} color={color} />
      <Text numberOfLines={1} style={{ fontSize: 12, color: c.foregroundMuted }}>
        {gitRef.name}
      </Text>
    </View>
  );
}

const Row = memo(function Row({
  theme,
  commit,
  refs,
  selected,
  bold,
  onSelect,
  authorWidth,
  dateWidth,
}: {
  theme: PluginTheme;
  commit: Commit;
  refs: GitRef[] | undefined;
  selected: boolean;
  bold: boolean;
  onSelect(sha: string): void;
  authorWidth: number;
  dateWidth: number;
}) {
  const c = theme.colors;
  const merge = commit.parents.length > 1;
  const textColor = merge ? c.foregroundMuted : c.foreground;
  return (
    <Pressable
      onPress={() => onSelect(commit.sha)}
      accessibilityRole="button"
      accessibilityLabel={`${commit.subject}, ${commit.author}`}
      style={(s: PressState) => ({
        height: ROW_HEIGHT,
        flexDirection: "row",
        alignItems: "center",
        paddingHorizontal: 8,
        backgroundColor: selected ? c.surface2 : s.hovered ? c.surface1 : "transparent",
      })}
    >
      <View style={{ flex: 1, flexDirection: "row", alignItems: "center", minWidth: 0 }}>
        <Text numberOfLines={1} style={{ flexShrink: 1, fontSize: FONT_SIZE, color: textColor }}>
          {commit.subject}
        </Text>
        <View style={{ flex: 1 }} />
        {refs?.slice(0, 3).map((r) => <RefLabel key={r.fullName} theme={theme} gitRef={r} />)}
        {refs && refs.length > 3 ? (
          <Text style={{ marginLeft: 4, fontSize: 12, color: c.foregroundMuted }}>+{refs.length - 3}</Text>
        ) : null}
      </View>
      <Text
        numberOfLines={1}
        style={{ width: authorWidth, paddingLeft: 12, fontSize: FONT_SIZE, color: textColor, fontWeight: bold ? "700" : "400" }}
      >
        {commit.author}
      </Text>
      <Text numberOfLines={1} style={{ width: dateWidth, paddingLeft: 12, fontSize: FONT_SIZE, color: textColor }}>
        {formatCommitDate(commit.authorTime)}
      </Text>
    </Pressable>
  );
});

export function CommitTable(props: CommitTableProps) {
  const { theme, commits, decorations, selectedSha, onSelect, isCurrentUser, authorWidth, dateWidth } = props;
  const renderItem = useCallback(
    ({ item }: { item: Commit }) => (
      <Row
        theme={theme}
        commit={item}
        refs={decorations.get(item.sha)}
        selected={item.sha === selectedSha}
        bold={isCurrentUser(item.author, item.authorEmail)}
        onSelect={onSelect}
        authorWidth={authorWidth}
        dateWidth={dateWidth}
      />
    ),
    [theme, decorations, selectedSha, isCurrentUser, onSelect, authorWidth, dateWidth],
  );
  return (
    <FlatList
      data={commits as Commit[]}
      keyExtractor={(c) => c.sha}
      renderItem={renderItem}
      extraData={selectedSha}
      getItemLayout={(_, index) => ({ length: ROW_HEIGHT, offset: ROW_HEIGHT * index, index })}
      onEndReached={props.onEndReached}
      onEndReachedThreshold={2}
      initialNumToRender={40}
      maxToRenderPerBatch={40}
      windowSize={7}
      style={{ flex: 1 }}
      ListFooterComponent={
        props.loadingMore ? (
          <View style={{ height: ROW_HEIGHT, alignItems: "center", justifyContent: "center" }}>
            <ActivityIndicator size="small" color={theme.colors.foregroundMuted} />
          </View>
        ) : null
      }
    />
  );
}
