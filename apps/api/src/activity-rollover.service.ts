import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { endPastActivities, localDate, timestamp } from "@meetpal/domain";
import { DatabaseService } from "./database.service";
import { locked, readState, writeState } from "./repository";

@Injectable()
export class ActivityRolloverService implements OnModuleInit, OnModuleDestroy {
  private timer?: ReturnType<typeof setTimeout>;
  private stopped = false;
  private readonly logger = new Logger(ActivityRolloverService.name);
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}
  onModuleInit() { void this.run(); }
  onModuleDestroy() { this.stopped = true; clearTimeout(this.timer); }
  private async run() {
    let retry = false;
    try {
      await locked(this.database.client, async tx => {
        const before = await readState(tx);
        const after = structuredClone(before);
        if (endPastActivities(after)) await writeState(tx, before, after);
      });
    } catch (error) {
      retry = true;
      this.logger.error("自动结束活动失败，将在一分钟后重试", error instanceof Error ? error.stack : undefined);
    } finally {
      if (!this.stopped) {
        const now = Date.now();
        const midnight = timestamp(localDate(new Date(now).toISOString()), "00:00") + 86400000;
        this.timer = setTimeout(() => void this.run(), retry ? 60000 : Math.max(1, midnight - now));
        this.timer.unref();
      }
    }
  }
}
