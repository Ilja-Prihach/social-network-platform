import { PushDeliveriesController } from '../modules/push/push-deliveries.controller';
import { PushDispatcher } from '../modules/push/push-dispatcher';
import { PushPreferencesService } from '../modules/push/push-preferences.service';
import { PushPreferencesController } from '../modules/push/push-preferences.controller';
import { PushSubscriptionsController } from '../modules/push/push-subscriptions.controller';
import { PushSubscriptionsService } from '../modules/push/push-subscriptions.service';
import { PUSH_CONFIG } from '../modules/push/push-http-access';
import { Module } from '@nestjs/common';
import type { DynamicModule } from '@nestjs/common';
import { HealthModule } from '../modules/health/health.module';
import { DatabaseModule } from '../infrastructure/database/database.module';
import { ReadyController } from '../modules/health/ready.controller';
import type { AppConfig } from '../config/env';
import { IdentityModule } from '../modules/identity/identity.module';
import { MulterModule } from '@nestjs/platform-express';
import { join } from 'node:path';
import { readPostImagesDirectory } from '../config/env';
import { PostImageStorage } from '../modules/posts/post-image-storage';
import { MAX_POST_IMAGE_BYTES } from '../modules/posts/post-image-validation';
import { PostImagesController } from '../modules/posts/post-images.controller';
import { PostImagesGuard } from '../modules/posts/post-images.guard';
import { PostImagesService } from '../modules/posts/post-images.service';
import { PostImageCleanup } from '../modules/posts/post-image-cleanup';
import { PostsController } from '../modules/posts/posts.controller';
import { FeedController } from '../modules/posts/feed.controller';
import { FeedService } from '../modules/posts/feed.service';
import { DiscoveryAccess } from '../modules/posts/discovery-access.service';
import { DiscoverySearchController } from '../modules/posts/discovery-search.controller';
import { DiscoverySearchService } from '../modules/posts/discovery-search.service';
import { SavedPostsService } from '../modules/posts/saved-posts.service';
import { SavedPostsController } from '../modules/posts/saved-posts.controller';
import { PublicUsersController } from '../modules/identity/public-users.controller';
import { ProfileAvatarsController } from '../modules/identity/profile-avatars.controller';
import { ProfileAvatarsService } from '../modules/identity/profile-avatars.service';
import { PostLikesService } from '../modules/posts/post-likes.service';
import { NotificationsController } from '../modules/notifications/notifications.controller';
import { NotificationEventsModule } from '../modules/notifications/notification-events.module';
import { NotificationsService } from '../modules/notifications/notifications.service';
import { NotificationsGuard } from '../modules/notifications/notifications.guard';
import { PostsService } from '../modules/posts/posts.service';
import { PostCommentReactionsService } from '../modules/posts/post-comment-reactions.service';
import { PostCommentsService } from '../modules/posts/post-comments.service';
import {MessagingForwardService} from '../modules/messaging/messaging-forward.service';
import {MessagingForwardController} from '../modules/messaging/messaging-forward.controller';
import {MessagingReactionsService} from '../modules/messaging/messaging-reactions.service';
import {MessagingReactionsController} from '../modules/messaging/messaging-reactions.controller';
import { MessagingController } from '../modules/messaging/messaging.controller';
import { MessagingAccessService } from '../modules/messaging/messaging-access.service';
import { MessagingGroupsService } from '../modules/messaging/messaging-groups.service';
import { MessagingGroupsController } from '../modules/messaging/messaging-groups.controller';
import { MessagingGroupAvatarService } from '../modules/messaging/messaging-group-avatar.service';
import { MessagingReadersController } from '../modules/messaging/messaging-readers.controller';
import { MessagingSearchController } from '../modules/messaging/messaging-search.controller';
import { MessagingSearchService } from '../modules/messaging/messaging-search.service';
import { MessagingLinkPreviewsController } from '../modules/messaging/messaging-link-previews.controller';
import { MessagingLinkPreviewsService, LinkPreviewFetcher } from '../modules/messaging/messaging-link-previews.service';
import { MessagingPreferencesController } from '../modules/messaging/messaging-preferences.controller';
import { MessagingPreferencesService } from '../modules/messaging/messaging-preferences.service';
import {MessagingPinsController} from '../modules/messaging/messaging-pins.controller';
import {MessagingPinsService} from '../modules/messaging/messaging-pins.service';
import {MessagingMediaService} from '../modules/messaging/messaging-media.service';
import {MessagingMediaController} from '../modules/messaging/messaging-media.controller';
import {AttachmentCleanup} from '../modules/messaging/attachment-cleanup';
import {AttachmentStorage} from '../modules/messaging/attachment-storage';
import {MessagingUploadsService} from '../modules/messaging/messaging-uploads.service';
import {MessagingUploadsController} from '../modules/messaging/messaging-uploads.controller';
import { MessagingService } from '../modules/messaging/messaging.service';
import { MessagingReadsService } from '../modules/messaging/messaging-reads.service';
import { RegistrationLimiter } from '../modules/identity/registration-limiter';
import { MessagingReceiptsService } from '../modules/messaging/messaging-receipts.service';
import { MessagingEventsService } from '../modules/messaging/messaging-events.service';
import { MessagingPresenceService } from '../modules/messaging/messaging-presence.service';
import { MessagingGateway } from '../modules/messaging/messaging.gateway';
import { StatisticsController } from '../modules/statistics/statistics.controller';
import { StatisticsService } from '../modules/statistics/statistics.service';

@Module({})
export class AppModule {
  static register(config: AppConfig): DynamicModule {
    const directory = config.postImagesDirectory ?? readPostImagesDirectory({});
    return {
      module: AppModule,
      imports: [
        HealthModule,
        NotificationEventsModule,
        DatabaseModule.register(config.databaseUrl),
        IdentityModule.register(
          config.registration, config.webOrigin, config.recoveryCaptcha, config.googleOAuth,
        ),
        MulterModule.register({
          dest: join(directory, 'incoming'),
          limits: { fileSize: MAX_POST_IMAGE_BYTES, files: 10, fields: 0, parts: 10 },
        }),
      ],
      providers: [
        StatisticsService,
        { provide: PUSH_CONFIG, useValue: config.push ?? null },
        PushSubscriptionsService,
        PushPreferencesService,
        PushDispatcher,
        MessagingService,
        MessagingAccessService,
        MessagingGroupsService,
        MessagingGroupAvatarService,
        MessagingSearchService,
        MessagingLinkPreviewsService,
        LinkPreviewFetcher,
        MessagingUploadsService,
        AttachmentCleanup,
        MessagingMediaService,
        {provide:AttachmentStorage,useFactory:()=>new AttachmentStorage(join(directory,'private-messages'))},
        MessagingPinsService,
        MessagingPreferencesService,
        MessagingForwardService,
        MessagingReactionsService,
        MessagingReadsService,
        MessagingReceiptsService,
        MessagingEventsService,
        MessagingPresenceService,
        MessagingGateway,
        RegistrationLimiter,
        { provide: PostImageStorage, useFactory: () => new PostImageStorage(directory) },
        PostImagesService,
        PostImagesGuard,
        PostImageCleanup,
        PostsService,
        FeedService,
        DiscoveryAccess,
        DiscoverySearchService,
        SavedPostsService,
        PostLikesService,
        PostCommentsService,
        PostCommentReactionsService,
        NotificationsService,
        NotificationsGuard,
        ProfileAvatarsService,
      ],
      controllers: [
        StatisticsController,
        PushSubscriptionsController,
        PushPreferencesController,
        PushDeliveriesController,
        MessagingController,
        MessagingGroupsController,
        MessagingReadersController,
        MessagingSearchController,
        MessagingLinkPreviewsController,
        MessagingUploadsController,
        MessagingMediaController,
        MessagingPinsController,
        MessagingPreferencesController,
        MessagingForwardController,
        MessagingReactionsController,
        ReadyController,
        PostImagesController,
        PostsController,
        FeedController,
        DiscoverySearchController,
        SavedPostsController,
        PublicUsersController,
        ProfileAvatarsController,
        NotificationsController,
      ],
    };
  }
}
