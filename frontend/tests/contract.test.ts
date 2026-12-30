import { readFileSync } from "node:fs";

import { expect, test } from "vitest";

import {
  NEW_MEMBERSHIP_FIELDS,
  NEW_MEMBERSHIP_LIMITS,
  CATEGORY_FIELDS,
  CONTACT_FIELDS,
  CONTACT_LIMITS,
  EVENT_FIELDS,
  PUBLIC_PICTURE_FIELDS,
  PUBLIC_PICTURE_SIZE_FIELDS,
  EVENT_PAGE_FIELDS,
  GALLERY_CATEGORIES,
  GALLERY_DETAIL_FIELDS,
  GALLERY_PAGE_FIELDS,
  GALLERY_SUMMARY_FIELDS,
  HEARD_ABOUT,
  PHOTO_FIELDS,
  PUBLIC_STATS_FIELDS,
  ME_FIELDS,
  APPLICATION_DETAIL_FIELDS,
  APPLICATION_PAGE_FIELDS,
  APPLICATION_SUMMARY_FIELDS,
  REJECT_REASON_MAX,
  ADMIN_EVENT_DETAIL_FIELDS,
  ADMIN_EVENT_PAGE_FIELDS,
  ADMIN_EVENT_SUMMARY_FIELDS,
  EVENT_INPUT_FIELDS,
  EVENT_SAVED_FIELDS,
  SPONSOR_FIELDS,
  DUES_PAYMENT_FIELDS,
  DUES_MEMBER_FIELDS,
  MEMBER_DUES_FIELDS,
  DUES_ROW_FIELDS,
  DUES_PAGE_FIELDS,
  APPROVAL_ITEM_FIELDS,
  CHARGE_BALANCE_FIELDS,
  DUES_BALANCE_FIELDS,
  YEAR_ROW_FIELDS,
  APPROVAL_PAYMENT_INPUT_FIELDS,
  RECORD_PAYMENT_INPUT_FIELDS,
  GENERATE_RESULT_FIELDS,
  ADMIN_PHOTO_FIELDS,
  ADMIN_ALBUM_FIELDS,
  ADMIN_ALBUM_PAGE_FIELDS,
  ADMIN_ALBUM_DETAIL_FIELDS,
  EVENT_CHOICE_FIELDS,
  EVENT_CHOICES_FIELDS,
  ALBUM_INPUT_FIELDS,
  ALBUM_SAVED_FIELDS,
  PHOTO_SAVED_FIELDS,
  PHOTO_UPDATE_INPUT_FIELDS,
  MEDIA_VARIANT_FIELDS,
  MEDIA_IMAGE_FIELDS,
  ACTIVITY_FIELDS,
  BEST_MEETING_FIELDS,
  DASHBOARD_ATTENDANCE_FIELDS,
  DASHBOARD_DUES_FIELDS,
  DASHBOARD_FIELDS,
  DASHBOARD_MEMBERS_FIELDS,
  DASHBOARD_RANGE_FIELDS,
  GROWTH_POINT_FIELDS,
  MY_ATTENDANCE_FIELDS,
  MY_DASHBOARD_FIELDS,
  MY_DUES_FIELDS,
  MY_DUES_SUMMARY_FIELDS,
  MY_MEMBER_FIELDS,
  MY_PAYMENT_FIELDS,
  MY_ATTENDANCE_SUMMARY_FIELDS,
  MEDIA_IMAGE_PAGE_FIELDS,
  MEDIA_UPDATE_INPUT_FIELDS,
  ROLE_PERSON_FIELDS,
  ROLE_OFFICE_FIELDS,
  ROLE_LIST_FIELDS,
  ROLE_PERSON_ROW_FIELDS,
  ROLE_PEOPLE_PAGE_FIELDS,
  ROLE_CHANGE_FIELDS,
  ROLE_CHANGE_PAGE_FIELDS,
  ROLE_CHANGE_INPUT_FIELDS,
  ROLE_DECISION_INPUT_FIELDS,
  ATTENDANCE_COUNTS_FIELDS,
  MEETING_SUMMARY_FIELDS,
  MEETING_LIST_FIELDS,
  REGISTER_ROW_FIELDS,
  MEETING_DETAIL_FIELDS,
  MEMBER_COUNTS_ROW_FIELDS,
  MEMBER_COUNTS_PAGE_FIELDS,
  ATTENDED_MEETING_FIELDS,
  ATTENDANCE_ADJUSTMENT_FIELDS,
  MEMBER_ATTENDANCE_FIELDS,
  MEETING_INPUT_FIELDS,
  REGISTER_INPUT_FIELDS,
  CORRECT_INPUT_FIELDS,
  MEMBER_SUMMARY_FIELDS,
  MEMBER_PAGE_FIELDS,
  MEMBER_DETAIL_FIELDS,
  MEMBER_STATUS_INPUT_FIELDS,
  MEMBER_MARITAL_INPUT_FIELDS,
  AUDIT_ENTRY_FIELDS,
  AUDIT_PAGE_FIELDS,
  AUDIT_ACTIONS_FIELDS,
  MESSAGE_SUMMARY_FIELDS,
  MESSAGE_PAGE_FIELDS,
  MESSAGE_DETAIL_FIELDS,
  MESSAGE_COUNT_FIELDS,
  MESSAGE_STATUS_INPUT_FIELDS,
  ADMIN_SPONSOR_FIELDS,
  ADMIN_SPONSOR_DETAIL_FIELDS,
  SPONSOR_INPUT_FIELDS,
} from "@/api/types";
import { EVENT_LIMITS } from "@/content/admin-events";
import { SPONSOR_LIMITS } from "@/content/admin-sponsors";

const contract = JSON.parse(readFileSync("src/api/openapi.json", "utf-8"));
const properties = (schema: string) => Object.keys(contract.components.schemas[schema].properties);

test.each([
  ["CategoryOut", CATEGORY_FIELDS],
  ["EventOut", EVENT_FIELDS],
  ["PublicPicture", PUBLIC_PICTURE_FIELDS],
  ["PublicPictureSize", PUBLIC_PICTURE_SIZE_FIELDS],
  ["EventPage", EVENT_PAGE_FIELDS],
  ["PublicStats", PUBLIC_STATS_FIELDS],
  ["PhotoOut", PHOTO_FIELDS],
  ["GallerySummary", GALLERY_SUMMARY_FIELDS],
  ["GalleryPage", GALLERY_PAGE_FIELDS],
  ["GalleryDetail", GALLERY_DETAIL_FIELDS],
  ["ContactIn", CONTACT_FIELDS],
  ["NewMembershipIn", NEW_MEMBERSHIP_FIELDS],
  ["MeOut", ME_FIELDS],
  ["ApplicationSummary", APPLICATION_SUMMARY_FIELDS],
  ["ApplicationPage", APPLICATION_PAGE_FIELDS],
  ["ApplicationDetail", APPLICATION_DETAIL_FIELDS],
  ["AdminEventSummary", ADMIN_EVENT_SUMMARY_FIELDS],
  ["AdminEventPage", ADMIN_EVENT_PAGE_FIELDS],
  ["AdminEventDetail", ADMIN_EVENT_DETAIL_FIELDS],
  ["EventIn", EVENT_INPUT_FIELDS],
  ["EventSaved", EVENT_SAVED_FIELDS],
  ["SponsorOut", SPONSOR_FIELDS],
  ["AdminSponsor", ADMIN_SPONSOR_FIELDS],
  ["AdminSponsorDetail", ADMIN_SPONSOR_DETAIL_FIELDS],
  ["SponsorIn", SPONSOR_INPUT_FIELDS],
  ["PaymentOut", DUES_PAYMENT_FIELDS],
  ["DuesMember", DUES_MEMBER_FIELDS],
  ["MemberDues", MEMBER_DUES_FIELDS],
  ["DuesRow", DUES_ROW_FIELDS],
  ["DuesPage", DUES_PAGE_FIELDS],
  ["ApprovalItem", APPROVAL_ITEM_FIELDS],
  ["ChargeBalance", CHARGE_BALANCE_FIELDS],
  ["DuesBalance", DUES_BALANCE_FIELDS],
  ["YearRow", YEAR_ROW_FIELDS],
  ["ApprovalPaymentIn", APPROVAL_PAYMENT_INPUT_FIELDS],
  ["RecordPaymentIn", RECORD_PAYMENT_INPUT_FIELDS],
  ["GenerateOut", GENERATE_RESULT_FIELDS],
  ["AdminPhoto", ADMIN_PHOTO_FIELDS],
  ["AdminGallery", ADMIN_ALBUM_FIELDS],
  ["AdminGalleryPage", ADMIN_ALBUM_PAGE_FIELDS],
  ["AdminGalleryDetail", ADMIN_ALBUM_DETAIL_FIELDS],
  ["EventChoice", EVENT_CHOICE_FIELDS],
  ["EventChoices", EVENT_CHOICES_FIELDS],
  ["GalleryIn", ALBUM_INPUT_FIELDS],
  ["GallerySaved", ALBUM_SAVED_FIELDS],
  ["PhotoSaved", PHOTO_SAVED_FIELDS],
  ["PhotoUpdateIn", PHOTO_UPDATE_INPUT_FIELDS],
  ["MediaVariantOut", MEDIA_VARIANT_FIELDS],
  ["MediaImage", MEDIA_IMAGE_FIELDS],
  ["Range", DASHBOARD_RANGE_FIELDS],
  ["MembersCard", DASHBOARD_MEMBERS_FIELDS],
  ["DuesCard", DASHBOARD_DUES_FIELDS],
  ["AttendanceCard", DASHBOARD_ATTENDANCE_FIELDS],
  ["GrowthPoint", GROWTH_POINT_FIELDS],
  ["BestMeeting", BEST_MEETING_FIELDS],
  ["Activity", ACTIVITY_FIELDS],
  ["Dashboard", DASHBOARD_FIELDS],
  ["MyMember", MY_MEMBER_FIELDS],
  ["MyDuesSummary", MY_DUES_SUMMARY_FIELDS],
  ["MyPayment", MY_PAYMENT_FIELDS],
  ["MyDues", MY_DUES_FIELDS],
  ["MyAttendanceSummary", MY_ATTENDANCE_SUMMARY_FIELDS],
  ["MyAttendance", MY_ATTENDANCE_FIELDS],
  ["MyDashboard", MY_DASHBOARD_FIELDS],
  ["MediaImagePage", MEDIA_IMAGE_PAGE_FIELDS],
  ["MediaImageUpdate", MEDIA_UPDATE_INPUT_FIELDS],
  ["RolePerson", ROLE_PERSON_FIELDS],
  ["RoleOut", ROLE_OFFICE_FIELDS],
  ["RoleList", ROLE_LIST_FIELDS],
  ["RolePersonRow", ROLE_PERSON_ROW_FIELDS],
  ["RolePeoplePage", ROLE_PEOPLE_PAGE_FIELDS],
  ["RoleChangeOut", ROLE_CHANGE_FIELDS],
  ["RoleChangePage", ROLE_CHANGE_PAGE_FIELDS],
  ["RoleChangeIn", ROLE_CHANGE_INPUT_FIELDS],
  ["RoleDecisionIn", ROLE_DECISION_INPUT_FIELDS],
  ["AttendanceCounts", ATTENDANCE_COUNTS_FIELDS],
  ["MeetingSummary", MEETING_SUMMARY_FIELDS],
  ["MeetingList", MEETING_LIST_FIELDS],
  ["RegisterRow", REGISTER_ROW_FIELDS],
  ["MeetingDetail", MEETING_DETAIL_FIELDS],
  ["MemberCountsRow", MEMBER_COUNTS_ROW_FIELDS],
  ["MemberCountsPage", MEMBER_COUNTS_PAGE_FIELDS],
  ["AttendedMeeting", ATTENDED_MEETING_FIELDS],
  ["AttendanceAdjustmentOut", ATTENDANCE_ADJUSTMENT_FIELDS],
  ["MemberAttendance", MEMBER_ATTENDANCE_FIELDS],
  ["MeetingIn", MEETING_INPUT_FIELDS],
  ["RegisterIn", REGISTER_INPUT_FIELDS],
  ["CorrectIn", CORRECT_INPUT_FIELDS],
  ["MemberSummary", MEMBER_SUMMARY_FIELDS],
  ["MemberPage", MEMBER_PAGE_FIELDS],
  ["MemberDetail", MEMBER_DETAIL_FIELDS],
  ["MemberStatusIn", MEMBER_STATUS_INPUT_FIELDS],
  ["MemberMaritalIn", MEMBER_MARITAL_INPUT_FIELDS],
  ["AuditEntry", AUDIT_ENTRY_FIELDS],
  ["AuditPage", AUDIT_PAGE_FIELDS],
  ["AuditActions", AUDIT_ACTIONS_FIELDS],
  ["MessageSummary", MESSAGE_SUMMARY_FIELDS],
  ["MessagePage", MESSAGE_PAGE_FIELDS],
  ["MessageDetail", MESSAGE_DETAIL_FIELDS],
  ["MessageCounts", MESSAGE_COUNT_FIELDS],
  ["StatusIn", MESSAGE_STATUS_INPUT_FIELDS],
])("%s matches the frontend types", (schema, fields) => {
  expect([...fields].sort()).toEqual(properties(schema).sort());
});

test("the endpoints the frontend calls exist", () => {
  expect(Object.keys(contract.paths)).toEqual(
    expect.arrayContaining(["/api/v1/events", "/api/v1/events/{event_id}", "/api/v1/event-categories", "/api/v1/stats", "/api/v1/galleries", "/api/v1/galleries/{gallery_id}", "/api/v1/contact", "/api/v1/new_membership", "/api/v1/me", "/api/v1/admin/applications", "/api/v1/admin/applications/{application_id}", "/api/v1/admin/applications/{application_id}/approve", "/api/v1/admin/applications/{application_id}/reject"]),
  );
});

test("gallery categories match the API", () => {
  expect(GALLERY_CATEGORIES.map((c) => c.value).sort()).toEqual([...contract.components.schemas.GalleryCategory.enum].sort());
});

test("contact limits match the API", () => {
  const fields = contract.components.schemas.ContactIn.properties;
  for (const [name, max] of Object.entries(CONTACT_LIMITS)) {
    expect(fields[name].maxLength).toBe(max);
  }
});

test("application limits match the API", () => {
  const fields = contract.components.schemas.NewMembershipIn.properties;
  for (const [name, max] of Object.entries(NEW_MEMBERSHIP_LIMITS)) {
    expect(fields[name].maxLength).toBe(max);
  }
});

test("application answers match the API", () => {
  expect([...HEARD_ABOUT].sort()).toEqual([...contract.components.schemas.NewMembershipIn.properties.heard_about.enum].sort());
});

test("the rejection reason limit matches the API", () => {
  expect(contract.components.schemas.RejectIn.properties.reason.maxLength).toBe(REJECT_REASON_MAX);
});

test("event limits match the API", () => {
  const fields = contract.components.schemas.EventIn.properties;
  for (const [name, max] of Object.entries(EVENT_LIMITS)) {
    expect(fields[name].maxLength).toBe(max);
  }
});

test("sponsor limits match the API", () => {
  const fields = contract.components.schemas.SponsorIn.properties;
  for (const [name, max] of Object.entries(SPONSOR_LIMITS)) {
    // An optional field is described as "a string or nothing".
    const limit = fields[name].maxLength ?? fields[name].anyOf?.find((option: { maxLength?: number }) => option.maxLength)?.maxLength;
    expect(limit).toBe(max);
  }
});
