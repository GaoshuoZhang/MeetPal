ALTER TABLE `User` MODIFY `passwordHash` VARCHAR(256) NULL,
  ADD COLUMN `phone` VARCHAR(20) NULL,
  ADD COLUMN `avatar` VARCHAR(128) NULL,
  ADD COLUMN `isDemo` BOOLEAN NOT NULL DEFAULT false,
  ADD UNIQUE INDEX `User_phone_key` (`phone`);
CREATE TABLE `SmsChallenge` (
 `id` VARCHAR(64) NOT NULL, `phone` VARCHAR(20) NOT NULL,
 `purpose` VARCHAR(16) NOT NULL, `userId` VARCHAR(64) NULL,
 `scheme` VARCHAR(64) NOT NULL, `status` VARCHAR(16) NOT NULL,
 `attempts` INTEGER NOT NULL DEFAULT 0, `ticketHash` VARCHAR(64) NULL,
 `expiresAt` DATETIME(3) NOT NULL, `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 PRIMARY KEY (`id`), UNIQUE INDEX `SmsChallenge_ticketHash_key` (`ticketHash`),
 INDEX `SmsChallenge_phone_createdAt_idx` (`phone`, `createdAt`),
 INDEX `SmsChallenge_expiresAt_idx` (`expiresAt`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE TABLE `SystemSetting` (
 `key` VARCHAR(64) NOT NULL, `value` JSON NOT NULL, `updatedAt` DATETIME(3) NOT NULL,
 PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
