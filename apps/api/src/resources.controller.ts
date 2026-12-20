import { canReadContact } from "./activity-contact";
import {
  Body,
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Delete,
  Param,
  Query,
  Req,
  Res,
  Inject,
  HttpCode,
  NotFoundException,
  UnauthorizedException,
} from "@nestjs/common";
import type { Request, Response } from "express";
import { z } from "zod";
import type {
  Draft,
  PageResponse,
  PublicUser,
  ResourceResponse,
  Team,
  Activity,
  CreatedResource,
  MutationResponse,
} from "@meetpal/domain";
import { records, emptyCycle } from "@meetpal/domain";
import { DatabaseService } from "./database.service";
import { ApplicationService } from "./application.service";
import { actor, rateLimit } from "./auth";
import * as input from "./resource-validation";

@Controller()
export class ResourcesController {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(ApplicationService) private readonly app: ApplicationService,
  ) {}
  private async identity(req: Request, required = true) {
    return (await actor(this.db.client, req, false, required))?.id || "";
  }
  private async state(req: Request) {
    return this.app.snapshot(await this.identity(req, false), {}, "");
  }
  private page<T>(
    data: T[],
    query: ReturnType<typeof input.listQuery.parse>,
  ): PageResponse<T> {
    const { page, pageSize } = query;
    return {
      data: data.slice((page - 1) * pageSize, page * pageSize),
      pagination: {
        page,
        pageSize,
        totalItems: data.length,
        totalPages: Math.ceil(data.length / pageSize),
      },
    };
  }
  private async command(
    req: Request,
    action: string,
    args: unknown[],
    voiceDraftVersion?: string | null,
  ): Promise<MutationResponse> {
    const identity = await this.identity(req);
    rateLimit(`command:${identity}`, 120);
    return this.app.command(identity, { action, args }, voiceDraftVersion);
  }
  private voiceDraftVersion(req: Request) {
    const value = req.get("X-Voice-Draft-Version");
    if (value === undefined) return undefined;
    if (value === "none") return null;
    return z.iso.datetime().parse(value);
  }
  private async existing(
    req: Request,
    kind: "teams" | "activities",
    id: string,
  ) {
    input.resourceId.parse(id);
    const state = await this.state(req);
    if (!state[kind].some((item) => item.id === id))
      throw new NotFoundException("这份内容暂时找不到了。");
    return id;
  }
  @Get("users/me") async me(
    @Req() req: Request,
  ): Promise<ResourceResponse<PublicUser>> {
    const user = (await actor(this.db.client, req))!;
    return { data: { id: user.id, name: user.name } };
  }
  @Get("users/:id") async user(
    @Param("id") id: string,
  ): Promise<ResourceResponse<PublicUser>> {
    const user = await this.db.client.user.findUnique({
      where: {
        id: input.resourceId.parse(id),
        role: "resident",
        disabled: false,
      },
      select: { id: true, name: true },
    });
    if (!user) throw new NotFoundException("这个账号暂时找不到了。");
    return { data: user };
  }
  @Get("teams") async teams(
    @Req() req: Request,
    @Query() raw: unknown,
  ): Promise<PageResponse<Team>> {
    const q = input.listQuery.parse(raw),
      state = await this.state(req);
    if (q.scope === "mine" && !state.identity)
      throw new UnauthorizedException("请先登录。");
    const items = state.teams
      .filter((t) =>
        q.scope === "mine" ? !!t.members[state.identity] : !t.hidden,
      )
      .sort((a, b) => a.id.localeCompare(b.id));
    return this.page(items, q);
  }
  @Get("teams/:id") async team(
    @Req() req: Request,
    @Param("id") id: string,
  ): Promise<ResourceResponse<Team>> {
    input.resourceId.parse(id);
    const data = (await this.state(req)).teams.find((t) => t.id === id);
    if (!data) throw new NotFoundException("这个小队暂时找不到了。");
    return { data };
  }
  @Get("activities") async activities(
    @Req() req: Request,
    @Query() raw: unknown,
  ): Promise<PageResponse<Activity>> {
    const q = input.listQuery.parse(raw),
      state = await this.state(req);
    if (q.scope === "mine" && !state.identity)
      throw new UnauthorizedException("请先登录。");
    const items =
      q.scope === "mine"
        ? records(state)
        : state.activities
            .filter((a) => !a.hidden && a.status === "open")
            .sort((a, b) => a.id.localeCompare(b.id));
    return this.page(items, q);
  }
  @Get("activities/:id") async activity(
    @Req() req: Request,
    @Param("id") id: string,
  ): Promise<ResourceResponse<Activity>> {
    input.resourceId.parse(id);
    const data = (await this.state(req)).activities.find((a) => a.id === id);
    if (!data) throw new NotFoundException("这场活动暂时找不到了。");
    return { data };
  }
  @Get("activities/:id/contact") async contact(
    @Req() req: Request,
    @Param("id") id: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    res.setHeader("Cache-Control", "no-store");
    const identity = await this.identity(req),
      { data } = await this.activity(req, id);
    if (!canReadContact(data, identity, Date.now())) return { phone: null };
    const host = await this.db.client.user.findUnique({
      where: { id: data.hostId, disabled: false },
      select: { phone: true },
    });
    return { phone: host?.phone || null };
  }
  private draft(req: Request): Draft {
    return {
      id: input.resourceId.parse(req.get("Idempotency-Key")),
      step: 0,
      kind: "team",
      title: "",
      description: "",
      place: "",
      time: "",
      date: "",
      cycle: emptyCycle,
      recognition: "",
      capacity: "1",
      duration: "",
      effort: "",
      cost: "",
      trip: false,
      destination: "",
      arrival: "",
      destinationRecognition: "",
      allowDestination: false,
    };
  }
  @Post("teams") async createTeam(
    @Req() req: Request,
    @Body() raw: unknown,
    @Res({ passthrough: true }) res: Response,
  ): Promise<CreatedResource> {
    const draft = { ...this.draft(req), ...input.createTeam.parse(raw) };
    const result = await this.command(req, "publish", [draft], this.voiceDraftVersion(req));
    const id = String(result.result);
    res.setHeader("Location", `/api/v1/teams/${id}`);
    return { data: { id } };
  }
  @Put("activities/:id/cover") async cover(
    @Req() req: Request, @Param("id") id: string, @Body() raw: unknown,
  ) {
    return this.command(req, "updateActivityCover", [input.resourceId.parse(id), (raw as {cover?: unknown})?.cover]);
  }
  @Post("activities") async createActivity(
    @Req() req: Request,
    @Body() raw: unknown,
    @Res({ passthrough: true }) res: Response,
  ): Promise<CreatedResource> {
    const p = input.createActivity.parse(raw),
      draft: Draft = {
        ...this.draft(req),
        ...p,
        kind: "activity",
        capacity: String(p.capacity),
        duration: p.durationHours === undefined ? "" : String(p.durationHours),
        trip: !!p.trip,
        destination: p.trip?.destination || "",
        destinationLocation: p.trip?.destinationLocation,
        arrival: p.trip?.arrival || "",
        destinationRecognition: p.trip?.recognition || "",
        destinationRecognitionAudio: p.trip?.recognitionAudio,
        allowDestination: p.trip?.allowDestination || false,
      };
    const result = await this.command(req, "publish", [draft], this.voiceDraftVersion(req));
    const id = String(result.result);
    res.setHeader("Location", `/api/v1/activities/${id}`);
    return { data: { id } };
  }
  @Put("teams/:id/membership") async membership(
    @Req() req: Request,
    @Param("id") id: string,
    @Body() raw: unknown,
  ) {
    return this.command(req, "joinTeam", [
      await this.existing(req, "teams", id),
      input.membershipInput.parse(raw).joined,
    ]);
  }
  @Patch("teams/:id") async editTeam(
    @Req() req: Request,
    @Param("id") id: string,
    @Body() raw: unknown,
  ) {
    const { version, ...patch } = input.teamPatch.parse(raw),
      { data } = await this.team(req, id);
    return this.command(req, "editTeam", [
      id,
      {
        title: data.title,
        description: data.description,
        place: data.place,
        placeLocation: data.placeLocation,
        time: data.time,
        cycle: data.cycle,
        ...patch,
      },
      version,
    ]);
  }
  @Put("proposals/:id/vote") async vote(
    @Req() req: Request,
    @Param("id") id: string,
    @Body() raw: unknown,
  ) {
    const identity = await this.identity(req),
      state = await this.app.snapshot(identity, {}, "");
    // Legacy seed proposal IDs remain private compatibility identifiers; all new proposals are UUIDs.
    if (!state.proposals.some((p) => p.id === id))
      throw new NotFoundException("这项提议暂时找不到了。");
    return this.command(req, "vote", [id, input.voteInput.parse(raw).choice]);
  }
  @Put("activities/:id/registration") async register(
    @Req() req: Request,
    @Param("id") id: string,
    @Body() raw: unknown,
  ) {
    const p = input.registrationInput.parse(raw);
    return this.command(req, "register", [
      await this.existing(req, "activities", id),
      p.meeting,
    ]);
  }
  @Delete("activities/:id/registration") async cancelRegistration(
    @Req() req: Request,
    @Param("id") id: string,
  ) {
    return this.command(req, "cancelRegistration", [
      await this.existing(req, "activities", id),
    ]);
  }
  @Patch("activities/:id/registration") async unavailable(
    @Req() req: Request,
    @Param("id") id: string,
    @Body() raw: unknown,
  ) {
    input.absenceInput.parse(raw);
    return this.command(req, "cannotAttend", [
      await this.existing(req, "activities", id),
    ]);
  }
  @Put("activities/:id/attendance/:userId") async attendance(
    @Req() req: Request,
    @Param("id") id: string,
    @Param("userId") userId: string,
    @Body() raw: unknown,
  ) {
    return this.command(req, "markAttendance", [
      await this.existing(req, "activities", id),
      input.resourceId.parse(userId),
      input.attendanceInput.parse(raw).present,
    ]);
  }
  @Post("activities/:id/completion") @HttpCode(200) async complete(
    @Req() req: Request,
    @Param("id") id: string,
    @Body() raw: unknown,
  ) {
    const p = input.completionInput.parse(raw);
    return this.command(req, "finishActivity", [
      await this.existing(req, "activities", id),
      p.held,
      p.checked,
    ]);
  }
  @Post("activities/:id/cancellation") @HttpCode(200) async cancel(
    @Req() req: Request,
    @Param("id") id: string,
    @Body() raw: unknown,
  ) {
    return this.command(req, "cancelActivity", [
      await this.existing(req, "activities", id),
      input.reasonInput.parse(raw).reason,
    ]);
  }
  @Post("activities/:id/schedule-changes") @HttpCode(200) async schedule(
    @Req() req: Request,
    @Param("id") id: string,
    @Body() raw: unknown,
  ) {
    const p = input.scheduleInput.parse(raw);
    return this.command(req, "reschedule", [
      await this.existing(req, "activities", id),
      p.date,
      p.time,
      p.place,
      p.reason,
      p.duration,
      p.arrival,
      p.placeLocation,
    ]);
  }
  @Post("activities/:id/feedback") async feedback(
    @Req() req: Request,
    @Param("id") id: string,
    @Body() raw: unknown,
  ) {
    return this.command(req, "feedback", [
      await this.existing(req, "activities", id),
      input.feedbackInput.parse(raw).reason,
    ]);
  }
}
