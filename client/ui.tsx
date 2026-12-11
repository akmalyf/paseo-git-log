import type { PluginTheme } from "@getpaseo/plugin";
import { Icon } from "@getpaseo/plugin/client/ui";
import { type ReactNode, useCallback, useRef, useState } from "react";
import {
  type GestureResponderEvent,
  type LayoutChangeEvent,
  PanResponder,
  Pressable,
  type PressableStateCallbackType,
  type StyleProp,
  Text,
  View,
  type ViewStyle,
} from "react-native";

export const ROW_HEIGHT = 26;
export const FONT_SIZE = 13;

/** react-native-web adds `hovered` to Pressable state; native never sets it. */
export type PressState = PressableStateCallbackType & { hovered?: boolean };

export function IconButton({
  theme,
  icon,
  title,
  onPress,
  active,
  disabled,
  size = 15,
  color,
}: {
  theme: PluginTheme;
  icon: string;
  title: string;
  onPress?: () => void;
  active?: boolean;
  disabled?: boolean;
  size?: number;
  color?: string;
}) {
  const c = theme.colors;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: !!disabled, selected: !!active }}
      disabled={disabled}
      onPress={onPress}
      // @ts-expect-error title is a react-native-web prop (native tooltip on desktop)
      title={title}
      style={(state: PressState) => ({
        width: 24,
        height: 24,
        borderRadius: 4,
        alignItems: "center",
        justifyContent: "center",
        opacity: disabled ? 0.35 : 1,
        backgroundColor: active ? c.surface2 : state.hovered || state.pressed ? c.surface1 : "transparent",
        borderWidth: active ? 1 : 0,
        borderColor: c.border,
      })}
    >
      <Icon name={icon} size={size} color={color ?? (active ? c.accent : c.foregroundMuted)} />
    </Pressable>
  );
}

/** A small text toggle like ".*" and "Cc" in the filter field. */
export function TextToggle({
  theme,
  label,
  title,
  value,
  onChange,
}: {
  theme: PluginTheme;
  label: string;
  title: string;
  value: boolean;
  onChange(value: boolean): void;
}) {
  const c = theme.colors;
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={title}
      accessibilityState={{ checked: value }}
      onPress={() => onChange(!value)}
      // @ts-expect-error react-native-web tooltip
      title={title}
      style={{
        paddingHorizontal: 4,
        height: 20,
        borderRadius: 3,
        justifyContent: "center",
        backgroundColor: value ? c.accent : "transparent",
      }}
    >
      <Text style={{ fontSize: 12, fontWeight: "600", color: value ? c.accentForeground : c.foregroundMuted }}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Detects a double press (double-click on desktop, double-tap on touch) on the same key. */
export function useDoublePress<K>(onSingle: (key: K) => void, onDouble: (key: K) => void, delayMs = 350) {
  const last = useRef<{ key: K; at: number } | null>(null);
  return useCallback(
    (key: K) => {
      const now = Date.now();
      if (last.current && last.current.key === key && now - last.current.at < delayMs) {
        last.current = null;
        onDouble(key);
        return;
      }
      last.current = { key, at: now };
      onSingle(key);
    },
    [onSingle, onDouble, delayMs],
  );
}

/**
 * A horizontal split with draggable dividers. `sizes` are fractions of the width for every pane
 * but the last, which takes the rest.
 */
export function SplitPane({
  theme,
  sizes,
  minPx,
  onSizesChange,
  children,
  style,
}: {
  theme: PluginTheme;
  sizes: number[];
  minPx: number[];
  onSizesChange(sizes: number[]): void;
  children: ReactNode[];
  style?: StyleProp<ViewStyle>;
}) {
  const [width, setWidth] = useState(0);
  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);
  const panes = children.filter(Boolean);
  const live = sizes.slice(0, panes.length - 1);
  const widths = live.map((f, i) => Math.max(minPx[i] ?? 80, f * width));
  return (
    <View style={[{ flex: 1, flexDirection: "row", minHeight: 0 }, style]} onLayout={onLayout}>
      {panes.map((child, i) => {
        const last = i === panes.length - 1;
        return (
          <View key={i} style={{ flexDirection: "row", minWidth: 0, ...(last ? { flex: 1 } : { width: widths[i] }) }}>
            <View style={{ flex: 1, minWidth: 0 }}>{child}</View>
            {!last && width > 0 ? (
              <Divider
                theme={theme}
                onDrag={(dx) => {
                  const next = [...live];
                  const px = Math.max(minPx[i] ?? 80, (live[i] ?? 0) * width + dx);
                  next[i] = Math.min(px / width, 0.8);
                  onSizesChange(next);
                }}
              />
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

function Divider({ theme, onDrag }: { theme: PluginTheme; onDrag(dx: number): void }) {
  const last = useRef(0);
  const onDragRef = useRef(onDrag);
  onDragRef.current = onDrag;
  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        last.current = 0;
      },
      onPanResponderMove: (_e: GestureResponderEvent, g) => {
        const step = g.dx - last.current;
        last.current = g.dx;
        if (step !== 0) onDragRef.current(step);
      },
    }),
  ).current;
  return (
    <View
      {...responder.panHandlers}
      // @ts-expect-error cursor is a react-native-web style
      style={{ width: 5, cursor: "col-resize", alignItems: "center" }}
    >
      <View style={{ width: 1, flex: 1, backgroundColor: theme.colors.border }} />
    </View>
  );
}

export function EmptyState({ theme, text, children }: { theme: PluginTheme; text: string; children?: ReactNode }) {
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 16, gap: 8 }}>
      <Text style={{ color: theme.colors.foregroundMuted, fontSize: FONT_SIZE, textAlign: "center" }}>{text}</Text>
      {children}
    </View>
  );
}
