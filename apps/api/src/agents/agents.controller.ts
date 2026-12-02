import { Body, Controller, HttpCode, Post, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { AuthGuard } from '../auth/auth.guard';
import { AgentsService } from './agents.service';

type Body = Record<string, unknown>;

@Controller('agents')
@UseGuards(AuthGuard)
export class AgentsController {
  constructor(private readonly agents: AgentsService) {}

  @Post('features')
  @HttpCode(200)
  features(@Body() body: Body) {
    return this.agents.features(body ?? {});
  }

  @Post('journeys')
  @HttpCode(200)
  journeys(@Body() body: Body) {
    return this.agents.journeys(body ?? {});
  }

  @Post('criteria')
  @HttpCode(200)
  criteria(@Body() body: Body) {
    return this.agents.criteria(body ?? {});
  }

  @Post('review')
  @HttpCode(200)
  review(@Body() body: Body) {
    return this.agents.review(body ?? {});
  }

  @Post('report')
  @HttpCode(200)
  report(@Body() body: Body) {
    return this.agents.report(body ?? {});
  }

  @Post('catalog')
  @HttpCode(200)
  catalog(@Body() body: Body) {
    return this.agents.catalog(body ?? {});
  }

  @Post('catalog-image')
  @HttpCode(200)
  catalogImage(@Body() body: Body) {
    return this.agents.catalogImage(body ?? {});
  }

  @Post('manual-overview')
  @HttpCode(200)
  manualOverview(@Body() body: Body) {
    return this.agents.manualOverview(body ?? {});
  }

  @Post('manual-feature')
  @HttpCode(200)
  manualFeature(@Body() body: Body) {
    return this.agents.manualFeature(body ?? {});
  }

  @Post('call-turn')
  @HttpCode(200)
  callTurn(@Body() body: Body) {
    return this.agents.callTurn(body ?? {});
  }

  /** Returns raw mp3 bytes, or 204 when the provider has no speech API. */
  @Post('call-speech')
  async callSpeech(@Body() body: Body, @Res() res: Response) {
    const audio = await this.agents.callSpeech(body ?? {});
    if (!audio) return res.status(204).end();
    res.status(200).setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Cache-Control', 'no-store');
    return res.end(audio);
  }

  @Post('call-summary')
  @HttpCode(200)
  callSummary(@Body() body: Body) {
    return this.agents.callSummary(body ?? {});
  }
}
