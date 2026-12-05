-- Old place-only proposals have no destination coordinates after the catalogue is retired.
-- Keep the proposal and votes for reference, but require a new POI selection before applying it.
UPDATE `Proposal`
SET `data` = JSON_SET(`data`, '$.status', 'stale')
WHERE JSON_UNQUOTE(JSON_EXTRACT(`data`, '$.status')) = 'pending'
  AND JSON_EXTRACT(`data`, '$.after.place') IS NOT NULL
  AND JSON_EXTRACT(`data`, '$.after.placeLocation') IS NULL;
