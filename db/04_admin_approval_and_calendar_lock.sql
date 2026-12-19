-- ============================================================================
-- 04_admin_approval_and_calendar_lock.sql
-- Strictly scoped to schema: mentor_engineeros_customization
-- ============================================================================

-- 1. Quotation Requests table (Dashboard Option B Admin Approval Flow)
CREATE TABLE IF NOT EXISTS mentor_engineeros_customization.quotation_requests (
    id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id uuid NOT NULL,
    quote_code text NOT NULL,
    phone_number text NOT NULL,
    customer_name text DEFAULT 'Customer',
    service_type text NOT NULL CHECK (service_type IN ('interior_detailing', 'cut_and_polish', 'full_service', 'mechanical', 'other')),
    vehicle_model text,
    vehicle_year text,
    oil_brand text,
    oil_viscosity text,
    issue_summary text,
    pricing_data jsonb DEFAULT '{}'::jsonb NOT NULL,
    rendered_message text,
    status text DEFAULT 'pending_approval' NOT NULL CHECK (status IN ('pending_approval', 'quote_sent', 'booked', 'cancelled')),
    holding_notified boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_quotation_requests_user_status
  ON mentor_engineeros_customization.quotation_requests (user_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_quotation_requests_user_phone_status
  ON mentor_engineeros_customization.quotation_requests (user_id, phone_number, status);

DROP TRIGGER IF EXISTS update_quotation_requests_updated_at ON mentor_engineeros_customization.quotation_requests;
CREATE TRIGGER update_quotation_requests_updated_at
  BEFORE UPDATE ON mentor_engineeros_customization.quotation_requests
  FOR EACH ROW EXECUTE FUNCTION mentor_engineeros_customization.update_updated_at_column();

ALTER TABLE mentor_engineeros_customization.quotation_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users and staff can manage own quotation_requests" ON mentor_engineeros_customization.quotation_requests;
CREATE POLICY "Users and staff can manage own quotation_requests"
  ON mentor_engineeros_customization.quotation_requests
  FOR ALL
  USING (
    auth.uid() = user_id
    OR mentor_engineeros_customization.is_staff_of(auth.uid(), user_id)
    OR mentor_engineeros_customization.has_role(auth.uid(), 'super_admin'::mentor_engineeros_customization.app_role)
  )
  WITH CHECK (
    auth.uid() = user_id
    OR mentor_engineeros_customization.is_staff_of(auth.uid(), user_id)
    OR mentor_engineeros_customization.has_role(auth.uid(), 'super_admin'::mentor_engineeros_customization.app_role)
  );

GRANT ALL ON TABLE mentor_engineeros_customization.quotation_requests TO authenticated;
GRANT ALL ON TABLE mentor_engineeros_customization.quotation_requests TO service_role;

-- 2. Blocked Dates table (Manual Calendar Blocking for Detailing)
CREATE TABLE IF NOT EXISTS mentor_engineeros_customization.blocked_dates (
    id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id uuid NOT NULL,
    blocked_date date NOT NULL,
    reason text DEFAULT 'Workshop Busy / Blocked',
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT unique_user_blocked_date UNIQUE (user_id, blocked_date)
);

ALTER TABLE mentor_engineeros_customization.blocked_dates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users and staff can manage own blocked_dates" ON mentor_engineeros_customization.blocked_dates;
CREATE POLICY "Users and staff can manage own blocked_dates"
  ON mentor_engineeros_customization.blocked_dates
  FOR ALL
  USING (
    auth.uid() = user_id
    OR mentor_engineeros_customization.is_staff_of(auth.uid(), user_id)
    OR mentor_engineeros_customization.has_role(auth.uid(), 'super_admin'::mentor_engineeros_customization.app_role)
  )
  WITH CHECK (
    auth.uid() = user_id
    OR mentor_engineeros_customization.is_staff_of(auth.uid(), user_id)
    OR mentor_engineeros_customization.has_role(auth.uid(), 'super_admin'::mentor_engineeros_customization.app_role)
  );

GRANT ALL ON TABLE mentor_engineeros_customization.blocked_dates TO authenticated;
GRANT ALL ON TABLE mentor_engineeros_customization.blocked_dates TO service_role;

-- 3. Hard Database Lock: Strictly MAX 1 active Detailing booking per day per business
CREATE UNIQUE INDEX IF NOT EXISTS unique_detailing_booking_per_day
  ON mentor_engineeros_customization.orders (user_id, (custom_fields->>'booking_date'))
  WHERE lower(COALESCE(custom_fields->>'service_category', '')) IN ('detailing', 'detailing & polish')
    AND status NOT IN ('cancelled')
    AND (custom_fields->>'booking_date') ~ '^\d{4}-\d{2}-\d{2}$';

-- 4. Disable confusing post-booking "please hold tight" order_followup_message for Mentor Engineers
UPDATE mentor_engineeros_customization.settings
SET value = jsonb_set(value, '{enabled}', 'false'::jsonb, true),
    updated_at = now()
WHERE user_id = '49ca4f34-135c-42e3-998a-4de001c493ab'
  AND key = 'order_followup_message';

-- 5. Seed Mentor Engineers exact WhatsApp templates, ignored contacts, and ad trigger settings
INSERT INTO mentor_engineeros_customization.settings (user_id, key, value)
VALUES (
  '49ca4f34-135c-42e3-998a-4de001c493ab',
  'whatsapp_templates',
  jsonb_build_object(
    'interior_detailing', E'Dear Valued Customer,\n\n💰 Price:\nVehicle Model: {{vehicle_model}}\nDetailing Package: Interior\nTotal Price: Rs. {{total_price}}\n\nOur detailing process is carried out under high professional standards to ensure premium quality results.\n\n⏳ Completion Time:\nThe required time will depend on the vehicle model and the detailing process condition. Normally, it may take around 1 to 1.5 days to complete the job properly.\n\n🔧 Interior Detailing Includes:\n✔ Removing floor carpets for deep cleaning\n✔ Cleaning hood lining\n✔ Deep cleaning dashboard\n✔ Door panel detailing\n✔ Seat belt cleaning\n✔ Full seat shampoo and treatment\n✔ Complete interior sanitizing\n\nWe use Wurth professional chemicals and Wurth machines inside our dedicated detailing room to ensure the best and long-lasting finish.\n\n⚠️ Important:\nYou must reserve your date before visiting, as we handle vehicles strictly by prior booking to maintain quality and proper time management.\n\nThank you for your trust.\nTeam Mentor Engineers\nLocation https://maps.app.goo.gl/JL8iiGFApYbRkBFX6',
    'cut_and_polish', E'Cut & Polish Service\n\nWe use only *Würth* & 3M premium professional chemicals to provide a high-quality finish and long-lasting paint protection.\n\nVehicle Model: {{vehicle_model}}\n\nPrice: Rs. {{total_price}}/-\n\n✅ Professional machine polishing\n✅ Premium Würth & 3M products\n✅ Restores gloss and removes light scratches\n\n📅 *Advance booking is required.*\n⏱️ Service time: 1 to 1½ days, depending on the vehicle''s condition and the detailing process.\n\nFor bookings or more information, please contact *Team Mentor Engineers*.',
    'full_service', E'Hi 👋\n\nHere is your quotation for the *Full Service Package* ({{vehicle_model}}):\n\n✔ Body Wash\n✔ Under Wash\n✔ Engine Wash & Engine Degreasing\n✔ Interior Cleaning\n✔ Wurth Terminal Protection\n✔ Body Quick Wax\n\n📄 We also provide a *Full Printed Report* including:\n\n* Mechanical Inspection Report\n* Diagnosis Report\n* 12V Battery Report\n  (Covering all vehicle components)\n\n💰 Pricing:\n• Engine Oil – Rs. {{engine_oil}}\n• Oil Filter – Rs. {{oil_filter}}\n• Full Service Package – Rs. {{full_service_package}}\n• Engine Wash – Rs. {{engine_wash}}\n\n❗ Note:\n\n* Air Filter & A/C Filter are not included in this package\n* Under Wax can be done for an additional Rs. 1500/-\n\nPlease let us know if you would like to proceed with the booking. Thank you! 🙏\nTeam Mentor Engineers',
    'kind_reminder', E'Hi 🥰❤️ ,kind reminder your {{service_name}} booked for {{booking_date}}. The cost is {{total_price}}/-, and we''ll need 1.5 days to complete the job. Please Hand over the vehicle around 8.30 a.m on booking date. Thanks for choosing Mentor Engineers. Let us know if you have any questions.\n<Team Mentor🚘>\nMentor Engineers https://share.google/1OgQibCnA5dp7JoXl'
  )
)
ON CONFLICT (user_id, key) DO UPDATE SET value = EXCLUDED.value, updated_at = now();

INSERT INTO mentor_engineeros_customization.settings (user_id, key, value)
VALUES (
  '49ca4f34-135c-42e3-998a-4de001c493ab',
  'ignored_contacts',
  '{"numbers": ["94760188149", "94704349404", "94706703705"]}'::jsonb
)
ON CONFLICT (user_id, key) DO NOTHING;

INSERT INTO mentor_engineeros_customization.settings (user_id, key, value)
VALUES (
  '49ca4f34-135c-42e3-998a-4de001c493ab',
  'ad_triggers',
  '{
    "enabled": true,
    "keywords": [
      "can i get more info",
      "more information",
      "detailing",
      "interior",
      "cut & polish",
      "cut and polish",
      "polish",
      "full service",
      "oil change",
      "service",
      "body wash",
      "booking",
      "price",
      "quotation",
      "සර්විස්",
      "ඩීටේලින්",
      "පොලිෂ්",
      "මිල",
      "ගාන",
      "බුකින්"
    ]
  }'::jsonb
)
ON CONFLICT (user_id, key) DO NOTHING;
