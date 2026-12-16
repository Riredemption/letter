import type { ApiResult, RouteHandler } from '../http/context.ts';
import type { ContentService } from '../services/content.service.ts';

export interface ContentControllerDeps {
  contentService: ContentService;
}

export function createContentController(deps: ContentControllerDeps): RouteHandler {
  return async (ctx): Promise<ApiResult> => {
    const content = await deps.contentService.get();
    ctx.logger.debug('content_served', { source: deps.contentService.source, chapters: content.chapters.length });
    return { status: 200, body: { data: content } };
  };
}
