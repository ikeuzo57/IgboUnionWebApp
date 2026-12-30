// Mirrors the backend contract in openapi.json. tests/contract.test.ts fails if they drift.

export type Category = {
  code: string;
  name: string;
};

export type EventSummary = {
  id: string;
  title: string;
  description: string;
  location: string;
  starts_at: string;
  ends_at: string;
  image_path: string | null;
  // The published picture from the image library; image_path is only for older events.
  image: PublicPicture | null;
  categories: Category[];
};

export type PublicPictureSize = { path: string; width: number; height: number };
export type PublicPicture = {
  alt_text: string | null;
  decorative: boolean;
  width: number | null;
  height: number | null;
  focal_x: number;
  focal_y: number;
  sizes: PublicPictureSize[];
};

export type EventPage = {
  items: EventSummary[];
  total: number;
  limit: number;
  offset: number;
};

export const GALLERY_CATEGORIES = [
  { value: "events", label: "Events" },
  { value: "cultural", label: "Cultural Activities" },
  { value: "community-service", label: "Community Service" },
  { value: "youth", label: "Youth Programs" },
  { value: "meetings", label: "Meetings" },
] as const;
export type GalleryCategory = (typeof GALLERY_CATEGORIES)[number]["value"];

// storage_key is a relative key; mediaUrl() turns it into a file address on the server.
export type Photo = {
  id: string;
  // The file of an older photo. A photo from the image library has none: it has sizes instead.
  storage_key: string | null;
  // The small copy for grids; null for photos that have none.
  thumb_key: string | null;
  alt_text: string | null;
  decorative: boolean;
  caption: string | null;
  width: number | null;
  height: number | null;
  // Where the subject is, 0 to 1 from the left and from the top; the grid trims around it.
  focal_x: number;
  focal_y: number;
  // The public sizes of a photo from the image library (smallest first); empty for older photos.
  sizes: PublicPictureSize[];
};

export type GallerySummary = {
  id: string;
  title: string;
  category: GalleryCategory;
  published_at: string;
  photo_count: number;
  cover: Photo | null;
};

export type GalleryPage = {
  items: GallerySummary[];
  total: number;
  limit: number;
  offset: number;
};

export type GalleryDetail = {
  id: string;
  title: string;
  category: GalleryCategory;
  published_at: string;
  event_id: string | null;
  photos: Photo[];
};

// A count is null until something records it; pages leave that tile out.
export type PublicStats = {
  events_this_year: number;
  members: number | null;
  newsletters: number | null;
  programs: number | null;
  sponsors: number | null;
};

// Field lists are checked against the contract and the types above.
export const CATEGORY_FIELDS = ["code", "name"] as const satisfies (keyof Category)[];
export const EVENT_FIELDS = [
  "id",
  "title",
  "description",
  "location",
  "starts_at",
  "ends_at",
  "image_path",
  "image",
  "categories",
] as const satisfies (keyof EventSummary)[];
export const PUBLIC_PICTURE_FIELDS = ["alt_text", "decorative", "width", "height", "focal_x", "focal_y", "sizes"] as const satisfies (keyof PublicPicture)[];
export const PUBLIC_PICTURE_SIZE_FIELDS = ["path", "width", "height"] as const satisfies (keyof PublicPictureSize)[];
export const EVENT_PAGE_FIELDS = [
  "items",
  "total",
  "limit",
  "offset",
] as const satisfies (keyof EventPage)[];
export const PUBLIC_STATS_FIELDS = [
  "events_this_year",
  "members",
  "newsletters",
  "programs",
  "sponsors",
] as const satisfies (keyof PublicStats)[];
export const PHOTO_FIELDS = [
  "id",
  "storage_key",
  "thumb_key",
  "alt_text",
  "decorative",
  "caption",
  "width",
  "height",
  "focal_x",
  "focal_y",
  "sizes",
] as const satisfies (keyof Photo)[];
export const GALLERY_SUMMARY_FIELDS = [
  "id",
  "title",
  "category",
  "published_at",
  "photo_count",
  "cover",
] as const satisfies (keyof GallerySummary)[];
export const GALLERY_PAGE_FIELDS = [
  "items",
  "total",
  "limit",
  "offset",
] as const satisfies (keyof GalleryPage)[];
export const GALLERY_DETAIL_FIELDS = [
  "id",
  "title",
  "category",
  "published_at",
  "event_id",
  "photos",
] as const satisfies (keyof GalleryDetail)[];

// What the Contact form sends. `hp_check` is a hidden trap field that people never fill in (not named like a real field, so autofill leaves it alone).
export type ContactInput = {
  name: string;
  email: string;
  subject: string;
  message: string;
  hp_check: string;
};
export const CONTACT_FIELDS = ["name", "email", "subject", "message", "hp_check"] as const satisfies (keyof ContactInput)[];
// Checked against the contract so the form refuses what the API would refuse.
export const CONTACT_LIMITS = { name: 100, email: 254, subject: 150, message: 5000 } as const;

// What the membership application form sends. `hp_check` is a hidden trap field that people never fill in (not named like a real field, so autofill leaves it alone).
export const HEARD_ABOUT = ["member", "event", "social_media", "community_group", "other"] as const;
export type HeardAbout = (typeof HEARD_ABOUT)[number];
export const MARITAL_STATUSES = ["single", "married"] as const;
export type MaritalStatus = (typeof MARITAL_STATUSES)[number];
export type NewMembershipInput = {
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  marital_status: MaritalStatus;
  // The birthday only: the year of birth is never asked for.
  birth_month: number; // 1 to 12
  birth_day: number; // 1 to 31
  confirmed_adult: boolean;
  heard_about: HeardAbout;
  heard_about_note: string;
  privacy_notice_accepted: boolean;
  hp_check: string;
};
export const NEW_MEMBERSHIP_FIELDS = ["first_name", "last_name", "email", "phone", "marital_status", "birth_month", "birth_day", "confirmed_adult", "heard_about", "heard_about_note", "privacy_notice_accepted", "hp_check"] as const satisfies (keyof NewMembershipInput)[];
// Checked against the contract so the form refuses what the API would refuse.
export const NEW_MEMBERSHIP_LIMITS = { first_name: 100, last_name: 100, email: 254, phone: 25, heard_about_note: 200 } as const;

// The signed-in person, from GET /api/v1/me.
export type Me = {
  id: string;
  email: string | null;
  roles: string[];
  permissions: string[];
  mfa_required: boolean;
  mfa_verified: boolean;
};
export const ME_FIELDS = ["id", "email", "roles", "permissions", "mfa_required", "mfa_verified"] as const satisfies (keyof Me)[];

// Officers reviewing membership applications.
export type ApplicationStatus = "submitted" | "in_review" | "needs_info" | "approved" | "rejected" | "withdrawn";
export type ApplicationSummary = {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  status: ApplicationStatus;
  created_at: string;
};
export type ApplicationPage = { items: ApplicationSummary[]; total: number; limit: number; offset: number };
export type PossibleDuplicate = ApplicationSummary & { matches: ("email" | "phone" | "name")[] };
export type ApplicationDetail = ApplicationSummary & {
  phone: string;
  // Null for applications made before the question was asked.
  marital_status: MaritalStatus | null;
  birth_month: number;
  birth_day: number;
  // When they said they were 18 or older; null for applications made before it was asked.
  adult_confirmed_at: string | null;
  heard_about: HeardAbout;
  heard_about_note: string | null;
  decided_at: string | null;
  decision_note: string | null;
  duplicates: PossibleDuplicate[];
  can_approve: boolean;
  can_reject: boolean;
  is_own: boolean;
};
export const APPLICATION_SUMMARY_FIELDS = ["id", "first_name", "last_name", "email", "status", "created_at"] as const satisfies (keyof ApplicationSummary)[];
export const APPLICATION_PAGE_FIELDS = ["items", "total", "limit", "offset"] as const satisfies (keyof ApplicationPage)[];
export const APPLICATION_DETAIL_FIELDS = [
  ...APPLICATION_SUMMARY_FIELDS,
  "phone",
  "marital_status",
  "birth_month",
  "birth_day",
  "adult_confirmed_at",
  "heard_about",
  "heard_about_note",
  "decided_at",
  "decision_note",
  "duplicates",
  "can_approve",
  "can_reject",
  "is_own",
] as const satisfies (keyof ApplicationDetail)[];
export const REJECT_REASON_MAX = 500;

// Officers managing events.
export type EventStatus = "draft" | "published" | "cancelled" | "completed";
export type AdminEventSummary = { id: string; title: string; location: string; starts_at: string; ends_at: string; status: EventStatus };
export type AdminEventPage = { items: AdminEventSummary[]; total: number; limit: number; offset: number };
export type AdminEventDetail = AdminEventSummary & {
  description: string;
  categories: string[];
  image_path: string | null;
  // The picture chosen from the image library, if any (it replaces image_path).
  picture: MediaImage | null;
  version: string;
  can_edit: boolean;
  can_publish: boolean;
  can_cancel: boolean;
  can_delete: boolean;
};
export type EventInput = { title: string; location: string; description: string; starts_at: string; ends_at: string; categories: string[] };
export const ADMIN_EVENT_SUMMARY_FIELDS = ["id", "title", "location", "starts_at", "ends_at", "status"] as const satisfies (keyof AdminEventSummary)[];
export const ADMIN_EVENT_PAGE_FIELDS = ["items", "total", "limit", "offset"] as const satisfies (keyof AdminEventPage)[];
export const ADMIN_EVENT_DETAIL_FIELDS = [
  ...ADMIN_EVENT_SUMMARY_FIELDS,
  "description",
  "categories",
  "image_path",
  "picture",
  "version",
  "can_edit",
  "can_publish",
  "can_cancel",
  "can_delete",
] as const satisfies (keyof AdminEventDetail)[];
export const EVENT_INPUT_FIELDS = ["title", "location", "description", "starts_at", "ends_at", "categories"] as const satisfies (keyof EventInput)[];
export type EventSaved = { id: string; status: EventStatus; version: string };
export const EVENT_SAVED_FIELDS = ["id", "status", "version"] as const satisfies (keyof EventSaved)[];

// Featured businesses and sponsors.
type SponsorBasics = { name: string; tagline: string | null; website_url: string | null; logo_path: string | null };
// The published logo from the image library (logo); logo_path is only for older entries.
export type Sponsor = SponsorBasics & { logo: PublicPicture | null };
export type AdminSponsor = SponsorBasics & {
  id: string;
  is_published: boolean;
  sort_order: number;
  starts_on: string | null;
  ends_on: string | null;
  showing: boolean;
};
export type AdminSponsorDetail = AdminSponsor & { picture: MediaImage | null; version: string; can_manage: boolean };
export type AdminSponsorList = { items: AdminSponsor[] };
export type SponsorInput = {
  name: string;
  tagline: string | null;
  website_url: string | null;
  sort_order: number;
  starts_on: string | null;
  ends_on: string | null;
};
export type SponsorSaved = { id: string; version: string | null };
export const SPONSOR_BASIC_FIELDS = ["name", "tagline", "website_url", "logo_path"] as const satisfies (keyof SponsorBasics)[];
export const SPONSOR_FIELDS = [...SPONSOR_BASIC_FIELDS, "logo"] as const satisfies (keyof Sponsor)[];
export const ADMIN_SPONSOR_FIELDS = [...SPONSOR_BASIC_FIELDS, "id", "is_published", "sort_order", "starts_on", "ends_on", "showing"] as const satisfies (keyof AdminSponsor)[];
export const ADMIN_SPONSOR_DETAIL_FIELDS = [...ADMIN_SPONSOR_FIELDS, "picture", "version", "can_manage"] as const satisfies (keyof AdminSponsorDetail)[];
export const SPONSOR_INPUT_FIELDS = ["name", "tagline", "website_url", "sort_order", "starts_on", "ends_on"] as const satisfies (keyof SponsorInput)[];

// Contact messages (officers only).
export type MessageStatus = "new" | "read" | "archived";
export type MessageSummary = { id: string; name: string; email: string; subject: string; status: MessageStatus; created_at: string };
export type MessagePage = { items: MessageSummary[]; total: number; limit: number; offset: number };
export type MessageDetail = MessageSummary & { message: string };
export type MessageCounts = { new: number };
export type MessageStatusInput = { status: MessageStatus; seen_status: MessageStatus };
export const MESSAGE_SUMMARY_FIELDS = ["id", "name", "email", "subject", "status", "created_at"] as const satisfies (keyof MessageSummary)[];
export const MESSAGE_PAGE_FIELDS = ["items", "total", "limit", "offset"] as const satisfies (keyof MessagePage)[];
export const MESSAGE_DETAIL_FIELDS = [...MESSAGE_SUMMARY_FIELDS, "message"] as const satisfies (keyof MessageDetail)[];
export const MESSAGE_COUNT_FIELDS = ["new"] as const satisfies (keyof MessageCounts)[];
export const MESSAGE_STATUS_INPUT_FIELDS = ["status", "seen_status"] as const satisfies (keyof MessageStatusInput)[];

// Audit log (Tech and the President as second Super Admin).
export type AuditEntry = {
  id: string;
  occurred_at: string;
  actor_id: string | null;
  actor_kind: string;
  action: string;
  target_type: string;
  target_id: string;
  detail: Record<string, unknown> | null;
  request_id: string | null;
};
export type AuditPage = { items: AuditEntry[]; total: number; limit: number; offset: number };
export type AuditActions = { actions: string[] };
export const AUDIT_ENTRY_FIELDS = ["id", "occurred_at", "actor_id", "actor_kind", "action", "target_type", "target_id", "detail", "request_id"] as const satisfies (keyof AuditEntry)[];
export const AUDIT_PAGE_FIELDS = ["items", "total", "limit", "offset"] as const satisfies (keyof AuditPage)[];
export const AUDIT_ACTIONS_FIELDS = ["actions"] as const satisfies (keyof AuditActions)[];

// Members (officers only). A member is one person; marital status can still be unknown.
export type MemberStatus = "active" | "inactive";
export type MemberSummary = {
  id: string;
  member_no: string;
  first_name: string;
  last_name: string;
  email: string;
  marital_status: MaritalStatus | null;
  status: MemberStatus;
  joined_at: string;
};
export type MemberPage = { items: MemberSummary[]; total: number; limit: number; offset: number };
export type MemberChange = { kind: "status" | "marital_status"; note: string; created_at: string };
export type MemberDetail = MemberSummary & {
  phone: string;
  birth_month: number;
  birth_day: number;
  has_account: boolean;
  can_change: boolean;
  is_own: boolean;
  history: MemberChange[];
};
export const MEMBER_NOTE_MAX = 500;
export const MEMBER_SUMMARY_FIELDS = ["id", "member_no", "first_name", "last_name", "email", "marital_status", "status", "joined_at"] as const satisfies (keyof MemberSummary)[];
export const MEMBER_PAGE_FIELDS = ["items", "total", "limit", "offset"] as const satisfies (keyof MemberPage)[];
export const MEMBER_DETAIL_FIELDS = [...MEMBER_SUMMARY_FIELDS, "phone", "birth_month", "birth_day", "has_account", "can_change", "is_own", "history"] as const satisfies (keyof MemberDetail)[];
export const MEMBER_STATUS_INPUT_FIELDS = ["status", "seen_status", "note"] as const;
export const MEMBER_MARITAL_INPUT_FIELDS = ["marital_status", "seen_marital_status", "note"] as const;

// Dues (officers only). Money is whole cents everywhere.
export type PayMethod = "cash" | "check" | "zelle" | "bank_transfer" | "other";
export const PAY_METHODS = ["cash", "check", "zelle", "bank_transfer", "other"] as const satisfies PayMethod[];
export type Charge = "registration" | "superfund" | "dues";
export type PaymentKind = "payment" | "reversal";
export type PaymentStatus = "pending" | "approved" | "rejected";
export type ChargeBalance = { owed_cents: number; paid_cents: number; pending_cents: number; balance_cents: number };
export type YearRow = { year: number; owed_cents: number; paid_cents: number; balance_cents: number };
export type DuesBalance = ChargeBalance & { carried_forward_cents: number; credit_cents: number; years: YearRow[] };
export type PaymentLine = { charge: Charge; amount_cents: number };
export type DuesPayment = {
  id: string;
  kind: PaymentKind;
  status: PaymentStatus;
  received_on: string;
  method: PayMethod | null;
  reference: string | null;
  reason: string | null;
  decision_reason: string | null;
  at_approval: boolean;
  total_cents: number;
  lines: PaymentLine[];
  created_at: string;
  decided_at: string | null;
  reverses_id: string | null;
  reversed: boolean;
  reversal_pending: boolean;
  entered_by_me: boolean;
  can_decide: boolean;
  can_reverse: boolean;
};
export type DuesMember = { id: string; member_no: string; first_name: string; last_name: string; status: MemberStatus; marital_status: MaritalStatus | null };
export type MemberDues = {
  member: DuesMember;
  registration: ChargeBalance;
  superfund: ChargeBalance;
  dues: DuesBalance;
  total_balance_cents: number;
  payments: DuesPayment[];
  can_record: boolean;
};
export type DuesRow = DuesMember & {
  registration_balance_cents: number;
  superfund_balance_cents: number;
  dues_balance_cents: number;
  total_balance_cents: number;
  credit_cents: number;
  pending_cents: number;
};
export type DuesPage = { items: DuesRow[]; total: number; limit: number; offset: number };
export type ApprovalItem = {
  id: string;
  kind: PaymentKind;
  member_id: string;
  member_no: string;
  first_name: string;
  last_name: string;
  received_on: string;
  method: PayMethod | null;
  total_cents: number;
  reason: string | null;
  created_at: string;
  entered_by_me: boolean;
  can_decide: boolean;
};
export type ApprovalList = { items: ApprovalItem[] };
export type GenerateResult = { year: number; created: number; skipped_no_marital_status: { member_id: string; first_name: string; last_name: string }[] };
export type PaymentSaved = { id: string; status: PaymentStatus };
export const DUES_REFERENCE_MAX = 60;
export const DUES_REASON_MAX = 500;
export const DUES_PAYMENT_FIELDS = ["id", "kind", "status", "received_on", "method", "reference", "reason", "decision_reason", "at_approval", "total_cents", "lines", "created_at", "decided_at", "reverses_id", "reversed", "reversal_pending", "entered_by_me", "can_decide", "can_reverse"] as const satisfies (keyof DuesPayment)[];
export const DUES_MEMBER_FIELDS = ["id", "member_no", "first_name", "last_name", "status", "marital_status"] as const satisfies (keyof DuesMember)[];
export const MEMBER_DUES_FIELDS = ["member", "registration", "superfund", "dues", "total_balance_cents", "payments", "can_record"] as const satisfies (keyof MemberDues)[];
export const DUES_ROW_FIELDS = [...DUES_MEMBER_FIELDS, "registration_balance_cents", "superfund_balance_cents", "dues_balance_cents", "total_balance_cents", "credit_cents", "pending_cents"] as const satisfies (keyof DuesRow)[];
export const DUES_PAGE_FIELDS = ["items", "total", "limit", "offset"] as const satisfies (keyof DuesPage)[];
export const APPROVAL_ITEM_FIELDS = ["id", "kind", "member_id", "member_no", "first_name", "last_name", "received_on", "method", "total_cents", "reason", "created_at", "entered_by_me", "can_decide"] as const satisfies (keyof ApprovalItem)[];
export const CHARGE_BALANCE_FIELDS = ["owed_cents", "paid_cents", "pending_cents", "balance_cents"] as const satisfies (keyof ChargeBalance)[];
export const DUES_BALANCE_FIELDS = [...CHARGE_BALANCE_FIELDS, "carried_forward_cents", "credit_cents", "years"] as const satisfies (keyof DuesBalance)[];
export const YEAR_ROW_FIELDS = ["year", "owed_cents", "paid_cents", "balance_cents"] as const satisfies (keyof YearRow)[];
export const APPROVAL_PAYMENT_INPUT_FIELDS = ["received_on", "method", "reference", "registration_received", "superfund_cents", "dues_cents"] as const;
export const RECORD_PAYMENT_INPUT_FIELDS = ["received_on", "method", "reference", "registration_cents", "superfund_cents", "dues_cents", "allow_duplicate"] as const;
export const GENERATE_RESULT_FIELDS = ["year", "created", "skipped_no_marital_status"] as const satisfies (keyof GenerateResult)[];

// Attendance (officers only).
export type AttendanceStatus = "present" | "absent" | "excused";
export const ATTENDANCE_STATUSES = ["present", "absent", "excused"] as const satisfies AttendanceStatus[];
export type MeetingStatus = "scheduled" | "cancelled";
export type AttendanceCounts = { present: number; excused: number; absent: number };
export type MeetingSummary = { id: string; title: string; starts_at: string; place: string; status: MeetingStatus; marked: number; counts: AttendanceCounts };
export type MeetingList = { year: number; items: MeetingSummary[] };
export type RegisterRow = { member_id: string; member_no: string; first_name: string; last_name: string; member_status: MemberStatus; status: AttendanceStatus | null };
export type MeetingDetail = {
  id: string;
  title: string;
  starts_at: string;
  place: string;
  status: MeetingStatus;
  cancel_reason: string | null;
  can_take_register: boolean;
  can_edit: boolean;
  counts: AttendanceCounts;
  entries: RegisterRow[];
};
export type RegisterSaved = { saved: number; unchanged: number };
export type MemberCountsRow = AttendanceCounts & { id: string; member_no: string; first_name: string; last_name: string };
export type MemberCountsPage = { year: number; per_year: number; items: MemberCountsRow[]; total: number; limit: number; offset: number };
export type AttendedMeeting = { meeting_id: string; title: string; starts_at: string; status: AttendanceStatus | null };
export type AttendanceAdjustment = { meeting_id: string; title: string; old_status: AttendanceStatus; new_status: AttendanceStatus; reason: string; changed_at: string };
export type MemberAttendance = AttendanceCounts & {
  year: number;
  per_year: number;
  member_id: string;
  member_no: string;
  first_name: string;
  last_name: string;
  member_status: MemberStatus;
  meetings: AttendedMeeting[];
  adjustments: AttendanceAdjustment[];
};
export const MEETING_TITLE_MAX = 120;
export const MEETING_PLACE_MAX = 120;
export const ATTENDANCE_REASON_MAX = 500;
export const ATTENDANCE_COUNTS_FIELDS = ["present", "excused", "absent"] as const satisfies (keyof AttendanceCounts)[];
export const MEETING_SUMMARY_FIELDS = ["id", "title", "starts_at", "place", "status", "marked", "counts"] as const satisfies (keyof MeetingSummary)[];
export const MEETING_LIST_FIELDS = ["year", "items"] as const satisfies (keyof MeetingList)[];
export const REGISTER_ROW_FIELDS = ["member_id", "member_no", "first_name", "last_name", "member_status", "status"] as const satisfies (keyof RegisterRow)[];
export const MEETING_DETAIL_FIELDS = ["id", "title", "starts_at", "place", "status", "cancel_reason", "can_take_register", "can_edit", "counts", "entries"] as const satisfies (keyof MeetingDetail)[];
export const MEMBER_COUNTS_ROW_FIELDS = ["id", "member_no", "first_name", "last_name", ...ATTENDANCE_COUNTS_FIELDS] as const satisfies (keyof MemberCountsRow)[];
export const MEMBER_COUNTS_PAGE_FIELDS = ["year", "per_year", "items", "total", "limit", "offset"] as const satisfies (keyof MemberCountsPage)[];
export const ATTENDED_MEETING_FIELDS = ["meeting_id", "title", "starts_at", "status"] as const satisfies (keyof AttendedMeeting)[];
export const ATTENDANCE_ADJUSTMENT_FIELDS = ["meeting_id", "title", "old_status", "new_status", "reason", "changed_at"] as const satisfies (keyof AttendanceAdjustment)[];
export const MEMBER_ATTENDANCE_FIELDS = ["year", "per_year", "member_id", "member_no", "first_name", "last_name", "member_status", ...ATTENDANCE_COUNTS_FIELDS, "meetings", "adjustments"] as const satisfies (keyof MemberAttendance)[];
export const MEETING_INPUT_FIELDS = ["title", "starts_at", "place"] as const;
export const REGISTER_INPUT_FIELDS = ["entries"] as const;
export const CORRECT_INPUT_FIELDS = ["seen_status", "new_status", "reason"] as const;

// Gallery management (officers only).
export type AdminAlbumStatus = "draft" | "published";
export type AdminPhoto = {
  id: string;
  // The file of an older photo; a photo from the image library has none (see picture).
  storage_key: string | null;
  thumb_key: string | null;
  alt_text: string | null;
  caption: string | null;
  width: number | null;
  height: number | null;
  // The photo as the image library holds it (null for an older photo), for previews.
  picture: MediaImage | null;
};
export type AdminAlbum = {
  id: string;
  title: string;
  category: GalleryCategory;
  status: AdminAlbumStatus;
  published_at: string | null;
  event_id: string | null;
  photo_count: number;
  cover: AdminPhoto | null;
};
export type AdminAlbumPage = { items: AdminAlbum[]; total: number; limit: number; offset: number };
export type AdminAlbumDetail = {
  id: string;
  title: string;
  category: GalleryCategory;
  status: AdminAlbumStatus;
  published_at: string | null;
  event_id: string | null;
  version: string;
  photos: AdminPhoto[];
  max_photos: number;
  can_manage: boolean;
  can_publish: boolean;
  can_unpublish: boolean;
  can_delete: boolean;
  // Photos of a draft album whose public copies are still there (an unfinished publish or unpublish).
  public_copies_left: number;
};
export type EventChoice = { id: string; title: string; starts_at: string };
export type EventChoices = { items: EventChoice[] };
export type AlbumSaved = { id: string; version: string | null };
export type PhotoSaved = { id: string; photo_count: number };
// Publishing or taking down a big album happens a few photos at a time: done false means call again.
export type StepResult = { done: boolean; remaining: number; total: number; version: string | null; files_left: number };
export const ALBUM_TITLE_MAX = 200;
export const PHOTO_ALT_MAX = 300;
export const PHOTO_CAPTION_MAX = 300;
export const ADMIN_PHOTO_FIELDS = ["id", "storage_key", "thumb_key", "alt_text", "caption", "width", "height", "picture"] as const satisfies (keyof AdminPhoto)[];
export const ADMIN_ALBUM_FIELDS = ["id", "title", "category", "status", "published_at", "event_id", "photo_count", "cover"] as const satisfies (keyof AdminAlbum)[];
export const ADMIN_ALBUM_PAGE_FIELDS = ["items", "total", "limit", "offset"] as const satisfies (keyof AdminAlbumPage)[];
export const ADMIN_ALBUM_DETAIL_FIELDS = ["id", "title", "category", "status", "published_at", "event_id", "version", "photos", "max_photos", "can_manage", "can_publish", "can_unpublish", "can_delete", "public_copies_left"] as const satisfies (keyof AdminAlbumDetail)[];
export const EVENT_CHOICE_FIELDS = ["id", "title", "starts_at"] as const satisfies (keyof EventChoice)[];
export const EVENT_CHOICES_FIELDS = ["items"] as const satisfies (keyof EventChoices)[];
export const ALBUM_INPUT_FIELDS = ["title", "category", "event_id"] as const;
export const ALBUM_SAVED_FIELDS = ["id", "version"] as const satisfies (keyof AlbumSaved)[];
export const PHOTO_SAVED_FIELDS = ["id", "photo_count"] as const satisfies (keyof PhotoSaved)[];
export const STEP_RESULT_FIELDS = ["done", "remaining", "total", "version", "files_left"] as const satisfies (keyof StepResult)[];
export const PHOTO_UPDATE_INPUT_FIELDS = ["alt_text", "caption"] as const;

// User roles (officers only).
export type RoleChangeKind = "grant" | "revoke" | "handover";
export const ROLE_CHANGE_KINDS = ["grant", "revoke", "handover"] as const satisfies RoleChangeKind[];
export type RoleChangeStatus = "pending" | "confirmed" | "rejected" | "cancelled" | "expired";
export type RolePerson = { user_id: string; name: string | null; member_no: string | null };
export type RoleOffice = { name: string; description: string; permissions: string[]; managed: boolean; holders: RolePerson[] };
export type RoleList = { items: RoleOffice[] };
export type RolePersonRow = { user_id: string; name: string; member_no: string; email: string; roles: string[] };
export type RolePeoplePage = { items: RolePersonRow[]; total: number; limit: number; offset: number };
export type RoleChange = {
  id: string;
  kind: RoleChangeKind;
  role: string;
  status: RoleChangeStatus;
  target: RolePerson;
  from_person: RolePerson | null;
  requested_by: RolePerson;
  decided_by: RolePerson | null;
  reason: string;
  decision_note: string | null;
  requested_at: string;
  expires_at: string;
  decided_at: string | null;
  can_decide: boolean;
  can_cancel: boolean;
};
export type RoleChangePage = { items: RoleChange[]; total: number; limit: number; offset: number };
export const ROLE_TEXT_MAX = 500;
export const ROLE_NAME_MAX = 30;
export const ROLE_PERSON_FIELDS = ["user_id", "name", "member_no"] as const satisfies (keyof RolePerson)[];
export const ROLE_OFFICE_FIELDS = ["name", "description", "permissions", "managed", "holders"] as const satisfies (keyof RoleOffice)[];
export const ROLE_LIST_FIELDS = ["items"] as const satisfies (keyof RoleList)[];
export const ROLE_PERSON_ROW_FIELDS = ["user_id", "name", "member_no", "email", "roles"] as const satisfies (keyof RolePersonRow)[];
export const ROLE_PEOPLE_PAGE_FIELDS = ["items", "total", "limit", "offset"] as const satisfies (keyof RolePeoplePage)[];
export const ROLE_CHANGE_FIELDS = ["id", "kind", "role", "status", "target", "from_person", "requested_by", "decided_by", "reason", "decision_note", "requested_at", "expires_at", "decided_at", "can_decide", "can_cancel"] as const satisfies (keyof RoleChange)[];
export const ROLE_CHANGE_PAGE_FIELDS = ["items", "total", "limit", "offset"] as const satisfies (keyof RoleChangePage)[];
export const ROLE_CHANGE_INPUT_FIELDS = ["kind", "role", "target_user_id", "from_user_id", "reason"] as const;
export const ROLE_DECISION_INPUT_FIELDS = ["note"] as const;

// The image module (IMG-001): pictures are private; each size is read through the site's own address.
export const MEDIA_PURPOSES = ["hero", "event", "gallery", "board", "avatar", "sponsor"] as const;
export type MediaPurpose = (typeof MEDIA_PURPOSES)[number];
export type MediaVariant = { id: string; format: string; width: number; height: number; bytes: number; path: string };
export type MediaImage = {
  id: string;
  purpose: MediaPurpose;
  status: "pending" | "ready" | "failed" | "archived";
  width: number | null;
  height: number | null;
  mime_type: string;
  size_bytes: number;
  alt_text: string | null;
  decorative: boolean;
  focal_x: number;
  focal_y: number;
  owner_member_id: string | null;
  created_at: string;
  variants: MediaVariant[];
  can_change: boolean;
};
export type MediaImagePage = { items: MediaImage[]; total: number };
export const MEDIA_ALT_MAX = 300;
export const MEDIA_VARIANT_FIELDS = ["id", "format", "width", "height", "bytes", "path"] as const satisfies (keyof MediaVariant)[];
export const MEDIA_IMAGE_FIELDS = ["id", "purpose", "status", "width", "height", "mime_type", "size_bytes", "alt_text", "decorative", "focal_x", "focal_y", "owner_member_id", "created_at", "variants", "can_change"] as const satisfies (keyof MediaImage)[];
export const MEDIA_IMAGE_PAGE_FIELDS = ["items", "total"] as const satisfies (keyof MediaImagePage)[];
export const MEDIA_UPDATE_INPUT_FIELDS = ["alt_text", "decorative", "focal_x", "focal_y"] as const;

// The member portal: a signed-in member's own record, dues and attendance (FastAPI /me/...).
export type MyMember = { member_no: string; first_name: string; last_name: string; status: "active" | "inactive"; joined_at: string };
export type DuesStatus = "current" | "due" | "none";
export type MyDuesSummary = { status: DuesStatus; balance_cents: number; pending_cents: number; credit_cents: number; paid_up_year: number | null };
export type MyPayment = { id: string; received_on: string; method: string | null; total_cents: number; lines: PaymentLine[]; status: "pending" | "approved"; reversed: boolean };
export type MyDues = MyDuesSummary & { registration: ChargeBalance; superfund: ChargeBalance; dues: ChargeBalance; years: YearRow[]; payments: MyPayment[] };
export type MyAttendanceSummary = { year: number; per_year: number; present: number; excused: number; absent: number };
export type MyAttendance = MyAttendanceSummary & { meetings: AttendedMeeting[] };
export type MyDashboard = { member: MyMember; dues: MyDuesSummary; recent_payments: MyPayment[]; attendance: MyAttendanceSummary };
export const MY_MEMBER_FIELDS = ["member_no", "first_name", "last_name", "status", "joined_at"] as const satisfies (keyof MyMember)[];
export const MY_DUES_SUMMARY_FIELDS = ["status", "balance_cents", "pending_cents", "credit_cents", "paid_up_year"] as const satisfies (keyof MyDuesSummary)[];
export const MY_PAYMENT_FIELDS = ["id", "received_on", "method", "total_cents", "lines", "status", "reversed"] as const satisfies (keyof MyPayment)[];
export const MY_DUES_FIELDS = [...MY_DUES_SUMMARY_FIELDS, "registration", "superfund", "dues", "years", "payments"] as const satisfies (keyof MyDues)[];
export const MY_ATTENDANCE_SUMMARY_FIELDS = ["year", "per_year", "present", "excused", "absent"] as const satisfies (keyof MyAttendanceSummary)[];
export const MY_ATTENDANCE_FIELDS = [...MY_ATTENDANCE_SUMMARY_FIELDS, "meetings"] as const satisfies (keyof MyAttendance)[];
export const MY_DASHBOARD_FIELDS = ["member", "dues", "recent_payments", "attendance"] as const satisfies (keyof MyDashboard)[];

// The Executive Dashboard (every officer): totals and short lines only, never a member's balance.
export type DashboardRange = { start: string; end: string };
export type DashboardMembers = { active: number; joined_this_month: number };
// charged, pending, the percentage and awaiting approval are null when fewer than five members are in
// them (a total for one or two people would show what they owe); hidden_small_group says so.
export type DashboardDues = { collected_cents: number; charged_cents: number | null; pending_cents: number | null; percent_collected: number | null; awaiting_approval_cents: number | null; hidden_small_group: boolean };
export type DashboardAttendance = { rate_percent: number | null; meetings: number; marked: number; present: number };
export type GrowthPoint = { month: string; members: number };
export type BestMeeting = { title: string; starts_at: string; present: number };
export type ActivityKind = "dues_payment" | "new_member" | "attendance" | "event" | "album" | "sponsor";
export type Activity = { kind: ActivityKind; occurred_at: string; name: string | null; amount_cents: number | null; title: string | null };
export type Dashboard = {
  range: DashboardRange;
  members: DashboardMembers;
  dues: DashboardDues;
  attendance: DashboardAttendance;
  events_held: number;
  sponsors_showing: number;
  growth: GrowthPoint[];
  best_meetings: BestMeeting[];
  activities: Activity[];
};
export const DASHBOARD_RANGE_FIELDS = ["start", "end"] as const satisfies (keyof DashboardRange)[];
export const DASHBOARD_MEMBERS_FIELDS = ["active", "joined_this_month"] as const satisfies (keyof DashboardMembers)[];
export const DASHBOARD_DUES_FIELDS = ["collected_cents", "charged_cents", "pending_cents", "percent_collected", "awaiting_approval_cents", "hidden_small_group"] as const satisfies (keyof DashboardDues)[];
export const DASHBOARD_ATTENDANCE_FIELDS = ["rate_percent", "meetings", "marked", "present"] as const satisfies (keyof DashboardAttendance)[];
export const GROWTH_POINT_FIELDS = ["month", "members"] as const satisfies (keyof GrowthPoint)[];
export const BEST_MEETING_FIELDS = ["title", "starts_at", "present"] as const satisfies (keyof BestMeeting)[];
export const ACTIVITY_FIELDS = ["kind", "occurred_at", "name", "amount_cents", "title"] as const satisfies (keyof Activity)[];
export const DASHBOARD_FIELDS = ["range", "members", "dues", "attendance", "events_held", "sponsors_showing", "growth", "best_meetings", "activities"] as const satisfies (keyof Dashboard)[];
