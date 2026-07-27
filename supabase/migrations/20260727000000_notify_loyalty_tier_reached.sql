ALTER TABLE shop_preferences
  ADD COLUMN IF NOT EXISTS notify_loyalty_tier_reached boolean NOT NULL DEFAULT true;
