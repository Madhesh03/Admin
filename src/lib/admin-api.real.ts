/**
 * ============================================================================
 *  admin-api.real.ts — THE SEAM, wired to the SOIS Django/DRF backend
 * ============================================================================
 * Mirrors every function exported by `admin-api.mock.ts` 1:1, but each body is
 * a real HTTP call through `http.ts`, which handles the {success,data,meta}
 * envelope, Bearer auth, X-Tenant-ID scoping and access-token refresh.
 *
 * Route map (config/urls.py):
 *   auth/staff   → /staff/auth/*, /staff/users, /staff/roles, /staff/dashboard, /staff/customers
 *   catalog      → /catalog/staff/*
 *   inventory    → /inventory/*
 *   orders       → /orders/staff/*   (+ /orders/staff/returns/*)
 *   payments     → /payments/staff/*
 *   shipping     → /shipping/staff/*
 *
 * RBAC/tenancy are enforced server-side; unlike the mock we do not pre-check
 * permissions here — a 403 surfaces as an ApiError from http.ts.
 */
import {
  apiDelete,
  apiGet,
  apiGetBlob,
  apiGetEnvelope,
  apiGetList,
  apiPatch,
  apiPost,
  readSession,
  writeSession,
  type Page,
} from "./http";
import { primaryImageKey } from "./derive";
import type { StoredSession } from "./mock-data";
import type {
  Category,
  Collection,
  HeroSlide,
  CourierRate,
  Customer,
  CustomerSummary,
  DashboardStats,
  Order,
  OrderStatus,
  ProductDetail,
  ProductList,
  ProductMedia,
  PurchaseOrder,
  Refund,
  Return,
  NotificationLog,
  Review,
  Role,
  Shipment,
  StaffUser,
  StockLedgerEntry,
  StockValuationRow,
  Supplier,
  AuditLog,
} from "./types";
// Input DTOs live in the mock module (single source of truth for the seam
// contract). These are type-only imports — erased at compile time, so no mock
// runtime/seed code is pulled into the real bundle.
import type {
  BulkUpdateProductsInput,
  CategoryImagePresignInput,
  CategoryInput,
  CollectionInput,
  ConfirmCategoryImageInput,
  ConfirmHeroImageInput,
  ConfirmMediaInput,
  HeroImagePresignInput,
  HeroSlideInput,
  CourierRatesParams,
  CreateShipmentInput,
  ListCustomersParams,
  ListNotificationsParams,
  ListOrdersParams,
  ListProductsParams,
  ListReturnsParams,
  ListShipmentsParams,
  NameCheckResult,
  PresignInput,
  ProductWriteInput,
  PurchaseOrderCreateInput,
  ResendNotificationInput,
  StaffCreateInput,
  SupplierInput,
  ListAuditLogsParams,
} from "./admin-api.mock";

/** Drop "all"/empty sentinel values so we don't send them as real filters. */
const filter = (v?: string) => (v && v !== "all" ? v : undefined);

/* -------------------------------------------------------------------------- */
/* PRODUCTS                                                                    */
/* -------------------------------------------------------------------------- */

export function listProducts(
  params: ListProductsParams = {},
): Promise<Page<ProductList>> {
  return apiGetList<ProductList>("/catalog/staff/products/", {
    q: params.q,
    category: filter(params.category),
    metal_type: filter(params.metal_type),
    status: filter(params.status),
    ordering: params.ordering,
    page: params.page,
    page_size: params.page_size,
  });
}

export async function getProduct(id: string): Promise<ProductDetail | null> {
  try {
    return await apiGet<ProductDetail>(`/catalog/staff/products/${id}/`);
  } catch (e) {
    return notFoundToNull(e);
  }
}

export function createProduct(input: ProductWriteInput): Promise<ProductDetail> {
  return apiPost<ProductDetail>("/catalog/staff/products/", input);
}

export function updateProduct(
  id: string,
  patch: Partial<ProductWriteInput>,
): Promise<ProductDetail> {
  return apiPatch<ProductDetail>(`/catalog/staff/products/${id}/`, patch);
}

export function bulkUpdateProducts(
  input: BulkUpdateProductsInput,
): Promise<{ updated: number }> {
  return apiPost<{ updated: number }>(
    "/catalog/staff/products/bulk-update/",
    input,
  );
}

export function archiveProduct(id: string): Promise<void> {
  return apiDelete(`/catalog/staff/products/${id}/`);
}

export function checkProductName(
  name: string,
  excludeId?: string,
): Promise<NameCheckResult> {
  return apiGet<NameCheckResult>("/catalog/staff/products/check-name/", {
    name,
    exclude_id: excludeId,
  });
}

/* -------- Media ---------------------------------------------------------- */

export function presignMedia(input: PresignInput): Promise<{
  presigned_url: string;
  s3_key: string;
  expires_in: number;
}> {
  return apiPost("/catalog/staff/media/presign/", input);
}

export function confirmMedia(input: ConfirmMediaInput): Promise<ProductMedia> {
  return apiPost<ProductMedia>("/catalog/staff/media/confirm/", input);
}

export function deleteMedia(mediaId: string): Promise<void> {
  return apiDelete(`/catalog/staff/media/${mediaId}/`);
}

export function setMediaFlag(mediaId: string, flag: "is_primary" | "is_hover"): Promise<ProductMedia> {
  return apiPatch<ProductMedia>(`/catalog/staff/media/${mediaId}/`, { [flag]: true });
}

/* -------------------------------------------------------------------------- */
/* CATEGORIES                                                                  */
/* -------------------------------------------------------------------------- */

export function listCategories(): Promise<Category[]> {
  return apiGet<Category[]>("/catalog/staff/categories/");
}

export function presignCategoryImage(input: CategoryImagePresignInput): Promise<{
  presigned_url: string;
  s3_key: string;
  expires_in: number;
}> {
  return apiPost("/catalog/staff/categories/media/presign/", input);
}

export function confirmCategoryImage(
  input: ConfirmCategoryImageInput,
): Promise<{ image_key: string }> {
  return apiPost("/catalog/staff/categories/media/confirm/", input);
}

export function createCategory(input: CategoryInput): Promise<Category> {
  return apiPost<Category>("/catalog/staff/categories/", input);
}

export function updateCategory(id: string, patch: CategoryInput): Promise<Category> {
  return apiPatch<Category>(`/catalog/staff/categories/${id}/`, patch);
}

/* -------------------------------------------------------------------------- */
/* COLLECTIONS                                                                 */
/* -------------------------------------------------------------------------- */

export function listCollections(): Promise<Collection[]> {
  return apiGet<Collection[]>("/catalog/staff/collections/");
}

export function createCollection(input: CollectionInput): Promise<Collection> {
  return apiPost<Collection>("/catalog/staff/collections/", input);
}

export function updateCollection(
  id: string,
  patch: CollectionInput,
): Promise<Collection> {
  return apiPatch<Collection>(`/catalog/staff/collections/${id}/`, patch);
}

/* -------------------------------------------------------------------------- */
/* HERO SLIDES                                                                 */
/* -------------------------------------------------------------------------- */

export function listHeroSlides(): Promise<HeroSlide[]> {
  return apiGet<HeroSlide[]>("/catalog/staff/hero-slides/");
}

export function presignHeroImage(input: HeroImagePresignInput): Promise<{
  presigned_url: string;
  s3_key: string;
  expires_in: number;
}> {
  return apiPost("/catalog/staff/hero-slides/media/presign/", input);
}

export function confirmHeroImage(
  input: ConfirmHeroImageInput,
): Promise<{ image_key: string }> {
  return apiPost("/catalog/staff/hero-slides/media/confirm/", input);
}

export function createHeroSlide(input: HeroSlideInput): Promise<HeroSlide> {
  return apiPost<HeroSlide>("/catalog/staff/hero-slides/", input);
}

export function updateHeroSlide(id: string, patch: HeroSlideInput): Promise<HeroSlide> {
  return apiPatch<HeroSlide>(`/catalog/staff/hero-slides/${id}/`, patch);
}

export async function deleteHeroSlide(id: string): Promise<void> {
  await apiDelete(`/catalog/staff/hero-slides/${id}/`);
}

export function reorderHeroSlides(ids: string[]): Promise<HeroSlide[]> {
  return apiPost<HeroSlide[]>("/catalog/staff/hero-slides/reorder/", { ids });
}

/* -------------------------------------------------------------------------- */
/* REVIEWS                                                                     */
/* -------------------------------------------------------------------------- */

export function listReviews(
  params: { approved?: boolean; rejected?: boolean } = {},
): Promise<Review[]> {
  return apiGet<Review[]>("/catalog/staff/reviews/", {
    approved: params.approved === undefined ? undefined : String(params.approved),
    rejected: params.rejected === undefined ? undefined : String(params.rejected),
  });
}

export function approveReview(id: string): Promise<Review> {
  return apiPatch<Review>(`/catalog/staff/reviews/${id}/approve/`);
}

export function rejectReview(id: string): Promise<Review> {
  return apiPatch<Review>(`/catalog/staff/reviews/${id}/reject/`);
}

/* -------------------------------------------------------------------------- */
/* SUPPLIERS                                                                   */
/* -------------------------------------------------------------------------- */

export function listSuppliers(
  params: { active?: boolean } = {},
): Promise<Supplier[]> {
  return apiGet<Supplier[]>("/inventory/suppliers/", {
    active: params.active === undefined ? undefined : String(params.active),
  });
}

export async function getSupplier(id: string): Promise<Supplier | null> {
  try {
    return await apiGet<Supplier>(`/inventory/suppliers/${id}/`);
  } catch (e) {
    return notFoundToNull(e);
  }
}

export function createSupplier(input: SupplierInput): Promise<Supplier> {
  return apiPost<Supplier>("/inventory/suppliers/", input);
}

export function updateSupplier(id: string, patch: SupplierInput): Promise<Supplier> {
  return apiPatch<Supplier>(`/inventory/suppliers/${id}/`, patch);
}

/* -------------------------------------------------------------------------- */
/* PURCHASE ORDERS                                                             */
/* -------------------------------------------------------------------------- */

export function listPurchaseOrders(
  params: { status?: PurchaseOrder["status"] } = {},
): Promise<PurchaseOrder[]> {
  return apiGet<PurchaseOrder[]>("/inventory/purchase-orders/", {
    status: params.status,
  });
}

export async function getPurchaseOrder(id: string): Promise<PurchaseOrder | null> {
  try {
    return await apiGet<PurchaseOrder>(`/inventory/purchase-orders/${id}/`);
  } catch (e) {
    return notFoundToNull(e);
  }
}

export function createPurchaseOrder(
  input: PurchaseOrderCreateInput,
): Promise<PurchaseOrder> {
  return apiPost<PurchaseOrder>("/inventory/purchase-orders/", input);
}

export function confirmPurchaseOrder(id: string): Promise<PurchaseOrder> {
  return apiPost<PurchaseOrder>(`/inventory/purchase-orders/${id}/confirm/`);
}

export function cancelPurchaseOrder(
  id: string,
  reason?: string,
): Promise<PurchaseOrder> {
  return apiPost<PurchaseOrder>(`/inventory/purchase-orders/${id}/cancel/`, {
    reason,
  });
}

export function receivePurchaseOrder(
  id: string,
  receipts: { purchase_order_item_id: string; qty_received: number }[],
  received_date?: string | null,
): Promise<PurchaseOrder> {
  return apiPost<PurchaseOrder>(`/inventory/purchase-orders/${id}/receive/`, {
    receipts,
    received_date: received_date ?? undefined,
  });
}

/* -------------------------------------------------------------------------- */
/* STOCK                                                                       */
/* -------------------------------------------------------------------------- */

export async function listLowStock(
  threshold = 1,
): Promise<{ items: ProductList[]; threshold: number; count: number }> {
  const env = await apiGetEnvelope<ProductList[]>("/inventory/stock/low/", {
    threshold,
  });
  const items = env.data ?? [];
  return {
    items,
    threshold: Number(env.meta?.threshold ?? threshold),
    count: Number(env.meta?.count ?? items.length),
  };
}

export async function stockValuation(): Promise<{
  rows: StockValuationRow[];
  total_valuation: number;
}> {
  const env = await apiGetEnvelope<StockValuationRow[]>(
    "/inventory/stock/valuation/",
  );
  return {
    rows: env.data ?? [],
    total_valuation: Number(env.meta?.total_valuation ?? 0),
  };
}

export function productLedger(
  productId: string,
  limit = 50,
): Promise<StockLedgerEntry[]> {
  return apiGet<StockLedgerEntry[]>(`/inventory/stock/${productId}/ledger/`, {
    limit,
  });
}

export function adjustStock(
  productId: string,
  newQty: number,
  note: string,
  size = "",
): Promise<StockLedgerEntry> {
  return apiPost<StockLedgerEntry>("/inventory/stock/adjust/", {
    product_id: productId,
    new_qty: newQty,
    note,
    // Only send `size` for a per-size adjustment; blank means whole-product.
    ...(size.trim() ? { size: size.trim() } : {}),
  });
}

/* -------------------------------------------------------------------------- */
/* ORDERS                                                                      */
/* -------------------------------------------------------------------------- */

export function listOrders(params: ListOrdersParams = {}): Promise<Page<Order>> {
  return apiGetList<Order>("/orders/staff/", {
    status: filter(params.status),
    search: params.search,
    from: params.from,
    to: params.to,
    ordering: params.ordering,
    page: params.page,
    page_size: params.page_size,
  });
}

export type OrderInvoiceLinks = {
  invoice_number: string;
  view_url: string;
  download_url: string;
};

/** Presigned view/download links for the order's GST tax invoice. 404s
 *  (ApiError) until the order is paid. */
export function getOrderInvoice(id: string): Promise<OrderInvoiceLinks> {
  return apiGet<OrderInvoiceLinks>(`/orders/staff/${id}/invoice/`);
}

export async function getOrder(id: string): Promise<Order | null> {
  try {
    return await apiGet<Order>(`/orders/staff/${id}/`);
  } catch (e) {
    return notFoundToNull(e);
  }
}

export function updateOrderStatus(
  id: string,
  status: OrderStatus,
  note?: string,
): Promise<Order> {
  return apiPatch<Order>(`/orders/staff/${id}/status/`, { status, note });
}

/* -------------------------------------------------------------------------- */
/* RETURNS                                                                     */
/* -------------------------------------------------------------------------- */

export function listReturns(params: ListReturnsParams = {}): Promise<Page<Return>> {
  return apiGetList<Return>("/orders/staff/returns/", {
    status: params.status,
    reason: params.reason,
    page: params.page,
    page_size: params.page_size,
  });
}

export async function getReturn(id: string): Promise<Return | null> {
  try {
    return await apiGet<Return>(`/orders/staff/returns/${id}/`);
  } catch (e) {
    return notFoundToNull(e);
  }
}

export function approveReturn(id: string, staffNote?: string): Promise<Return> {
  return apiPost<Return>(`/orders/staff/returns/${id}/approve/`, {
    staff_note: staffNote,
  });
}

export function rejectReturn(id: string, rejectionReason: string): Promise<Return> {
  return apiPost<Return>(`/orders/staff/returns/${id}/reject/`, {
    rejection_reason: rejectionReason,
  });
}

export function retryReturnPickup(id: string): Promise<Return> {
  return apiPost<Return>(`/orders/staff/returns/${id}/retry-pickup/`);
}

export function receiveReturn(id: string): Promise<Return> {
  return apiPost<Return>(`/orders/staff/returns/${id}/receive/`);
}

export function inspectReturn(
  id: string,
  passed: boolean,
  inspectionNote?: string,
): Promise<Return> {
  return apiPost<Return>(`/orders/staff/returns/${id}/inspect/`, {
    passed,
    inspection_note: inspectionNote,
  });
}

/* -------------------------------------------------------------------------- */
/* REFUNDS                                                                     */
/* -------------------------------------------------------------------------- */

export function listRefunds(): Promise<Refund[]> {
  return apiGet<Refund[]>("/payments/staff/refunds/");
}

export function initiateRefund(
  orderId: string,
  amount?: number | null,
  reason?: string,
): Promise<Refund> {
  return apiPost<Refund>("/payments/staff/refund/", {
    order_id: orderId,
    amount: amount ?? undefined,
    reason,
  });
}

/* -------------------------------------------------------------------------- */
/* SHIPPING                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * DRF serialises DecimalField as a string (`COERCE_DECIMAL_TO_STRING` defaults
 * to true), so weight, dimensions and freight arrive as "0.500" / "16.00" /
 * "1250.00" while `Shipment` declares them as numbers. Untouched, the UI prints
 * "0.500 kg" and "16.00×12.00×6.00 cm", and any arithmetic on them
 * concatenates instead of adding.
 *
 * Normalised here at the seam rather than by flipping COERCE_DECIMAL_TO_STRING
 * server-side: that setting is global, and money is safer as a string on the
 * wire — this app can afford floats for display, a payments consumer parsing
 * the same envelope may not.
 */
function decimalField(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function normalizeShipment(s: Shipment): Shipment {
  return {
    ...s,
    weight_kg: decimalField(s.weight_kg),
    length_cm: decimalField(s.length_cm),
    breadth_cm: decimalField(s.breadth_cm),
    height_cm: decimalField(s.height_cm),
    freight_charge: decimalField(s.freight_charge),
  };
}

export async function listShipments(
  params: ListShipmentsParams = {},
): Promise<Shipment[]> {
  const rows = await apiGet<Shipment[]>("/shipping/staff/shipments/", {
    status: params.status,
    order_id: params.order_id,
    awb: params.awb,
  });
  return rows.map(normalizeShipment);
}

export async function getShipment(id: string): Promise<Shipment | null> {
  try {
    return normalizeShipment(
      await apiGet<Shipment>(`/shipping/staff/shipments/${id}/`),
    );
  } catch (e) {
    return notFoundToNull(e);
  }
}

/**
 * Live Shiprocket rate card for one order — every courier that will carry it,
 * cheapest first, each row carrying `extra_over_cheapest` so the price
 * difference is explicit. Call before booking.
 */
export function listCourierRates(
  params: CourierRatesParams,
): Promise<CourierRate[]> {
  return apiGet<CourierRate[]>("/shipping/staff/couriers/", {
    order_id: params.order_id,
    weight_kg: params.weight_kg,
    length_cm: params.length_cm,
    breadth_cm: params.breadth_cm,
    height_cm: params.height_cm,
    cod: params.cod,
  });
}

export async function createShipment(
  input: CreateShipmentInput,
): Promise<Shipment> {
  const shipment = await apiPost<Shipment>("/shipping/staff/shipments/", {
    order_id: input.order_id,
    courier_id: input.courier_id,
    courier_name: input.courier_name,
    courier: input.courier,
    freight_charge: input.freight_charge ?? undefined,
    weight_kg: input.weight_kg,
    length_cm: input.length_cm,
    breadth_cm: input.breadth_cm,
    height_cm: input.height_cm,
    cod: input.cod ?? false,
  });
  return normalizeShipment(shipment);
}

/** Retry AWB assignment; never re-book — that duplicates the consignment. */
export async function assignAwb(id: string): Promise<Shipment> {
  return normalizeShipment(
    await apiPost<Shipment>(`/shipping/staff/shipments/${id}/assign-awb/`),
  );
}

export async function schedulePickup(id: string): Promise<Shipment> {
  return normalizeShipment(
    await apiPost<Shipment>(`/shipping/staff/shipments/${id}/pickup/`),
  );
}

export async function generateLabel(id: string): Promise<Shipment> {
  return normalizeShipment(
    await apiPost<Shipment>(`/shipping/staff/shipments/${id}/label/`),
  );
}

export async function generateManifest(id: string): Promise<Shipment> {
  return normalizeShipment(
    await apiPost<Shipment>(`/shipping/staff/shipments/${id}/manifest/`),
  );
}

export async function generateInvoice(id: string): Promise<Shipment> {
  return normalizeShipment(
    await apiPost<Shipment>(`/shipping/staff/shipments/${id}/invoice/`),
  );
}

/**
 * Fetches a previously-generated label/manifest/invoice PDF through our own
 * backend (which proxies it from Shiprocket and forces `Content-Disposition:
 * inline`) rather than linking straight to Shiprocket's URL — some of those
 * (manifest in particular) come back as a forced download instead of opening
 * in the tab. Caller turns the blob into an object URL and opens it.
 */
export function viewShipmentDocument(
  id: string,
  docType: "label" | "manifest" | "invoice",
): Promise<Blob> {
  return apiGetBlob(`/shipping/staff/shipments/${id}/documents/${docType}/`);
}

export async function syncShipment(id: string): Promise<Shipment> {
  return normalizeShipment(
    await apiPost<Shipment>(`/shipping/staff/shipments/${id}/sync/`),
  );
}

export async function cancelShipment(id: string): Promise<Shipment> {
  return normalizeShipment(
    await apiPost<Shipment>(`/shipping/staff/shipments/${id}/cancel/`),
  );
}

/* -------------------------------------------------------------------------- */
/* NOTIFICATIONS                                                               */
/* -------------------------------------------------------------------------- */

export function listNotifications(
  params: ListNotificationsParams = {},
): Promise<Page<NotificationLog>> {
  return apiGetList<NotificationLog>("/notifications/staff/", {
    order_id: params.order_id,
    channel: params.channel,
    status: params.status,
    page: params.page,
    page_size: params.page_size,
  });
}

export function resendNotification(
  input: ResendNotificationInput,
): Promise<NotificationLog[]> {
  return apiPost<NotificationLog[]>("/notifications/staff/resend/", {
    order_id: input.order_id,
    event_type: input.event_type,
    channel: input.channel,
  });
}

/* -------------------------------------------------------------------------- */
/* AUDIT TRAIL                                                                 */
/* -------------------------------------------------------------------------- */

export function listAuditLogs(
  params: ListAuditLogsParams = {},
): Promise<Page<AuditLog>> {
  return apiGetList<AuditLog>("/audit/logs/", {
    model_name: params.model_name,
    action: filter(params.action),
    object_id: params.object_id,
    actor_email: params.actor_email,
    date_from: params.date_from,
    date_to: params.date_to,
    page: params.page,
    page_size: params.page_size,
  });
}

/* -------------------------------------------------------------------------- */
/* STAFF & ROLES                                                               */
/* -------------------------------------------------------------------------- */

export function listRoles(): Promise<Role[]> {
  return apiGet<Role[]>("/staff/roles/");
}

export function listStaff(): Promise<StaffUser[]> {
  return apiGet<StaffUser[]>("/staff/users/");
}

export async function getStaff(id: string): Promise<StaffUser | null> {
  try {
    return await apiGet<StaffUser>(`/staff/users/${id}/`);
  } catch (e) {
    return notFoundToNull(e);
  }
}

export function createStaff(input: StaffCreateInput): Promise<StaffUser> {
  return apiPost<StaffUser>("/staff/users/", input);
}

export function updateStaffRole(id: string, roleId: string): Promise<StaffUser> {
  return apiPatch<StaffUser>(`/staff/users/${id}/`, { role_id: roleId });
}

/* -------------------------------------------------------------------------- */
/* AUTH                                                                        */
/* -------------------------------------------------------------------------- */

interface LoginResponse {
  staff: StaffUser;
  tokens: { access: string; refresh: string };
  tenant_id: string | null;
}

export async function login(email: string, password: string): Promise<StaffUser> {
  // Unauthenticated call — tenant resolves server-side via DEFAULT_TENANT_SLUG.
  const data = await apiPost<LoginResponse>(
    "/staff/auth/login/",
    { email, password },
    false,
  );
  const session: StoredSession = {
    staff: data.staff,
    tokens: data.tokens,
    tenant_id: data.tenant_id ?? "",
  };
  writeSession(session);
  return data.staff;
}

export async function logout(): Promise<void> {
  const session = readSession();
  try {
    if (session?.tokens.refresh) {
      await apiPost("/staff/auth/logout/", { refresh: session.tokens.refresh });
    }
  } catch {
    // Best-effort server-side blacklist; always clear the local session below.
  } finally {
    writeSession(null);
  }
}

export async function getSession(): Promise<StoredSession | null> {
  const session = readSession();
  if (!session?.tokens.access) return null;
  // Revalidate against the API; a dead token here triggers refresh in http.ts,
  // and a hard failure clears the session and returns null.
  try {
    const staff = await apiGet<StaffUser>("/staff/auth/me/");
    const fresh: StoredSession = { ...session, staff };
    writeSession(fresh);
    return fresh;
  } catch {
    return null;
  }
}

/* -------------------------------------------------------------------------- */
/* DASHBOARD + CUSTOMERS                                                       */
/* -------------------------------------------------------------------------- */

export function getStats(): Promise<DashboardStats> {
  return apiGet<DashboardStats>("/staff/dashboard/stats/");
}

export function listCustomers(
  params: ListCustomersParams = {},
): Promise<Page<Customer>> {
  return apiGetList<Customer>("/staff/customers/", {
    search: params.search,
    has_orders: params.has_orders || undefined,
    created_from: params.created_from,
    created_to: params.created_to,
    sort: params.sort,
    page: params.page,
    page_size: params.page_size,
  });
}

export function getCustomerSummary(): Promise<CustomerSummary> {
  return apiGet<CustomerSummary>("/staff/customers/summary/");
}

export async function getCustomer(
  email: string,
): Promise<{ customer: Customer; orders: Order[] } | null> {
  try {
    return await apiGet<{ customer: Customer; orders: Order[] }>(
      `/staff/customers/${encodeURIComponent(email)}/`,
    );
  } catch (e) {
    return notFoundToNull(e);
  }
}

/* -------------------------------------------------------------------------- */
/* Helpers / re-exports                                                        */
/* -------------------------------------------------------------------------- */

/** Map a 404 ApiError to null (detail getters), rethrow anything else. */
function notFoundToNull<T>(e: unknown): T | null {
  if (e && typeof e === "object" && "status" in e && (e as { status: number }).status === 404) {
    return null;
  }
  throw e;
}

// Pure helper, identical to the mock export — pages import it from the seam.
export { primaryImageKey };
