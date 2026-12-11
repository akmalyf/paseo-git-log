import type { PluginClientContext } from "@getpaseo/plugin/client";
import { GitPanel } from "./client/GitPanel";

export default function contribute(client: PluginClientContext) {
  const removePanel = client.addWorkspacePanel({
    id: "git",
    title: "Git",
    icon: "GitGraph",
    locations: ["workspace", "explorer"],
    minWidth: 480,
    Component: GitPanel,
  });
  const removeCommand = client.addCommandCenterItem({
    id: "show-git-log",
    title: "Show Git Log",
    icon: "GitGraph",
    context: "workspace",
    onSelect({ workspaceLayout }) {
      workspaceLayout.open({ panelId: "git" });
    },
  });
  return () => {
    removeCommand();
    removePanel();
  };
}
