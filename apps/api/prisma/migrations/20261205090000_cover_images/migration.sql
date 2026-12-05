CREATE TABLE `CoverImage` (
 `id` VARCHAR(36) NOT NULL,
 `ownerId` VARCHAR(64) NOT NULL,
 `data` LONGBLOB NOT NULL,
 `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 INDEX `CoverImage_ownerId_idx` (`ownerId`), PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
