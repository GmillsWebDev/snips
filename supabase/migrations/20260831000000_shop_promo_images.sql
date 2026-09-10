CREATE TABLE shop_promo_images (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id        uuid NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  image_url      text NOT NULL,
  display_order  integer NOT NULL DEFAULT 0,
  is_active      boolean NOT NULL DEFAULT true,
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX ON shop_promo_images (shop_id, display_order);

ALTER TABLE shop_promo_images ENABLE ROW LEVEL SECURITY;

CREATE POLICY spi_public_read ON shop_promo_images
  FOR SELECT USING (is_active = true);

CREATE POLICY spi_admin_all ON shop_promo_images
  FOR ALL USING (
    shop_id IN (
      SELECT shop_id FROM user_roles
      WHERE user_id = auth.uid() AND role = 'owner'
    )
  );
