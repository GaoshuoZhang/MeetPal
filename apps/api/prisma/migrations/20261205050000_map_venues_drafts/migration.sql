UPDATE `Team` e JOIN `Place` p ON JSON_UNQUOTE(JSON_EXTRACT(e.data, '$.place')) = p.name
SET e.data = JSON_SET(e.data, '$.placeLocation', JSON_OBJECT('id', p.id, 'name', p.name, 'address', p.name, 'city', p.city, 'adcode', '000000', 'latitude', p.latitude, 'longitude', p.longitude, 'coordinateSystem', 'wgs84'))
WHERE JSON_EXTRACT(e.data, '$.placeLocation') IS NULL;
UPDATE `Activity` e JOIN `Place` p ON JSON_UNQUOTE(JSON_EXTRACT(e.data, '$.place')) = p.name
SET e.data = JSON_SET(e.data, '$.placeLocation', JSON_OBJECT('id', p.id, 'name', p.name, 'address', p.name, 'city', p.city, 'adcode', '000000', 'latitude', p.latitude, 'longitude', p.longitude, 'coordinateSystem', 'wgs84'))
WHERE JSON_EXTRACT(e.data, '$.placeLocation') IS NULL;
UPDATE `Activity` e JOIN `Place` p ON JSON_UNQUOTE(JSON_EXTRACT(e.data, '$.destination')) = p.name
SET e.data = JSON_SET(e.data, '$.destinationLocation', JSON_OBJECT('id', p.id, 'name', p.name, 'address', p.name, 'city', p.city, 'adcode', '000000', 'latitude', p.latitude, 'longitude', p.longitude, 'coordinateSystem', 'wgs84'))
WHERE JSON_EXTRACT(e.data, '$.destinationLocation') IS NULL;
DROP TABLE `Place`;
CREATE TABLE `InvitationDraft` (
 `userId` VARCHAR(64) NOT NULL, `slot` VARCHAR(80) NOT NULL, `data` JSON NOT NULL, `updatedAt` DATETIME(3) NOT NULL,
 PRIMARY KEY (`userId`, `slot`), CONSTRAINT `InvitationDraft_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
