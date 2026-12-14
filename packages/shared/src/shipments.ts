import { z } from "zod"
import { listQuerySchema } from "./management.js"
import { referenceOptionSchema } from "./catalogue.js"

export const shipmentStatus = z.enum(["registered", "picked_up", "in_transit", "out_for_delivery", "delivered", "exception", "returned"])
export const shipmentStatusLabels: Record<z.infer<typeof shipmentStatus>, string> = {
  registered: "مسجّلة", picked_up: "استلمها الناقل", in_transit: "في الطريق", out_for_delivery: "خرجت للتوصيل",
  delivered: "تم التسليم", exception: "مشكلة", returned: "مرتجعة",
}
export const trackingNumberSchema = z.string().trim().toUpperCase().regex(/^[A-Z0-9]{5,32}$/)

export function aramexTrackingUrl(trackingNumber: string) {
  const url = new URL("https://www.aramex.com/ae/en/track/results")
  url.searchParams.set("ShipmentNumber", trackingNumber)
  return url.href
}

const quantity = z.number().positive().max(1_000_000_000)
const revision = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER)
const item = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("material"), materialId: z.uuid(), quantity }),
  z.strictObject({ kind: z.literal("description"), description: z.string().trim().min(1).max(250), quantity }),
])

const shipmentFields = z.strictObject({
  trackingNumber: trackingNumberSchema, sourceId: z.uuid(), destinationId: z.uuid(), dispatchedOn: z.iso.date(),
  items: z.array(item).min(1).max(100).refine((items) => {
    const ids = items.flatMap((row) => row.kind === "material" ? [row.materialId] : [])
    return new Set(ids).size === ids.length
  }),
})
export const shipmentInputSchema = shipmentFields.refine((row) => row.sourceId !== row.destinationId)
export const shipmentEditSchema = shipmentFields.extend({ revision }).refine((row) => row.sourceId !== row.destinationId)
export const shipmentEntryDefaultsSchema = z.strictObject({
  source: referenceOptionSchema.nullable(), recentDestinations: z.array(referenceOptionSchema).max(5),
})

export const shipmentUpdateSchema = z.strictObject({
  revision, status: shipmentStatus.exclude(["registered"]), location: z.string().trim().max(120),
  description: z.string().trim().min(1).max(500), notify: z.boolean().optional(),
})
const receiptQuantity = z.string().max(338).regex(/^\d{1,10}(?:\.\d{1,325})?$/)
export const shipmentReceiptSchema = z.strictObject({
  revision, items: z.array(z.strictObject({ itemId: z.uuid(), quantity: receiptQuantity }))
    .min(1).max(100).refine((items) => new Set(items.map(({ itemId }) => itemId)).size === items.length),
})

export const shipmentQuerySchema = listQuerySchema.extend({
  status: shipmentStatus.optional(), sort: z.enum(["newest", "dispatch"]).optional(),
})
const eventSchema = z.strictObject({
  id: z.uuid(), status: shipmentStatus, location: z.string(), description: z.string(), occurredAt: z.number().int(),
})
const contentSchema = z.strictObject({ name: z.string(), quantity: receiptQuantity, unitName: z.string().nullable() })
export type ShipmentContent = z.infer<typeof contentSchema>

export function formatShipmentContent(item: ShipmentContent) {
  return item.name + " × " + item.quantity + (item.unitName ? " " + item.unitName : "")
}

const summary = z.strictObject({
  id: z.uuid(), trackingNumber: trackingNumberSchema, sourceName: z.string(), destinationName: z.string(),
  dispatchedOn: z.iso.date(), status: shipmentStatus, lastEvent: eventSchema, receivedAt: z.number().int().nullable(),
})
export const shipmentListSchema = z.strictObject({ items: z.array(summary.extend({ contents: z.array(contentSchema).max(100) })), total: z.number().int() })
export const shipmentDetailSchema = summary.extend({
  revision, events: z.array(eventSchema),
  edit: z.strictObject({
    sourceId: z.uuid(), destinationId: z.uuid(),
    materialIds: z.array(z.uuid().nullable()),
  }).nullable(),
  tracking: z.strictObject({
    state: z.enum(["idle", "pending", "retrying", "stalled", "finished"]),
    lastPolledAt: z.number().int().nullable(),
  }).nullable(),
  actions: z.strictObject({ update: z.boolean(), receive: z.boolean(), refresh: z.boolean() }),
  items: z.array(z.strictObject({
    id: z.uuid(), name: z.string(), unitName: z.string().nullable(), quantity: receiptQuantity,
    receivedQuantity: receiptQuantity.nullable(),
  })),
})
export const shipmentIdSchema = z.strictObject({ id: z.uuid() })

export type ShipmentInput = z.infer<typeof shipmentInputSchema>
export type ShipmentEdit = z.infer<typeof shipmentEditSchema>
export type ShipmentQuery = z.infer<typeof shipmentQuerySchema>
export type ShipmentUpdate = z.infer<typeof shipmentUpdateSchema>
export type ShipmentReceipt = z.infer<typeof shipmentReceiptSchema>
export type ShipmentStatus = z.infer<typeof shipmentStatus>
export type ShipmentDetail = z.infer<typeof shipmentDetailSchema>
