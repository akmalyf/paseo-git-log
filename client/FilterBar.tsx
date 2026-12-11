import type { PluginTheme } from "@getpaseo/plugin";
import { Icon, TextInput } from "@getpaseo/plugin/client/ui";
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import type { LogFilter } from "../shared/contracts";
import { FONT_SIZE, IconButton, type PressState, TextToggle } from "./ui";

export interface FilterBarProps {
  theme: PluginTheme;
  filter: LogFilter;
  onChange(patch: Partial<LogFilter>): void;
  branchesHidden: boolean;
  onShowBranches(): void;
  onRefresh(): void;
  loading: boolean;
}

function Chip({
  theme,
  label,
  active,
  onPress,
  onClear,
  disabled,
}: {
  theme: PluginTheme;
  label: string;
  active?: boolean;
  onPress?: () => void;
  onClear?: () => void;
  disabled?: boolean;
}) {
  const c = theme.colors;
  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={(s: PressState) => ({
        flexDirection: "row",
        alignItems: "center",
        height: 24,
        paddingHorizontal: 8,
        borderRadius: 4,
        gap: 4,
        opacity: disabled ? 0.45 : 1,
        backgroundColor: active ? c.accent : s.hovered ? c.surface1 : "transparent",
      })}
    >
      <Text numberOfLines={1} style={{ fontSize: FONT_SIZE, color: active ? c.accentForeground : c.foreground }}>
        {label}
      </Text>
      {active && onClear ? (
        <Pressable onPress={onClear} accessibilityLabel={`Clear ${label}`} hitSlop={6}>
          <Icon name="X" size={12} color={c.accentForeground} />
        </Pressable>
      ) : (
        <Icon name="ChevronDown" size={12} color={active ? c.accentForeground : c.foregroundMuted} />
      )}
    </Pressable>
  );
}

export function FilterBar({ theme, filter, onChange, branchesHidden, onShowBranches, onRefresh, loading }: FilterBarProps) {
  const c = theme.colors;
  const [text, setText] = useState(filter.text);
  useEffect(() => setText(filter.text), [filter.text]);
  // Apply the text filter shortly after typing stops.
  useEffect(() => {
    if (text === filter.text) return;
    const t = setTimeout(() => onChange({ text }), 350);
    return () => clearTimeout(t);
  }, [text, filter.text, onChange]);

  const branchLabel = filter.branches.length ? `Branch: ${filter.branches.join(", ")}` : "Branch";

  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        height: 36,
        paddingHorizontal: 6,
        gap: 6,
        borderBottomWidth: 1,
        borderColor: c.border,
      }}
    >
      {branchesHidden ? <IconButton theme={theme} icon="ChevronRight" title="Show Branches" onPress={onShowBranches} /> : null}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          flexGrow: 1,
          flexShrink: 1,
          maxWidth: 260,
          minWidth: 140,
          height: 28,
          borderWidth: 1,
          borderColor: c.border,
          borderRadius: 4,
          paddingHorizontal: 6,
          gap: 4,
        }}
      >
        <Icon name="Search" size={13} color={c.foregroundMuted} />
        <TextInput
          value={text}
          onChangeText={setText}
          onSubmitEditing={() => onChange({ text })}
          placeholder="Text or hash"
          placeholderTextColor={c.foregroundMuted}
          style={{ flex: 1, minWidth: 0, color: c.foreground, fontSize: FONT_SIZE, paddingVertical: 0 }}
        />
        <TextToggle theme={theme} label=".*" title="Regex" value={filter.regex} onChange={(regex) => onChange({ regex })} />
        <TextToggle
          theme={theme}
          label="Cc"
          title="Match Case"
          value={filter.matchCase}
          onChange={(matchCase) => onChange({ matchCase })}
        />
      </View>
      <Chip
        theme={theme}
        label={branchLabel}
        active={filter.branches.length > 0}
        onClear={() => onChange({ branches: [] })}
      />
      <Chip theme={theme} label="User" disabled />
      <Chip theme={theme} label="Date" disabled />
      <Chip theme={theme} label="Paths" disabled />
      <View style={{ flex: 1 }} />
      <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
        <IconButton theme={theme} icon="Bookmark" title="Bookmarks (M2)" disabled />
        <IconButton theme={theme} icon="Plus" title="New Branch… (M2)" disabled />
        <IconButton theme={theme} icon="History" title="Recent Filters" disabled />
        <IconButton theme={theme} icon={loading ? "Loader" : "RefreshCw"} title="Refresh" onPress={onRefresh} />
        <IconButton theme={theme} icon="GitPullRequestArrow" title="Cherry-Pick (M2)" disabled />
        <IconButton
          theme={theme}
          icon="ArrowDownWideNarrow"
          title={filter.sort === "topo" ? "Sort: Topologically (click for By Date)" : "Sort: By Date (click for Topologically)"}
          active={filter.sort === "date"}
          onPress={() => onChange({ sort: filter.sort === "topo" ? "date" : "topo" })}
        />
        <IconButton theme={theme} icon="Eye" title="View Options" disabled />
        <IconButton theme={theme} icon="Search" title="Go to Hash/Branch/Tag" disabled />
      </View>
    </View>
  );
}
