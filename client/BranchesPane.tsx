import type { PluginTheme } from "@getpaseo/plugin";
import { FlatList, Icon, TextInput } from "@getpaseo/plugin/client/ui";
import { useCallback, useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import {
  type BranchNode,
  type BranchRow,
  buildBranchTree,
  containerKeys,
  filterBranchTree,
  flattenBranchTree,
} from "../shared/branchTree";
import type { GitRef } from "../shared/contracts";
import { FONT_SIZE, IconButton, type PressState, ROW_HEIGHT, useDoublePress } from "./ui";

export interface BranchesPaneProps {
  theme: PluginTheme;
  refs: readonly GitRef[];
  favorites: readonly string[];
  /** Revisions currently in the log's Branch filter; highlights their rows. */
  activeRevs: readonly string[];
  onFilter(rev: string): void;
  onToggleFavorite(name: string): void;
  onHide(): void;
  onFetch(): void;
  fetching: boolean;
  onLocate(rev: string): void;
}

const INDENT = 14;

function nodeIcon(node: BranchNode): string {
  switch (node.kind) {
    case "head":
      return "GitCommitHorizontal";
    case "group":
    case "remote":
    case "folder":
      return "Folder";
    case "tag":
      return "Tag";
    default:
      return node.ref?.current ? "Tag" : "GitBranch";
  }
}

export function BranchesPane(props: BranchesPaneProps) {
  const { theme, refs, favorites, activeRevs } = props;
  const c = theme.colors;
  const [query, setQuery] = useState("");
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set(["g:tags"]));
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);

  const tree = useMemo(() => buildBranchTree(refs, favorites, { favoritesOnly }), [refs, favorites, favoritesOnly]);
  const rows = useMemo(() => {
    const searching = query.trim().length > 0;
    return flattenBranchTree(searching ? filterBranchTree(tree, query) : tree, collapsed, searching);
  }, [tree, query, collapsed]);

  const toggle = useCallback((key: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const byKey = useMemo(() => new Map(rows.map((r) => [r.node.key, r])), [rows]);
  const press = useDoublePress<string>(
    useCallback((key) => setSelected(key), []),
    useCallback(
      (key) => {
        const row = byKey.get(key);
        if (!row) return;
        if (row.node.rev) props.onFilter(row.node.rev);
        else if (row.expandable) toggle(key);
      },
      [byKey, props, toggle],
    ),
  );

  const selectedRow = selected ? byKey.get(selected) : undefined;

  const renderRow = ({ item }: { item: BranchRow }) => {
    const { node } = item;
    const isSelected = node.key === selected;
    const isActive = node.rev !== null && activeRevs.includes(node.rev);
    const ref = node.ref;
    return (
      <Pressable
        onPress={() => press(node.key)}
        accessibilityRole="button"
        accessibilityLabel={node.label}
        style={(s: PressState) => ({
          height: ROW_HEIGHT,
          flexDirection: "row",
          alignItems: "center",
          paddingLeft: 4 + item.depth * INDENT,
          paddingRight: 6,
          borderRadius: 4,
          backgroundColor: isSelected || isActive ? c.surface2 : s.hovered ? c.surface1 : "transparent",
        })}
      >
        <Pressable
          disabled={!item.expandable}
          onPress={() => toggle(node.key)}
          style={{ width: 16, alignItems: "center" }}
          accessibilityLabel={item.expanded ? "Collapse" : "Expand"}
        >
          {item.expandable ? (
            <Icon name={item.expanded ? "ChevronDown" : "ChevronRight"} size={13} color={c.foregroundMuted} />
          ) : null}
        </Pressable>
        {node.favorite ? (
          <Pressable onPress={() => ref && props.onToggleFavorite(ref.name)} accessibilityLabel="Remove from favorites">
            <Icon name="Star" size={14} color={c.statusWarning} />
          </Pressable>
        ) : (
          <Icon name={nodeIcon(node)} size={14} color={ref?.current ? c.statusWarning : c.foregroundMuted} />
        )}
        <Text numberOfLines={1} style={{ marginLeft: 6, flexShrink: 1, color: c.foreground, fontSize: FONT_SIZE }}>
          {node.label}
        </Text>
        {ref?.current ? <Text style={{ marginLeft: 6, color: c.foregroundMuted, fontSize: 12 }}>current</Text> : null}
        {ref && ref.behind > 0 ? (
          <Text style={{ marginLeft: 6, color: c.accent, fontSize: 12 }}>↙ {ref.behind}</Text>
        ) : null}
        {ref && ref.ahead > 0 ? <Text style={{ marginLeft: 6, color: c.statusSuccess, fontSize: 12 }}>↗ {ref.ahead}</Text> : null}
      </Pressable>
    );
  };

  return (
    <View style={{ flex: 1, flexDirection: "row", minWidth: 0 }}>
      <View style={{ width: 28, alignItems: "center", paddingTop: 4, gap: 2, borderRightWidth: 1, borderColor: c.border }}>
        <IconButton theme={theme} icon="ChevronLeft" title="Hide Branches" onPress={props.onHide} />
        <IconButton theme={theme} icon="Plus" title="New Branch… (M2)" disabled />
        <IconButton theme={theme} icon="ArrowDownLeft" title="Update Selected (M2)" disabled />
        <IconButton theme={theme} icon="Trash2" title="Delete Branch (M2)" disabled />
        <IconButton
          theme={theme}
          icon="Crosshair"
          title="Navigate Log to Selected Branch"
          disabled={!selectedRow?.node.rev}
          onPress={() => selectedRow?.node.rev && props.onLocate(selectedRow.node.rev)}
        />
        <IconButton
          theme={theme}
          icon="Star"
          title="Show Only Favorites"
          active={favoritesOnly}
          onPress={() => setFavoritesOnly((v) => !v)}
        />
        <IconButton
          theme={theme}
          icon={props.fetching ? "Loader" : "ArrowDownToLine"}
          title="Fetch"
          disabled={props.fetching}
          onPress={props.onFetch}
        />
        <IconButton theme={theme} icon="ChevronsUpDown" title="Expand All" onPress={() => setCollapsed(new Set())} />
        <IconButton
          theme={theme}
          icon="ChevronsDownUp"
          title="Collapse All"
          onPress={() => setCollapsed(new Set(containerKeys(tree)))}
        />
      </View>
      <View style={{ flex: 1, minWidth: 0, padding: 4, gap: 4 }}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            height: 28,
            borderWidth: 1,
            borderColor: c.border,
            borderRadius: 4,
            paddingHorizontal: 6,
            gap: 6,
          }}
        >
          <Icon name="Search" size={13} color={c.foregroundMuted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Branch or tag"
            placeholderTextColor={c.foregroundMuted}
            style={{ flex: 1, color: c.foreground, fontSize: FONT_SIZE, paddingVertical: 0 }}
          />
          {query ? <IconButton theme={theme} icon="X" title="Clear" size={12} onPress={() => setQuery("")} /> : null}
        </View>
        <FlatList
          data={rows}
          keyExtractor={(r) => r.node.key}
          renderItem={renderRow}
          getItemLayout={(_, index) => ({ length: ROW_HEIGHT, offset: ROW_HEIGHT * index, index })}
          style={{ flex: 1 }}
        />
      </View>
    </View>
  );
}
