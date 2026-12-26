import type {
  Category,
  Condition,
  RequestStatus,
} from "../../convex/lib/validators";

export const CATEGORY_LABELS: Record<Category, string> = {
  power_tools: "Power tools",
  garden: "Garden",
  kitchen: "Kitchen",
  camping: "Camping",
  cleaning: "Cleaning",
  other: "Other",
};

export const CONDITION_LABELS: Record<Condition, string> = {
  new: "New",
  good: "Good",
  fair: "Fair",
  worn: "Worn",
};

export const STATUS_LABELS: Record<RequestStatus, string> = {
  pending: "Pending",
  approved: "Approved",
  declined: "Declined",
  cancelled: "Cancelled",
  returned: "Returned",
  unfulfilled: "Never handed over",
  expired: "Expired",
};

export const AVAILABILITY_LABELS = {
  available: "Available",
  reserved: "Reserved",
  on_loan: "On loan",
} as const;
