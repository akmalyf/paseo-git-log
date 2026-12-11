import type { PluginServerContext } from "@getpaseo/plugin/server";
import {
  commitDetailsRpc,
  fetchRpc,
  logPageRpc,
  refsListRpc,
  repoInfoRpc,
  repoWatchSubscription,
} from "./shared/contracts";
import { commitDetails, fetchAll, logPage } from "./server/log";
import { listRefs } from "./server/refs";
import { repoInfo, resolveRepo } from "./server/repo";
import { watchRepo } from "./server/watch";

export default function contribute(server: PluginServerContext) {
  server.handle(repoInfoRpc, (input, ctx) => repoInfo(ctx, input.workspaceId));

  server.handle(refsListRpc, async (input, ctx) => listRefs(await resolveRepo(ctx, input.workspaceId)));

  server.handle(logPageRpc, async (input, ctx) =>
    logPage(await resolveRepo(ctx, input.workspaceId), input.filter, input.skip, input.limit),
  );

  server.handle(commitDetailsRpc, async (input, ctx) =>
    commitDetails(await resolveRepo(ctx, input.workspaceId), input.sha),
  );

  server.handle(fetchRpc, async (input, ctx) => fetchAll(await resolveRepo(ctx, input.workspaceId)));

  server.handle(repoWatchSubscription, async (input, ctx) => {
    const repo = await resolveRepo(ctx, input.workspaceId);
    const stop = watchRepo(repo, () => {
      void ctx.push({ changedAt: Date.now() });
    });
    ctx.signal.addEventListener("abort", stop, { once: true });
  });

  return () => {};
}
